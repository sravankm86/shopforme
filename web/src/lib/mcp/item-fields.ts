import { CATEGORIES, LAYERS } from '../ai/prompts.ts';

// Dec 27: the item fields an assistant gives to add_item, checked with no AI call (see writes.ts).

export type ItemCategory = (typeof CATEGORIES)[number];
export type ItemLayer = (typeof LAYERS)[number];
export interface ItemFields {
  name: string; category: string; toBuy?: boolean; layer?: string; brand?: string; color?: string; size?: string;
  weather?: string; price?: number; currency?: string; link?: string; imageUrl?: string; occasions?: string[]; notes?: string;
}

const pick = <T extends string>(list: readonly T[], v: string | undefined) => list.find((x) => x.toLowerCase() === (v ?? '').trim().toLowerCase());
/** The layer an item of this category usually takes, when the assistant gives none. */
export const layerFor = (c: ItemCategory): ItemLayer => (c === 'Shoes' ? 'Shoes' : c === 'Sweaters' || c === 'Outerwear' ? 'Warm' : 'Base');
/** A public https address with a host name (no IP literal, no local host), so the server only fetches real web pages. */
export function publicHttps(u: string | undefined) {
  try {
    const x = new URL((u ?? '').trim());
    const h = x.hostname.toLowerCase();
    return x.protocol === 'https:' && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') && !/(^|\.)(localhost|local|internal|lan)$/.test(h) ? x.toString() : null;
  } catch { return null; }
}

/** Check the fields the assistant gave; returns the row to save or the first problem in plain words. */
export function checkItem(f: ItemFields): { error: string } | { row: { name: string; category: ItemCategory; layer: ItemLayer; brandName: string; color: string; sizeLabel: string; weatherMode: 'Hot' | 'Cold' | 'All'; priceCents: number | null; currency: string; productUrl: string | null; notes: string }; imageUrl: string | null } {
  const name = (f.name ?? '').trim().slice(0, 200);
  if (!name) return { error: 'Give the item a name, like "Navy oxford shirt".' };
  const category = pick(CATEGORIES, f.category);
  if (!category) return { error: `Category must be one of: ${CATEGORIES.join(', ')}.` };
  const layer = f.layer ? pick(LAYERS, f.layer) : layerFor(category);
  if (!layer) return { error: `Layer must be one of: ${LAYERS.join(', ')}.` };
  const weather = f.weather ? pick(['Hot', 'Cold', 'All'] as const, f.weather) : 'All';
  if (!weather) return { error: 'Weather must be Hot, Cold or All.' };
  if (f.price != null && !(Number.isFinite(f.price) && f.price >= 0 && f.price < 100000)) return { error: 'Price must be a number, like 29.99.' };
  const currency = (f.currency ?? 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { error: 'Currency must be a 3-letter code, like USD.' };
  const productUrl = f.link ? publicHttps(f.link) : null;
  if (f.link && !productUrl) return { error: 'The link must be a public https:// page.' };
  const imageUrl = f.imageUrl ? publicHttps(f.imageUrl) : null;
  if (f.imageUrl && !imageUrl) return { error: 'The photo must be a public https:// image address.' };
  const t = (v: string | undefined, n: number) => (v ?? '').trim().slice(0, n);
  return { row: { name, category, layer, brandName: t(f.brand, 120), color: t(f.color, 80), sizeLabel: t(f.size, 40), weatherMode: weather, priceCents: f.price == null ? null : Math.round(f.price * 100), currency, productUrl, notes: t(f.notes, 1500) }, imageUrl };
}

