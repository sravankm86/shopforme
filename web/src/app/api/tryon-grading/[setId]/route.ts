// REMOVE WITH TRYON_BLIND_GRADING
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb, withTenantContext } from '@/db';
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
  type StoredGradingCandidate,
} from '@/lib/ai/tryon-grading';
import { signedTryonSet } from '@/lib/outfit-integrity';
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
      .where(and(eq(tryonGradingSets.id, setId), eq(tryonGradingSets.householdId, session.householdId)))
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
  const db = getDb();

  const [set] = await withTenantContext(session.householdId, session.members[0]?.id ?? '', (tx) =>
    tx
      .select()
      .from(tryonGradingSets)
      .where(and(eq(tryonGradingSets.id, setId), eq(tryonGradingSets.householdId, session.householdId)))
      .limit(1),
  );
  if (!set) return NextResponse.json({ error: 'Grading set not found' }, { status: 404 });
  if (set.status !== 'open') return badRequest('This grading set is already closed.');

  const candidates = (set.candidates as StoredGradingCandidate[]) ?? [];
  const check = validateGradesSubmission(body?.grades, candidates);
  if (!check.ok) return badRequest(check.error);

  const runIds = candidates.map((c) => c.runId).filter((x): x is string => Boolean(x));
  const outputIds = candidates.map((c) => c.outputId).filter((x): x is string => Boolean(x));
  const [runRows, outputRows, outfitRows, edgeRows] = await Promise.all([
    runIds.length ? db.select().from(aiRuns).where(inArray(aiRuns.id, runIds)) : Promise.resolve([]),
    outputIds.length ? db.select().from(aiOutputs).where(inArray(aiOutputs.id, outputIds)) : Promise.resolve([]),
    db
      .select()
      .from(outfits)
      .where(and(eq(outfits.id, set.outfitId), eq(outfits.householdId, session.householdId)))
      .limit(1),
    db.select().from(outfitItems).where(eq(outfitItems.outfitId, set.outfitId)),
  ]);

  const outfit = outfitRows[0];
  if (!outfit) return NextResponse.json({ error: 'Outfit not found' }, { status: 404 });
  const runsById = new Map(runRows.map((r) => [r.id, r]));
  const outputsById = new Map(outputRows.map((o) => [o.id, o]));
  const modelNames = getTryonGradeModels();
  const hasWarmLayer = edgeRows.some((e) => e.role === 'warm');
  const winnerMediaId = check.winner.mediaAssetId!;

  await withTenantContext(session.householdId, set.userId, async (tx) => {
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

    // Atomic gallery swap (same pattern as #42): hearted image becomes sole primary try-on.
    await tx
      .update(mediaAssets)
      .set({ isPrimary: false })
      .where(
        and(
          eq(mediaAssets.householdId, session.householdId),
          eq(mediaAssets.entityType, 'outfit_tryon'),
          eq(mediaAssets.entityId, set.outfitId),
        ),
      );
    await tx
      .update(mediaAssets)
      .set({ isPrimary: true, sortOrder: hasWarmLayer ? 1 : 0 })
      .where(and(eq(mediaAssets.id, winnerMediaId), eq(mediaAssets.householdId, session.householdId)));

    const signature = signedTryonSet(edgeRows, outfit.notes, [winnerMediaId]);
    await tx
      .update(outfits)
      .set({ tryonSignature: signature, updatedAt: new Date() })
      .where(eq(outfits.id, set.outfitId));

    await tx
      .update(tryonGradingSets)
      .set({
        status: 'graded',
        winnerMediaAssetId: winnerMediaId,
        gradedAt: new Date(),
      })
      .where(eq(tryonGradingSets.id, set.id));
  });

  return NextResponse.json({ ok: true, winnerMediaAssetId: winnerMediaId });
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
