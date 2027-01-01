/**
 * Filters /api/wardrobe data when `?ui=2` is requested:
 * - excludes Shop items that were hidden (state removed, reason Hidden)
 * - excludes hidden outfits, and any outfit holding a hidden Shop item
 * - drops insights (`[]`)
 * Without `?ui=2`, returns the payload unchanged.
 */
export function filterWardrobeForUi<
  TItem extends { id?: string; state: string; stateReason?: string | null },
  TOutfit extends { state: string; items?: { itemId: string }[] },
  TInsight,
>(
  data: { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] },
  uiVersion: string | null | undefined,
): { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] } {
  if (uiVersion !== '2') return data;
  const hiddenItemIds = new Set<string>();
  const visibleItems = data.items.filter((it) => {
    const hidden = it.state === 'removed' && it.stateReason === 'Hidden';
    if (hidden && it.id) hiddenItemIds.add(it.id);
    return !hidden;
  });
  return {
    items: visibleItems,
    outfits: data.outfits.filter(
      (o) => o.state !== 'hidden' && !(o.items && o.items.some((e) => hiddenItemIds.has(e.itemId))),
    ),
    insights: [],
  };
}
