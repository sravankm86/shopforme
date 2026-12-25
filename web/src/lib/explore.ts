/** Dec 23 (his words "Within the item, there is an explore more", built Dec 25): for an item on Watching,
 *  a near duplicate he already owns, his usual size and the sizes he owns from that brand, and the lowest price online. */
import { z } from 'zod';

export interface ExploreItem { id: string; name: string; shortName?: string | null; brandName?: string | null; color?: string | null; category: string; layer: string; sizeLabel?: string | null; stage: string }
const STOP = new Set(['with', 'shirt', 'pants', 'jacket', 'shorts', 'tee', 'the', 'and', 'for']);
const kindOf = (i: Pick<ExploreItem, 'category' | 'layer'>) => i.category === 'Shoes' ? 'shoes' : i.category === 'Accessories' ? 'extra' : i.layer === 'Warm' || i.layer === 'Dress Jacket' || i.category === 'Outerwear' ? 'layer' : i.category === 'Pants' || i.category === 'Shorts' ? 'bottom' : 'top';
const words = (i: ExploreItem) => [...new Set(`${i.color ?? ''} ${i.shortName || i.name}`.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !STOP.has(w)))];

/** The owned item of the same kind that shares the most words (colour or name). */
export function nearDuplicate<T extends ExploreItem>(item: ExploreItem, owned: T[]): T | null {
  const want = new Set(words(item));
  if (!want.size) return null;
  let best: T | null = null, bestN = 0;
  for (const o of owned) {
    if (o.id === item.id || o.stage !== 'owned' || kindOf(o) !== kindOf(item)) continue;
    const n = words(o).filter((w) => want.has(w)).length;
    if (n > bestN) { best = o; bestN = n; }
  }
  return best;
}
/** Sizes he owns from the same brand in the same kind. */
export function brandSizes(item: ExploreItem, owned: ExploreItem[]): string[] {
  const b = (item.brandName ?? '').trim().toLowerCase();
  if (!b) return [];
  return [...new Set(owned.filter((o) => o.stage === 'owned' && (o.brandName ?? '').trim().toLowerCase() === b && kindOf(o) === kindOf(item) && o.sizeLabel).map((o) => o.sizeLabel!.trim()))];
}

export const EXPLORE_PROMPT_VERSION = 'explore-v1';
export const LowestPriceSchema = z.object({
  found: z.boolean(),
  price: z.number().nullable(),
  currency: z.string(),
  store: z.string().describe('store name or web host, e.g. zara.com'),
  url: z.string().nullable(),
});
export function lowestPricePrompt(item: ExploreItem & { productUrl?: string | null; priceCents?: number | null; currency?: string | null }) {
  return [
    `Find the lowest current price online for this exact product, new, from a real retailer: ${[item.brandName, item.name, item.color, item.sizeLabel ? 'size ' + item.sizeLabel : ''].filter(Boolean).join(', ')}.`,
    item.productUrl ? `Its product page: ${item.productUrl}` : '',
    item.priceCents != null ? `Price on that page: ${(item.priceCents / 100).toFixed(2)} ${item.currency ?? 'USD'}.` : '',
    'Only the same product (same brand, model and color), not a similar one. If you cannot verify a lower price, return the product page price with found=false.',
    'Return price as a number, currency as a 3-letter code, store as the retailer name or host, and url as the https product page.',
  ].filter(Boolean).join('\n');
}
/** Keep only a plain https address, and the host as the store when the model gave none. */
export function cleanLowest(raw: z.infer<typeof LowestPriceSchema>) {
  let url: string | null = null, host = '';
  try { if (raw.url) { const u = new URL(raw.url); if (u.protocol === 'https:') { url = u.origin + u.pathname; host = u.hostname.replace(/^www\./, ''); } } } catch { /* not a url */ }
  const priceCents = raw.price != null && Number.isFinite(raw.price) && raw.price > 0 ? Math.round(raw.price * 100) : null;
  return { found: raw.found && priceCents != null, priceCents, currency: /^[A-Z]{3}$/.test(raw.currency) ? raw.currency : 'USD', store: (raw.store || host).slice(0, 60), url };
}
