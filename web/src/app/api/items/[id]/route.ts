import { plainIssue } from '@/lib/api-errors';
import { validateScenarioIds } from '@/lib/scope-validation';
import { isRetireStatus, retiresOutfits } from '@/lib/item-lifecycle';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, aiOutputs, itemScenarios, items, outfitItems, outfits } from '@/db/schema';
import {
  enqueueWatchlistJudge,
  latestOutputForSubject,
  recordFeedbackEvent,
  watchlistInputHash,
} from '@/lib/ai/telemetry';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';
import { noteOwnedBrands } from '@/lib/owned-brands';

const REJECTION_REASONS = ['Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other'] as const;

const PatchItemSchema = z.object({
  stage: z.enum(['watchlist', 'ordered', 'owned', 'archived']).optional(),
  status: z
    .enum([
      'Unconfirmed', 'Kept', 'Return started', 'Returned',
      'Worn out', 'Outgrown', 'Passed on', 'Out of style',
    ])
    .optional(),
  brandName: z.string().max(120).optional(),
  name: z.string().min(1).max(200).optional(),
  shortName: z.string().max(80).optional(),
  category: z
    .enum([
      'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
      'One-pieces', 'Sets', 'Shoes', 'Accessories',
    ])
    .optional(),
  layer: z.enum(['Base', 'Shoes', 'Dress Jacket', 'Warm']).optional(),
  color: z.string().max(80).optional(),
  sizeLabel: z.string().max(40).optional(),
  weatherMode: z.enum(['Hot', 'Cold', 'All']).optional(),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  originalPriceCents: z.number().int().nonnegative().nullable().optional(),
  currency: z.string().length(3).optional(),
  purchasedOn: z.string().nullable().optional(),
  productUrl: z.string().max(1000).nullable().optional(),
  orderRef: z.string().max(120).nullable().optional(),
  sku: z.string().max(120).nullable().optional(),
  decision: z.enum(['Liked', 'Passed']).nullable().optional(),
  recommendation: z.enum(['Buy', 'No buy']).nullable().optional(),
  reason: z.string().max(2000).optional(),
  isRejected: z.boolean().optional(),
  rejectReason: z.string().max(1000).optional(),
  rejectionReasons: z.array(z.enum(REJECTION_REASONS)).optional(),
  notes: z.string().max(2000).optional(),
  scenarioIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const { id } = await context.params;
  const parsed = PatchItemSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid item update'));
  }
  const patch = parsed.data;
  const db = getDb();

  const [existing] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, id), eq(items.householdId, session.householdId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  }

  if(patch.scenarioIds!==undefined&&!await validateScenarioIds(session.householdId,existing.userId,patch.scenarioIds))return badRequest('Choose occasions for this profile.');
  const nextUpdate: Partial<typeof items.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (patch.stage !== undefined) {
    nextUpdate.stage = patch.stage;
    // Purchase graduation: watchlist -> ordered or owned preserves history & defaults status cleanly
    if (existing.stage === 'watchlist' && (patch.stage === 'ordered' || patch.stage === 'owned')) {
      nextUpdate.wasWatchlisted = true;
      if (patch.status === undefined) {
        nextUpdate.status = patch.stage === 'ordered' ? 'Unconfirmed' : 'Kept';
      }
      if (!existing.purchasedOn && patch.purchasedOn === undefined) {
        nextUpdate.purchasedOn = new Date().toISOString().slice(0, 10);
      }
    }
  }
  if (patch.status !== undefined) {
    nextUpdate.status = patch.status;
    if (isRetireStatus(patch.status)) {
      if (patch.stage === undefined && existing.stage !== 'watchlist') {
        nextUpdate.stage = 'archived';
      }
    }
    if (patch.status === 'Out of style') {
      nextUpdate.isRejected = true;
    }
    if (patch.status === 'Kept' && patch.stage === undefined && existing.stage === 'archived') {
      nextUpdate.stage = 'owned';
      nextUpdate.isRejected = false;
    }
  }
  if (patch.brandName !== undefined) nextUpdate.brandName = patch.brandName.trim();
  if (patch.name !== undefined) nextUpdate.name = patch.name.trim();
  if (patch.shortName !== undefined) nextUpdate.shortName = patch.shortName.trim();
  if (patch.category !== undefined) nextUpdate.category = patch.category;
  if (patch.layer !== undefined) nextUpdate.layer = patch.layer;
  if (patch.color !== undefined) nextUpdate.color = patch.color.trim();
  if (patch.sizeLabel !== undefined) nextUpdate.sizeLabel = patch.sizeLabel.trim();
  if (patch.weatherMode !== undefined) nextUpdate.weatherMode = patch.weatherMode;
  if (patch.priceCents !== undefined) nextUpdate.priceCents = patch.priceCents;
  if (patch.originalPriceCents !== undefined) nextUpdate.originalPriceCents = patch.originalPriceCents;
  if (patch.currency !== undefined) nextUpdate.currency = patch.currency.toUpperCase();
  if (patch.purchasedOn !== undefined) nextUpdate.purchasedOn = patch.purchasedOn;
  if (patch.productUrl !== undefined) nextUpdate.productUrl = patch.productUrl?.trim() || null;
  if (patch.orderRef !== undefined) nextUpdate.orderRef = patch.orderRef?.trim() || null;
  if (patch.sku !== undefined) nextUpdate.sku = patch.sku?.trim() || null;
  if (patch.decision !== undefined) {
    nextUpdate.decision = patch.decision;
    nextUpdate.decidedOn = patch.decision ? new Date().toISOString().slice(0, 10) : null;
    if (patch.decision === 'Liked') {
      nextUpdate.isRejected = false;
      nextUpdate.rejectionReasons = [];
      // Dec 30: keeping an item starts its daily price watch from today's price.
      if (existing.decision !== 'Liked') nextUpdate.keptPriceCents = patch.priceCents !== undefined ? patch.priceCents : existing.priceCents;
    } else {
      if (patch.decision === 'Passed') nextUpdate.isRejected = true;
      nextUpdate.keptPriceCents = null;
    }
  }
  if (patch.reason !== undefined) nextUpdate.reason = patch.reason;
  if (patch.isRejected !== undefined) {
    nextUpdate.isRejected = patch.isRejected;
    if (patch.isRejected && existing.stage === 'watchlist' && patch.decision === undefined) {
      nextUpdate.decision = 'Passed';
      nextUpdate.decidedOn = new Date().toISOString().slice(0, 10);
    } else if (!patch.isRejected && existing.stage === 'watchlist' && existing.decision === 'Passed' && patch.decision === undefined) {
      nextUpdate.decision = null;
      nextUpdate.rejectionReasons = [];
    }
  }
  if (patch.rejectReason !== undefined) nextUpdate.rejectReason = patch.rejectReason;
  if (patch.rejectionReasons !== undefined) nextUpdate.rejectionReasons = patch.rejectionReasons;
  if (patch.notes !== undefined) nextUpdate.notes = patch.notes;

  const [updated] = await db
    .update(items)
    .set(nextUpdate)
    .where(and(eq(items.id, id), eq(items.householdId, session.householdId)))
    .returning();

  const prevScenarioRows =
    patch.scenarioIds !== undefined || existing.stage === 'watchlist'
      ? await db
          .select({ scenarioId: itemScenarios.scenarioId })
          .from(itemScenarios)
          .where(eq(itemScenarios.itemId, id))
      : [];
  const prevScenarioIds = prevScenarioRows.map((r) => r.scenarioId).sort();
  const nextScenarioIds =
    patch.scenarioIds !== undefined ? [...new Set(patch.scenarioIds)].sort() : prevScenarioIds;
  const scenariosChanged =
    patch.scenarioIds !== undefined &&
    JSON.stringify(prevScenarioIds) !== JSON.stringify(nextScenarioIds);

  if (patch.scenarioIds !== undefined) {
    await db.delete(itemScenarios).where(eq(itemScenarios.itemId, id));
    if (nextScenarioIds.length) {
      await db.insert(itemScenarios).values(
        nextScenarioIds.map((scenarioId) => ({ itemId: id, scenarioId })),
      );
    }
  }

  const actorUserId = existing.userId ?? session.members[0]?.id;
  // Dec 27: an item moved into the wardrobe marks its brand and item type (never over a brand to avoid).
  if (existing.stage !== 'owned' && updated?.stage === 'owned') await noteOwnedBrands(session.householdId, updated.userId, [{ brand: updated.brandName, category: updated.category }]);

  // B: When a watchlist item is passed, archive (retire) its linked tentative looks
  const becamePassed =
    existing.stage === 'watchlist' &&
    (nextUpdate.decision === 'Passed' ||
      (patch.isRejected === true && existing.decision !== 'Passed'));
  // Retired item lifecycle rule: retiring an item for any reason retires ALL linked outfits
  // everywhere (including kept ones), so they never appear or count toward caps. Undo restores them.
  const becameRetired = retiresOutfits(existing.status, nextUpdate.status);

  if (becamePassed || becameRetired) {
    const linkedEdges = await db
      .select({ outfitId: outfitItems.outfitId })
      .from(outfitItems)
      .where(eq(outfitItems.itemId, id));
    const linkedIds = [...new Set(linkedEdges.map((e) => e.outfitId))];
    if (linkedIds.length) {
      await db
        .update(outfits)
        .set({ isRetired: true, isLocked: false, updatedAt: new Date() })
        .where(
          and(
            eq(outfits.householdId, session.householdId),
            inArray(outfits.id, linkedIds),
          ),
        );
    }
  }

  // Telemetry: judgment outcome events (bought > liked > passed) + intake_field corrections
  if (actorUserId) {
    const boughtFromWatchlist =
      existing.stage === 'watchlist' && (patch.stage === 'ordered' || patch.stage === 'owned');
    if (
      boughtFromWatchlist ||
      becamePassed ||
      (existing.stage === 'watchlist' && patch.decision === 'Liked')
    ) {
      // Redesign: watched items have no AI verdict. A Find items pick carries the decision instead;
      // older items keep their judgment output.
      const latestJudgment =
        (await latestOutputForSubject({ householdId: session.householdId, kind: 'pick', itemId: id })) ??
        (await latestOutputForSubject({ householdId: session.householdId, kind: 'judgment', itemId: id }));
      if (latestJudgment) {
        const eventType = boughtFromWatchlist ? 'bought' : becamePassed ? 'passed' : 'liked';
        await recordFeedbackEvent({
          outputId: latestJudgment.id,
          householdId: session.householdId,
          userId: actorUserId,
          event: eventType,
          reasons: patch.rejectionReasons ?? updated.rejectionReasons ?? [],
          newValue: { stage: updated.stage, decision: updated.decision },
          surface: 'pwa',
        });
      }
    }

    const fieldDiffs = [
      { field: 'brand', before: existing.brandName, after: updated.brandName, changed: patch.brandName !== undefined && updated.brandName !== existing.brandName },
      { field: 'category', before: existing.category, after: updated.category, changed: patch.category !== undefined && updated.category !== existing.category },
      { field: 'layer', before: existing.layer, after: updated.layer, changed: patch.layer !== undefined && updated.layer !== existing.layer },
      { field: 'color', before: existing.color, after: updated.color, changed: patch.color !== undefined && updated.color !== existing.color },
      { field: 'size', before: existing.sizeLabel, after: updated.sizeLabel, changed: patch.sizeLabel !== undefined && updated.sizeLabel !== existing.sizeLabel },
      { field: 'price', before: existing.priceCents, after: updated.priceCents, changed: patch.priceCents !== undefined && updated.priceCents !== existing.priceCents },
      { field: 'weather', before: existing.weatherMode, after: updated.weatherMode, changed: patch.weatherMode !== undefined && updated.weatherMode !== existing.weatherMode },
    ].filter((d) => d.changed);

    if (fieldDiffs.length) {
      const intakeFields = await db
        .select()
        .from(aiOutputs)
        .where(
          and(
            eq(aiOutputs.householdId, session.householdId),
            eq(aiOutputs.itemId, id),
            eq(aiOutputs.kind, 'intake_field'),
          ),
        );
      for (const diff of fieldDiffs) {
        const out = intakeFields.find((f) => f.fieldName === diff.field);
        if (out) {
          await recordFeedbackEvent({
            outputId: out.id,
            householdId: session.householdId,
            userId: actorUserId,
            event: 'edited',
            newValue: { before: diff.before, after: diff.after },
            surface: 'pwa',
          });
        }
      }
    }
  }

  // A.2: Re-judge automatically when a judged field changes (price, category, layer, color, scenarios)
  const judgedFieldChanged =
    (patch.priceCents !== undefined && updated.priceCents !== existing.priceCents) ||
    (patch.category !== undefined && updated.category !== existing.category) ||
    (patch.layer !== undefined && updated.layer !== existing.layer) ||
    (patch.color !== undefined && updated.color !== existing.color) ||
    scenariosChanged;

  let autoJudge: { enqueued: boolean; runId?: string; reason?: string } | null = null;
  if (actorUserId && updated.stage === 'watchlist' && judgedFieldChanged && !becamePassed) {
    autoJudge = await enqueueWatchlistJudge({
      householdId: session.householdId,
      userId: actorUserId,
      itemId: id,
      itemName: updated.name,
      inputHash: watchlistInputHash({
        priceCents: updated.priceCents,
        currency: updated.currency,
        category: updated.category,
        layer: updated.layer,
        color: updated.color,
        scenarioIds: nextScenarioIds,
      }),
      trigger: 'auto',
    });
  }

  if (existing.userId && (patch.stage || patch.status || patch.decision !== undefined || patch.isRejected !== undefined || patch.scenarioIds !== undefined)) {
    await db.insert(activityLog).values({
      householdId: session.householdId,
      userId: existing.userId,
      kind: 'decision',
      status: 'logged',
      title: `Updated item: ${updated.name}`,
      body: [patch.stage, patch.status, patch.decision, patch.scenarioIds !== undefined ? 'Occasions updated' : null].filter(Boolean).join(' · '),
      itemId: id,
      triggerSource: 'pwa',
      payload: { patch },
    });
  }

  return NextResponse.json({ item: updated, autoJudge });
}
