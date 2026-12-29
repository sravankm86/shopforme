import { plainIssue } from '@/lib/api-errors';
import { inAssistantCall } from '@/lib/mcp/context';
import { clampOutfitName } from '@/lib/outfit-name';
import { validateOutfitLinks, validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, items, outfitItems, outfits, scenarios, users } from '@/db/schema';
import { itemNameLabel, itemsChanged, nameFollowsItems } from '@/lib/outfit-name';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

import { inngest } from '@/inngest/client';
import { compositionDigest } from '@/lib/outfit-integrity';
import { humanOutfitDecisionPatch } from '@/lib/outfit-decision';
import { captureTryonKept } from '@/lib/ai/eval-capture-db';
import { latestOutputForSubject, recordFeedbackEvent } from '@/lib/ai/telemetry';
import { classifyHideLearnable, diffOutfitEdges } from '@/lib/ai/taste';
import { upsertCompareLookGrade } from '@/lib/ai/outfit-compare-grades-db';

const REJECTION_REASONS = ['Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other'] as const;

const PatchOutfitSchema = z.object({
  isLocked: z.boolean().optional(),
  isRejected: z.boolean().optional(),
  isRetired: z.boolean().optional(),
  rejectReason: z.string().max(1000).optional(),
  notes: z.string().max(1000).optional(),
  deferTryon: z.boolean().optional(),
  rejectionReasons: z.array(z.enum(REJECTION_REASONS)).optional(),
  name: z.string().max(2000).transform(clampOutfitName).optional(),
  scenarioId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        role: z.enum(['base', 'warm']),
      }),
    )
    .min(1)
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchOutfitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid update payload'));
  }
  const patch = parsed.data;
  const db = getDb();

  const [existing] = await db
    .select()
    .from(outfits)
    .where(and(eq(outfits.id, id), eq(outfits.householdId, session.householdId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Outfit not found' }, { status: 404 });
  }

  // Authenticated human edits preserve Keep. AI writers still enforce locked composition.
  // Retirement is not an implicit unlock; an explicit Hide is atomic below.
  const isCompositionEdit =
    patch.items !== undefined || patch.scenarioId !== undefined || patch.name !== undefined;
  if (existing.isLocked && patch.isRetired === true) {
    return NextResponse.json({ error: 'Unkeep this outfit before retiring it.' }, { status: 409 });
  }

  const beforeEdges=await db.select().from(outfitItems).where(eq(outfitItems.outfitId,id));
  if(isCompositionEdit){
    const edges=patch.items??(await db.select({itemId:outfitItems.itemId,role:outfitItems.role}).from(outfitItems).where(eq(outfitItems.outfitId,id))).map(e=>({itemId:e.itemId,role:e.role==='base'?'base' as const:'warm' as const}));
    const linkError=await validateOutfitLinks(session.householdId,existing.userId,patch.scenarioId??existing.scenarioId,edges);
    if(linkError)return badRequest(linkError);
  }
  const nextUpdate: Partial<typeof outfits.$inferInsert> = {
    updatedAt: new Date(),
  };

  Object.assign(nextUpdate,humanOutfitDecisionPatch(patch));
  if (patch.isRetired !== undefined) nextUpdate.isRetired = patch.isRetired;
  if (patch.rejectReason !== undefined) nextUpdate.rejectReason = patch.rejectReason;
  if (patch.notes !== undefined) nextUpdate.notes = patch.notes;
  if (patch.rejectionReasons !== undefined) nextUpdate.rejectionReasons = patch.rejectionReasons;
  if (patch.name !== undefined) nextUpdate.name = patch.name.trim();
  if (patch.scenarioId !== undefined) nextUpdate.scenarioId = patch.scenarioId;
  // New items rename the look unless the person typed its name: an empty name follows the items.
  if (patch.items && patch.name === undefined && itemsChanged(beforeEdges, patch.items)) {
    const ids = beforeEdges.map((e) => e.itemId);
    const rows = ids.length ? await db.select({ id: items.id, name: items.name, shortName: items.shortName }).from(items).where(and(eq(items.householdId, session.householdId), inArray(items.id, ids))) : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const oldLabels = beforeEdges.flatMap((e) => { const r = byId.get(e.itemId); return r ? [itemNameLabel(r)] : []; });
    if (nameFollowsItems(existing.name, oldLabels, existing.lastUpdatedBy)) nextUpdate.name = '';
  }
  if (isCompositionEdit || patch.notes !== undefined) {
    nextUpdate.lastUpdatedBy = 'Manual';
  }

  const [updated] = await db
    .update(outfits)
    .set(nextUpdate)
    .where(and(eq(outfits.id, id), eq(outfits.householdId, session.householdId)))
    .returning();

  if (patch.items) {
    const uniqueEdges = new Map<string, { itemId: string; role: 'base' | 'warm' }>();
    for (const e of patch.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
    await db.delete(outfitItems).where(eq(outfitItems.outfitId, id));
    await db.insert(outfitItems).values(
      [...uniqueEdges.values()].map((e) => ({
        outfitId: id,
        itemId: e.itemId,
        role: e.role,
      })),
    );
  }

  // Record decision event for feedback / judgment changes
  const summaryParts: string[] = [];
  if (patch.isLocked === true) summaryParts.push('Locked');
  if (patch.isLocked === false) summaryParts.push('Unlocked');
  if (patch.isRejected === true) summaryParts.push('Rejected');
  if (patch.isRejected === false) summaryParts.push('Restored');
  if (patch.notes !== undefined) summaryParts.push('Updated note');
  if (isCompositionEdit) summaryParts.push('Edited composition');

  if (summaryParts.length) {
    await db.insert(activityLog).values({
      householdId: session.householdId,
      userId: existing.userId,
      kind: 'decision',
      status: 'logged',
      title: `Outfit #${existing.outfitNumber}: ${summaryParts.join(', ')}`,
      body: patch.notes ?? patch.rejectReason ?? '',
      outfitId: id,
      triggerSource: 'pwa',
      payload: { patch },
    });

    const latestLook = await latestOutputForSubject({
      householdId: session.householdId,
      kind: 'look',
      outfitId: id,
    });
    if (latestLook) {
      // Any decision on a look means he saw it; the grid's seen tracker can miss looks opened
      // from elsewhere. 'seen' is deduplicated per output.
      await recordFeedbackEvent({
        outputId: latestLook.id,
        householdId: session.householdId,
        userId: existing.userId,
        event: 'seen',
        surface: 'outfit_decision',
      });
      let shouldRebuildTaste = patch.notes !== undefined;
      if (patch.isRejected === true) {
        const reasons = patch.rejectionReasons ?? updated.rejectionReasons ?? [];
        const rejectReason = patch.rejectReason ?? updated.rejectReason;
        const learnable = classifyHideLearnable({
          reasons,
          rejectReason,
          note: updated.notes,
        });
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'rejected',
          reasons,
          newValue: { rejectReason, note: updated.notes ?? '' },
          surface: 'pwa',
          learnable,
        });
        shouldRebuildTaste = true;
      } else if (patch.isRejected === false) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'cleared',
          surface: 'pwa',
        });
        shouldRebuildTaste = true;
      }
      if (isCompositionEdit) {
        const edgeDiff = patch.items
          ? diffOutfitEdges(beforeEdges, patch.items)
          : { removedItemIds: [], addedItemIds: [] };
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'edited',
          newValue: {
            scenarioId: updated.scenarioId,
            items: patch.items ?? undefined,
            removedItemIds: edgeDiff.removedItemIds,
            addedItemIds: edgeDiff.addedItemIds,
          },
          surface: 'pwa',
        });
        shouldRebuildTaste = true;
      }
      // Keep (heart) is a grade too: log it so metrics and evals see kept looks.
      if (patch.isLocked === true && !existing.isLocked) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'saved',
          surface: 'pwa',
        });
        // Dec 23 (capture): the try-on photos on a kept outfit are good examples for evals.
        await captureTryonKept(session.householdId, existing.userId, id);
        shouldRebuildTaste = true;
      } else if (patch.isLocked === false && existing.isLocked) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'cleared',
          newValue: { unkept: true },
          surface: 'pwa',
        });
        shouldRebuildTaste = true;
      }
      if (shouldRebuildTaste) {
        await inngest
          .send({
            name: 'wardrobe/taste.rebuild',
            data: { householdId: session.householdId, userId: existing.userId },
          })
          .catch(() => undefined);
      }
      // REMOVE WITH OUTFIT_COMPARE_MODELS: every grade on a blind-compare look becomes an approved eval case.
      await upsertCompareLookGrade({
        householdId: session.householdId,
        userId: existing.userId,
        output: latestLook,
        state: {
          isLocked: updated.isLocked,
          isRejected: updated.isRejected,
          notes: updated.notes ?? '',
          rejectionReasons: updated.rejectionReasons ?? [],
          rejectReason: updated.rejectReason ?? '',
          editedNow: isCompositionEdit,
          editedTo: isCompositionEdit
            ? { scenarioId: updated.scenarioId, name: updated.name, items: patch.items ?? undefined }
            : undefined,
        },
      });
    } else if (patch.notes !== undefined) {
      await inngest
        .send({
          name: 'wardrobe/taste.rebuild',
          data: { householdId: session.householdId, userId: existing.userId },
        })
        .catch(() => undefined);
    }
  }

  const afterEdges=patch.items ? [...new Map(patch.items.map(e=>[e.role+':'+e.itemId,e])).values()] : beforeEdges;
  const digest=compositionDigest(afterEdges,updated.notes);
  const visualChange=digest!==compositionDigest(beforeEdges,existing.notes) || updated.scenarioId!==existing.scenarioId;
  // Only a visual edit of an active look triggers automatic AI (never a lock/reject or unchanged save).
  // Respect the profile's opt-out and the Home exclusion.
  // Dec 27: an assistant's edit never starts a try-on (the stylist's own AI); the person can redo it in the app.
  if(visualChange && !patch.deferTryon && !inAssistantCall() && !updated.isRejected && !updated.isRetired && patch.isRejected!==false){
    const [member]=await db.select().from(users).where(and(eq(users.id,updated.userId),eq(users.householdId,session.householdId),eq(users.isActive,true))).limit(1);
    const [scenario]=await db.select().from(scenarios).where(and(eq(scenarios.id,updated.scenarioId),eq(scenarios.householdId,session.householdId))).limit(1);
    if(member && ['ai','on_demand'].includes(member.tryonMode) && scenario && !['home','at home','at-home'].includes(scenario.slug.toLowerCase()) && !['home','at home'].includes(scenario.name.toLowerCase())){
      const [run]=await db.insert(activityLog).values({householdId:session.householdId,userId:updated.userId,
        kind:'agent_run',jobName:'generate_tryon',status:'queued',title:'Regenerate AI try-on',outfitId:id,
        triggerSource:'pwa',payload:{expectedDigest:digest,automatic:true}}).returning();
      try{
        await inngest.send({id:run.id,name:'wardrobe/tryon.generate',data:{runId:run.id,householdId:session.householdId,userId:updated.userId,outfitId:id,expectedDigest:digest}});
      }catch(err){
        await db.update(activityLog).set({status:'failed',body:err instanceof Error?err.message:'Could not queue try-on regeneration',finishedAt:new Date()}).where(and(eq(activityLog.id,run.id),eq(activityLog.status,'queued')));
      }
    }
  }
  // Dec 29 (his pick "Ask first"): an item found from Outfits joins Shop once he keeps an outfit with it.
  if (updated.isLocked) {
    const ids = (await db.select({ itemId: outfitItems.itemId }).from(outfitItems).where(eq(outfitItems.outfitId, id))).map((r) => r.itemId);
    if (ids.length) await db.update(items).set({ status: 'Kept', updatedAt: new Date() })
      .where(and(eq(items.householdId, session.householdId), inArray(items.id, ids), eq(items.stage, 'watchlist'), eq(items.status, 'Unconfirmed')));
  }
  return NextResponse.json({ outfit: updated });
}
