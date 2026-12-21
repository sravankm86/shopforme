/**
 * Filters /api/wardrobe data when `?ui=2` is requested:
 * - excludes rejected outfits (`isRejected === true`)
 * - excludes Passed items (`decision === 'Passed'`)
 * - drops insights (`[]`)
 * Without `?ui=2`, returns the payload unchanged for the legacy UI.
 */
export function filterWardrobeForUi<
  TItem extends { decision?: string | null },
  TOutfit extends { isRejected: boolean },
  TInsight,
>(
  data: { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] },
  uiVersion: string | null | undefined,
): { items: TItem[]; outfits: TOutfit[]; insights: TInsight[] } {
  if (uiVersion !== '2') return data;
  return {
    items: data.items.filter((it) => it.decision !== 'Passed'),
    outfits: data.outfits.filter((o) => !o.isRejected),
    insights: [],
  };
}
