import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { AppShell } from '@/components/AppShell';
import { withTenantContext } from '@/db';
import { items, outfitItems, outfits, scenarios } from '@/db/schema';
import { loadShellData, requireTenantContext, resolvePrimaryMediaMap } from '@/lib/tenant';
import type { OutfitCardDTO, ScenarioDTO } from '@/lib/types';
import { OutfitsClient } from './OutfitsClient';

export default async function OutfitsPage() {
  const ctx = await requireTenantContext();
  const shell = await loadShellData(ctx);

  const data = await withTenantContext(ctx.householdId, ctx.userId, async (tx) => {
    const scenarioRows = await tx
      .select()
      .from(scenarios)
      .where(and(eq(scenarios.householdId, ctx.householdId), eq(scenarios.isActive, true)))
      .orderBy(asc(scenarios.sortOrder), asc(scenarios.name));

    const outfitRows = await tx
      .select()
      .from(outfits)
      .where(
        and(
          eq(outfits.householdId, ctx.householdId),
          eq(outfits.userId, ctx.userId),
          eq(outfits.isRetired, false),
        ),
      )
      .orderBy(desc(outfits.isLocked), asc(outfits.outfitNumber));

    const outfitIds = outfitRows.map((o) => o.id);
    const edges = outfitIds.length
      ? await tx
          .select({
            outfitId: outfitItems.outfitId,
            itemId: outfitItems.itemId,
            role: outfitItems.role,
          })
          .from(outfitItems)
          .where(inArray(outfitItems.outfitId, outfitIds))
      : [];

    const itemIds = [...new Set(edges.map((e) => e.itemId))];
    const itemRows = itemIds.length
      ? await tx
          .select({
            id: items.id,
            name: items.name,
            shortName: items.shortName,
            brandName: items.brandName,
            category: items.category,
            layer: items.layer,
          })
          .from(items)
          .where(inArray(items.id, itemIds))
      : [];

    return { scenarioRows, outfitRows, edges, itemRows };
  });

  const [itemMedia, tryonMedia] = await Promise.all([
    resolvePrimaryMediaMap(
      ctx.householdId,
      ctx.userId,
      'item',
      data.itemRows.map((i) => i.id),
    ),
    resolvePrimaryMediaMap(
      ctx.householdId,
      ctx.userId,
      'outfit_tryon',
      data.outfitRows.map((o) => o.id),
    ),
  ]);

  const scenarioMap = new Map(data.scenarioRows.map((s) => [s.id, s]));
  const itemMap = new Map(data.itemRows.map((i) => [i.id, i]));
  const roleOrder = { base: 0, warm: 1, insulation: 2 };

  const scenarioDTOs: ScenarioDTO[] = data.scenarioRows.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    icon: s.icon,
    kind: s.kind,
    weatherBand: s.weatherBand,
    targetOutfits: s.targetOutfits,
    repeatCap: s.repeatCap,
  }));

  const outfitDTOs: OutfitCardDTO[] = data.outfitRows.map((o) => {
    const sc = scenarioMap.get(o.scenarioId);
    const pieces = data.edges
      .filter((e) => e.outfitId === o.id)
      .sort((a, b) => roleOrder[a.role] - roleOrder[b.role])
      .map((e) => {
        const it = itemMap.get(e.itemId);
        return {
          itemId: e.itemId,
          role: e.role,
          name: it?.name ?? 'Piece',
          shortName: it?.shortName ?? '',
          brandName: it?.brandName ?? '',
          category: it?.category ?? '',
          layer: it?.layer ?? '',
          imageUrl: itemMedia.get(e.itemId) ?? null,
        };
      });

    return {
      id: o.id,
      scenarioId: o.scenarioId,
      scenarioName: sc?.name ?? 'General',
      scenarioIcon: sc?.icon ?? '',
      outfitNumber: o.outfitNumber,
      name: o.name,
      isLocked: o.isLocked,
      isRejected: o.isRejected,
      rejectReason: o.rejectReason,
      rejectionReasons: o.rejectionReasons ?? [],
      tryonUrl: tryonMedia.get(o.id) ?? null,
      pieces,
    };
  });

  return (
    <AppShell shell={shell} title="Outfits" subtitle={`${outfitDTOs.filter((o) => !o.isRejected).length}`}>
      <OutfitsClient scenarios={scenarioDTOs} outfits={outfitDTOs} />
    </AppShell>
  );
}
