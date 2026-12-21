import { validateOutfitLinks, validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, outfitItems, outfits, scenarios, users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

import { inngest } from '@/inngest/client';
import { compositionDigest } from '@/lib/outfit-integrity';
import { latestOutputForSubject, recordFeedbackEvent } from '@/lib/ai/telemetry';

const REJECTION_REASONS = ['Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other'] as const;

const PatchOutfitSchema = z.object({
  isLocked: z.boolean().optional(),
  isRejected: z.boolean().optional(),
  isRetired: z.boolean().optional(),
  rejectReason: z.string().max(1000).optional(),
  rejectionReasons: z.array(z.enum(REJECTION_REASONS)).optional(),
  name: z.string().max(120).optional(),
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
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid update payload');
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

  // Enforce Locked composition protection
  const isCompositionEdit =
    patch.items !== undefined || patch.scenarioId !== undefined || patch.name !== undefined;
  if (existing.isLocked && (isCompositionEdit || patch.isRejected!==undefined || patch.isRetired!==undefined || patch.rejectReason!==undefined || patch.rejectionReasons!==undefined)) {
    return NextResponse.json(
      { error: 'Unlock this outfit before editing its pieces or occasion.' },
      { status: 409 },
    );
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

  // Enforce mutual exclusivity between Locked and Rejected while preserving contextual notes
  if (patch.isLocked !== undefined) {
    nextUpdate.isLocked = patch.isLocked;
    if (patch.isLocked) {
      nextUpdate.isRejected = false;
      nextUpdate.rejectionReasons = [];
    }
  }
  if (patch.isRejected !== undefined) {
    nextUpdate.isRejected = patch.isRejected;
    if (patch.isRejected) {
      nextUpdate.isLocked = false;
    } else if (patch.rejectionReasons === undefined) {
      nextUpdate.rejectionReasons = [];
    }
  }
  if (patch.isRetired !== undefined) nextUpdate.isRetired = patch.isRetired;
  if (patch.rejectReason !== undefined) nextUpdate.rejectReason = patch.rejectReason;
  if (patch.rejectionReasons !== undefined) nextUpdate.rejectionReasons = patch.rejectionReasons;
  if (patch.name !== undefined) nextUpdate.name = patch.name.trim();
  if (patch.scenarioId !== undefined) nextUpdate.scenarioId = patch.scenarioId;
  if (isCompositionEdit) {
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
  if (patch.rejectReason !== undefined && !summaryParts.length) summaryParts.push('Updated note');
  if (isCompositionEdit) summaryParts.push('Edited composition');

  if (summaryParts.length) {
    await db.insert(activityLog).values({
      householdId: session.householdId,
      userId: existing.userId,
      kind: 'decision',
      status: 'logged',
      title: `Outfit #${existing.outfitNumber}: ${summaryParts.join(', ')}`,
      body: patch.rejectReason ?? existing.rejectReason ?? '',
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
      if (patch.isRejected === true) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'rejected',
          reasons: patch.rejectionReasons ?? updated.rejectionReasons ?? [],
          newValue: { rejectReason: patch.rejectReason ?? updated.rejectReason },
          surface: 'pwa',
        });
      } else if (patch.isRejected === false) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'cleared',
          surface: 'pwa',
        });
      }
      if (isCompositionEdit) {
        await recordFeedbackEvent({
          outputId: latestLook.id,
          householdId: session.householdId,
          userId: existing.userId,
          event: 'edited',
          newValue: { scenarioId: updated.scenarioId, items: patch.items ?? undefined },
          surface: 'pwa',
        });
      }
    }
  }

  const afterEdges=patch.items ? [...new Map(patch.items.map(e=>[e.role+':'+e.itemId,e])).values()] : beforeEdges;
  const digest=compositionDigest(afterEdges,updated.rejectReason);
  const visualChange=digest!==compositionDigest(beforeEdges,existing.rejectReason) || updated.scenarioId!==existing.scenarioId;
  // Only a visual edit of an active look triggers automatic AI (never a lock/reject or unchanged save).
  // Respect the profile's opt-out and the Home exclusion.
  if(visualChange && !updated.isRejected && !updated.isRetired && patch.isRejected!==false){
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
  return NextResponse.json({ outfit: updated });
}
