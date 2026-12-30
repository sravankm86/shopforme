/** Dec 30 (his pick "Build both"): a kept Shop item's price is checked every day, with no switch and no AI.
 *  keptPriceCents is the price when he kept it; a lower price shows that one struck through. */

export type PricedItem = { priceCents: number | null; keptPriceCents?: number | null; originalPriceCents?: number | null; currency: string };

/** True when the item now costs less than when it was kept. */
export function priceDropped(it: PricedItem): boolean {
  return it.keptPriceCents != null && it.priceCents != null && it.priceCents < it.keptPriceCents;
}

/** The price to strike through: the kept price after a drop, else the store's own was-price. */
export function wasCents(it: PricedItem): number | null {
  return priceDropped(it) ? it.keptPriceCents! : it.originalPriceCents ?? null;
}

/** The new price a daily check should save, or null to change nothing.
 *  Skips a blocked page, a missing price, another currency, and a jump too big to be the same product. */
export function checkedPrice(current: { priceCents: number | null; currency: string }, page: { priceCents: number | null; currency: string; isBlocked?: boolean }): number | null {
  if (page.isBlocked || page.priceCents == null || page.priceCents <= 0) return null;
  if (page.currency && current.currency && page.currency.toUpperCase() !== current.currency.toUpperCase()) return null;
  if (current.priceCents == null) return page.priceCents;
  if (page.priceCents === current.priceCents) return null;
  if (page.priceCents < current.priceCents * 0.2 || page.priceCents > current.priceCents * 5) return null;
  return page.priceCents;
}
