import { plainIssue } from '@/lib/api-errors';
import { validateScenarioIds } from '@/lib/scope-validation';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityLog, itemScenarios, items, users } from '@/db/schema';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';
import { dedupeItem } from '@/lib/validation';
import { enqueueWatchlistJudge, watchlistInputHash } from '@/lib/ai/telemetry';
import { noteOwnedBrands } from '@/lib/owned-brands';

const CreateItemSchema = z.object({
  userId: z.string().uuid(),
  stage: z.enum(['watchlist', 'ordered', 'owned', 'archived']).default('owned'),
  status: z
    .enum([
      'Unconfirmed', 'Kept', 'Return started', 'Returned',
      'Worn out', 'Outgrown', 'Passed on', 'Out of style',
    ])
    .optional(),
  brandName: z.string().max(120).optional().default(''),
  name: z.string().min(1).max(200),
  shortName: z.string().max(80).optional().default(''),
  category: z.enum([
    'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
    'One-pieces', 'Sets', 'Shoes', 'Accessories',
  ]),
  layer: z.enum(['Base', 'Shoes', 'Dress Jacket', 'Warm']),
  color: z.string().max(80).optional().default(''),
  sizeLabel: z.string().max(40).optional().default(''),
  weatherMode: z.enum(['Hot', 'Cold', 'All']).default('All'),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  originalPriceCents: z.number().int().nonnegative().nullable().optional(),
  currency: z.string().length(3).optional().default('USD'),
  purchasedOn: z.string().nullable().optional(),
  productUrl: z.string().max(1000).nullable().optional(),
  orderRef: z.string().max(120).nullable().optional(),
  sku: z.string().max(120).nullable().optional(),
  notes: z.string().max(1500).optional().default(''),
  reason: z.string().max(1500).optional().default(''),
  scenarioIds: z.array(z.string().uuid()).optional().default([]),
  forceCreate: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();

  const parsed = CreateItemSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(plainIssue(parsed.error.issues[0], 'Invalid item payload'));
  }
  const data = parsed.data;
  const db = getDb();

  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, data.userId), eq(users.householdId, session.householdId)))
    .limit(1);
  if (!owner) return badRequest('Target member not found in household');

  if(!await validateScenarioIds(session.householdId,data.userId,data.scenarioIds))return badRequest('Choose occasions for this profile.');

  // Deterministic deduplication check against user's existing items
  if (!data.forceCreate) {
    const existingRows = await db
      .select()
      .from(items)
      .where(and(eq(items.householdId, session.householdId), eq(items.userId, data.userId)));
    const dedupe = dedupeItem(
      existingRows.map((r) => ({ ...r, scenarioIds: [] })),
      {
        brandName: data.brandName,
        name: data.name,
        color: data.color,
        sizeLabel: data.sizeLabel,
        productUrl: data.productUrl,
        orderRef: data.orderRef,
        sku: data.sku,
      },
    );
    if (dedupe.action === 'reuse_canonical' || dedupe.action === 'block_returned_or_removed') {
      return NextResponse.json(
        {
          error:
            dedupe.action === 'block_returned_or_removed'
              ? 'This item matches a previously returned or removed piece.'
              : 'This item already exists in the wardrobe.',
          dedupe,
        },
        { status: 409 },
      );
    }
  }

  const resolvedStatus =
    data.status ?? (data.stage === 'ordered' ? 'Unconfirmed' : 'Kept');

  const [created] = await db
    .insert(items)
    .values({
      householdId: session.householdId,
      userId: data.userId,
      stage: data.stage,
      status: resolvedStatus,
      wasWatchlisted: data.stage === 'watchlist',
      brandName: data.brandName.trim(),
      name: data.name.trim(),
      shortName: data.shortName.trim(),
      category: data.category,
      layer: data.layer,
      color: data.color.trim(),
      sizeLabel: data.sizeLabel.trim(),
      weatherMode: data.weatherMode,
      priceCents: data.priceCents ?? null,
      originalPriceCents: data.originalPriceCents ?? null,
      currency: data.currency.toUpperCase(),
      purchasedOn: data.purchasedOn ?? null,
      productUrl: data.productUrl?.trim() || null,
      orderRef: data.orderRef?.trim() || null,
      sku: data.sku?.trim() || null,
      notes: data.notes.trim(),
      reason: data.reason.trim(),
    })
    .returning();

  if (data.scenarioIds.length) {
    const uniqueSc = [...new Set(data.scenarioIds)];
    await db.insert(itemScenarios).values(
      uniqueSc.map((scenarioId) => ({ itemId: created.id, scenarioId })),
    );
  }

  await db.insert(activityLog).values({
    householdId: session.householdId,
    userId: data.userId,
    kind: 'decision',
    status: 'logged',
    title: `Added ${data.stage} item: ${created.name}`,
    body: created.brandName ? `${created.brandName} · ${created.category}` : created.category,
    itemId: created.id,
    triggerSource: 'pwa',
    payload: { stage: data.stage },
  });

  if (data.stage === 'owned') await noteOwnedBrands(session.householdId, data.userId, [{ brand: created.brandName, category: created.category }]);

  let autoJudge: { enqueued: boolean; runId?: string; reason?: string } | null = null;
  if (data.stage === 'watchlist') {
    autoJudge = await enqueueWatchlistJudge({
      householdId: session.householdId,
      userId: data.userId,
      itemId: created.id,
      itemName: created.name,
      inputHash: watchlistInputHash({
        priceCents: created.priceCents,
        currency: created.currency,
        category: created.category,
        layer: created.layer,
        color: created.color,
        scenarioIds: [...new Set(data.scenarioIds)],
      }),
      trigger: 'auto',
    });
  }

  return NextResponse.json({ item: created, autoJudge }, { status: 201 });
}
