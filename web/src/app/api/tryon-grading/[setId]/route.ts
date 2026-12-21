// REMOVE WITH TRYON_BLIND_GRADING
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import {
  aiOutputs,
  aiRuns,
  evalCases,
  evalResults,
  feedbackEvents,
  mediaAssets,
  outfitItems,
  outfits,
  tryonGradingSets,
} from '@/db/schema';
import {
  buildGradePersistenceRecords,
  getTryonGradeModels,
  isTryonGradingKillSwitchOn,
  toClientOpenGradingSet,
  validateGradesSubmission,
  publishableGradingWinners,
  type StoredGradingCandidate,
} from '@/lib/ai/tryon-grading';
import { compositionDigest, signedTryonSet } from '@/lib/outfit-integrity';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ setId: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  if (!isTryonGradingKillSwitchOn()) {
    return NextResponse.json({ error: 'Try-on grading is disabled' }, { status: 404 });
  }

  const { setId } = await context.params;
  const [set] = await withTenantContext(session.householdId, session.members[0]?.id ?? '', (tx) =>
    tx
      .select()
      .from(tryonGradingSets)
      .where(and(eq(tryonGradingSets.id, setId), eq(tryonGradingSets.householdId, session.householdId), inArray(tryonGradingSets.userId,session.members.filter(m=>m.isActive).map(m=>m.id))))
      .limit(1),
  );
  if (!set) return NextResponse.json({ error: 'Grading set not found' }, { status: 404 });

  // Blind rule: never expose modelKey, model names, runIds, costs, or latencies.
  return NextResponse.json({
    ok: true,
    set: toClientOpenGradingSet({
      id: set.id,
      outfitId: set.outfitId,
      status: set.status,
      candidates: (set.candidates as StoredGradingCandidate[]) ?? [],
      createdAt: set.createdAt,
    }),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ setId: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  if (!isTryonGradingKillSwitchOn()) {
    return NextResponse.json({ error: 'Try-on grading is disabled' }, { status: 404 });
  }

  const { setId } = await context.params;
  const body = (await req.json().catch(() => null)) as { grades?: unknown } | null;

  const [set] = await withTenantContext(session.householdId, session.members[0]?.id ?? '', (tx) =>
    tx
      .select()
      .from(tryonGradingSets)
      .where(and(eq(tryonGradingSets.id, setId), eq(tryonGradingSets.householdId, session.householdId), inArray(tryonGradingSets.userId,session.members.filter(m=>m.isActive).map(m=>m.id))))
      .limit(1),
  );
  if (!set) return NextResponse.json({ error: 'Grading set not found' }, { status: 404 });
  if (set.status !== 'open') return badRequest('This grading set is already closed.');

  const candidates = (set.candidates as StoredGradingCandidate[]) ?? [];
  const check = validateGradesSubmission(body?.grades, candidates);
  if (!check.ok) return badRequest(check.error);

  const winnerMediaId=check.winner.mediaAssetId!;
  let published=false;
  try{
  await withTenantContext(session.householdId,set.userId,async tx=>{
    const [lockedSet]=await tx.select().from(tryonGradingSets).where(and(eq(tryonGradingSets.id,set.id),eq(tryonGradingSets.householdId,session.householdId),eq(tryonGradingSets.userId,set.userId))).for('update');
    if(!lockedSet||lockedSet.status!=='open')throw new Error('This grading set is already closed.');
    const [outfit]=await tx.select().from(outfits).where(and(eq(outfits.id,set.outfitId),eq(outfits.householdId,session.householdId),eq(outfits.userId,set.userId))).for('update');
    if(!outfit)throw new Error('Outfit not found.');
    const edgeRows=await tx.select().from(outfitItems).where(eq(outfitItems.outfitId,set.outfitId));
    const runIds=candidates.map(c=>c.runId).filter((x):x is string=>Boolean(x));
    const outputIds=candidates.map(c=>c.outputId).filter((x):x is string=>Boolean(x));
    const runRows=runIds.length?await tx.select().from(aiRuns).where(and(inArray(aiRuns.id,runIds),eq(aiRuns.householdId,session.householdId),eq(aiRuns.userId,set.userId))):[];
    const outputRows=outputIds.length?await tx.select().from(aiOutputs).where(and(inArray(aiOutputs.id,outputIds),eq(aiOutputs.householdId,session.householdId),eq(aiOutputs.userId,set.userId),eq(aiOutputs.outfitId,set.outfitId))):[];
    const runsById=new Map(runRows.map(r=>[r.id,r]));
    const outputsById=new Map(outputRows.map(o=>[o.id,o]));
    const modelNames=getTryonGradeModels();
    const hasWarmLayer=edgeRows.some(e=>e.role==='warm');
    for (const grade of check.grades) {
      const candidate = candidates.find((c) => c.label === grade.label);
      if (!candidate || !candidate.outputId) continue;
      const run = candidate.runId ? runsById.get(candidate.runId) : undefined;
      const output = outputsById.get(candidate.outputId);
      if (!output) continue;

      const records = buildGradePersistenceRecords({
        setId: set.id,
        candidate,
        grade,
        promptVersion: run?.promptVersion ?? 'tryon-v2',
        modelName: run?.model ?? modelNames[candidate.modelKey],
        inputSnapshot: (run?.inputSnapshot as Record<string, unknown>) ?? {},
        tokens: {
          inputTokens: run?.inputTokens ?? 0,
          outputTokens: run?.outputTokens ?? 0,
          thinkingTokens: run?.thinkingTokens ?? 0,
        },
        costUsd: Number(run?.costUsd ?? 0),
        latencyMs: run?.latencyMs ?? 0,
        hasWarmLayer,
      });

      const [fb] = await tx
        .insert(feedbackEvents)
        .values({
          outputId: output.id,
          householdId: session.householdId,
          userId: set.userId,
          event: records.feedbackEvent.event,
          reasons: records.feedbackEvent.reasons,
          newValue: records.feedbackEvent.newValue,
          surface: records.feedbackEvent.surface,
        })
        .returning({ id: feedbackEvents.id });

      const [evalCase] = await tx
        .insert(evalCases)
        .values({
          householdId: session.householdId,
          userId: set.userId,
          job: records.evalCase.job,
          sourceKind: records.evalCase.sourceKind,
          status: records.evalCase.status,
          isHoldout: records.evalCase.isHoldout,
          priority: records.evalCase.priority,
          sourceOutputId: output.id,
          sourceEventId: fb?.id ?? null,
          sliceTags: records.evalCase.sliceTags,
          inputSnapshot: records.evalCase.inputSnapshot,
          goldLabel: records.evalCase.goldLabel,
          notes: records.evalCase.notes,
        })
        .returning({ id: evalCases.id });

      await tx.insert(evalResults).values({
        caseId: evalCase.id,
        householdId: session.householdId,
        userId: set.userId,
        runGroupId: records.evalResult.runGroupId,
        job: records.evalResult.job,
        promptVersion: records.evalResult.promptVersion,
        model: records.evalResult.model,
        passed: records.evalResult.passed,
        score: records.evalResult.score,
        dimensionScores: records.evalResult.dimensionScores,
        outputSnapshot: records.evalResult.outputSnapshot,
        inputTokens: records.evalResult.inputTokens,
        outputTokens: records.evalResult.outputTokens,
        thinkingTokens: records.evalResult.thinkingTokens,
        costUsd: records.evalResult.costUsd,
        latencyMs: records.evalResult.latencyMs,
      });
    }

    // Save every grade even for old warm-only sets or partial failures. Only swap
    // the gallery when the current composition has a complete, selected layer set.
    const winners=publishableGradingWinners(check.winners,hasWarmLayer,compositionDigest(edgeRows,outfit.notes));
    if(winners.length&&!outfit.isRejected&&!outfit.isRetired){
      const ids=winners.map(w=>w.mediaAssetId!);
      const assets=await tx.select({id:mediaAssets.id}).from(mediaAssets).where(and(inArray(mediaAssets.id,ids),eq(mediaAssets.householdId,session.householdId),eq(mediaAssets.entityType,'outfit_tryon'),eq(mediaAssets.entityId,set.outfitId)));
      if(assets.length!==ids.length)throw new Error('Selected images are unavailable. Try again.');
      await tx.update(mediaAssets).set({isPrimary:false}).where(and(eq(mediaAssets.householdId,session.householdId),eq(mediaAssets.entityType,'outfit_tryon'),eq(mediaAssets.entityId,set.outfitId)));
      for(const [idx,winner] of winners.entries()){
        await tx.update(mediaAssets).set({isPrimary:idx===0,sortOrder:winner.layer==='Warm'?1:0}).where(and(eq(mediaAssets.id,winner.mediaAssetId!),eq(mediaAssets.householdId,session.householdId),eq(mediaAssets.entityId,set.outfitId)));
      }
      await tx.update(outfits).set({tryonSignature:signedTryonSet(edgeRows,outfit.notes,ids),tryonGeneratedBy:winners.map(w=>modelNames[w.modelKey]).filter((m,i,a)=>a.indexOf(m)===i).join(' + '),updatedAt:new Date()}).where(eq(outfits.id,set.outfitId));
      published=true;
    }

    await tx
      .update(tryonGradingSets)
      .set({
        status: 'graded',
        candidates:candidates.map(c=>({...c,grade:check.grades.find(g=>g.label===c.label)})),
        winnerMediaAssetId: winnerMediaId,
        gradedAt: new Date(),
      })
      .where(eq(tryonGradingSets.id, set.id));
  });

  }catch(err){
    console.error('Try-on grades save failed',err instanceof Error?err.message:'Unknown error');
    return NextResponse.json({error:'Could not save grades. Please retry. Your selections are unchanged.'}, {status:500});
  }
  return NextResponse.json({ok:true,winnerMediaAssetId:winnerMediaId,published});
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ setId: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  if (!isTryonGradingKillSwitchOn()) {
    return NextResponse.json({ error: 'Try-on grading is disabled' }, { status: 404 });
  }
  const { setId } = await context.params;
  await withTenantContext(session.householdId, session.members[0]?.id ?? '', (tx) =>
    tx
      .update(tryonGradingSets)
      .set({ status: 'replaced' })
      .where(
        and(
          eq(tryonGradingSets.id, setId),
          eq(tryonGradingSets.householdId, session.householdId),
          eq(tryonGradingSets.status, 'open'),
        ),
      ),
  );
  return NextResponse.json({ ok: true });
}
