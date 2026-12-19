import { and, asc, eq, ne } from 'drizzle-orm';
import { AppShell } from '@/components/AppShell';
import { withTenantContext } from '@/db';
import { items } from '@/db/schema';
import { loadShellData, requireTenantContext, resolvePrimaryMediaMap } from '@/lib/tenant';
import type { ItemCardDTO } from '@/lib/types';
import { WardrobeClient } from './WardrobeClient';

export default async function WardrobePage() {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);

  const rows = await withTenantContext(ctx.householdId, ctx.userId, async (tx) =>
    tx
      .select()
      .from(items)
      .where(
        and(
          eq(items.householdId, ctx.householdId),
          eq(items.userId, ctx.userId),
          ne(items.stage, 'watchlist'),
        ),
      )
      .orderBy(asc(items.category), asc(items.brandName), asc(items.name)),
  );

  const mediaMap = await resolvePrimaryMediaMap(
    ctx.householdId,
    ctx.userId,
    'item',
    rows.map((r) => r.id),
  );

  const itemDTOs: ItemCardDTO[] = rows.map((r) => ({
    id: r.id,
    stage: r.stage,
    status: r.status,
    brandName: r.brandName,
    name: r.name,
    shortName: r.shortName,
    category: r.category,
    layer: r.layer,
    color: r.color,
    sizeLabel: r.sizeLabel,
    weatherMode: r.weatherMode,
    priceCents: r.priceCents,
    originalPriceCents: r.originalPriceCents,
    currency: r.currency,
    productUrl: r.productUrl,
    decision: r.decision,
    recommendation: r.recommendation,
    reason: r.reason,
    isRejected: r.isRejected,
    notes: r.notes,
    imageUrl: mediaMap.get(r.id) ?? null,
  }));

  const ownedCount = itemDTOs.filter((i) => i.stage === 'owned').length;

  return (
    <AppShell shell={shell} title="Wardrobe" subtitle={`${ownedCount}`}>
      <WardrobeClient items={itemDTOs} />
    </AppShell>
  );
}
