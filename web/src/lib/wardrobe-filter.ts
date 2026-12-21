/**
 * Filters /api/wardrobe data when `?ui=2` is requested:
 * - excludes Passed items (`decision === 'Passed'`)
 * - excludes rejected or retired outfits (`isRejected === true || isRetired === true`)
 * - excludes any outfit referencing a hidden/Passed item
 * - drops insights (`[]`)
 * Without `?ui=2`, returns the payload unchanged for the legacy UI.
 */
export function filterWardrobeForUi<
  TItem extends { id?: string; decision?: string | null; isRejected?: boolean },
  TOutfit extends { isRejected: boolean; isRetired?: boolean; items?: { itemId: string }[] },
  TInsight,
>(
  data: { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] },
  uiVersion: string | null | undefined,
): { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] } {
  if (uiVersion !== '2') return data;
  const hiddenItemIds = new Set<string>();
  const visibleItems = data.items.filter((it) => {
    const hidden = it.decision === 'Passed';
    if (hidden && it.id) hiddenItemIds.add(it.id);
    return !hidden;
  });
  return {
    items: visibleItems,
    outfits: data.outfits.filter(
      (o) =>
        !o.isRejected &&
        !o.isRetired &&
        !(o.items && o.items.some((e) => hiddenItemIds.has(e.itemId))),
    ),
    insights: [],
  };
}
