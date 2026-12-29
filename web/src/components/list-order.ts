// Dec 29 (his words): "I want a way to reorder pieces in the shopping list. The reorder should persist", then "All three".
// Each profile keeps one saved order for Shop, Wardrobe and Outfits (ids in users.profile.order). Lists keep their groups
// and sort inside them by it. Anything not in the saved order yet, like a new item or outfit, comes first, newest first.

export type OrderTab = 'shop' | 'wardrobe' | 'outfits';
export type ListOrder = Partial<Record<OrderTab, string[]>>;
export const ORDER_TABS: OrderTab[] = ['shop', 'wardrobe', 'outfits'];
export const ORDER_MAX = 2000;

/** The list in its saved order: ids not saved yet first, as they came, then the saved ones in their order. */
export function byOrder<T>(list: T[], key: (x: T) => string, order: string[] | undefined): T[] {
  if (!order?.length) return list;
  const ix = new Map(order.map((k, i) => [k, i]));
  const fresh = list.filter((x) => !ix.has(key(x)));
  const saved = list.filter((x) => ix.has(key(x))).sort((a, b) => ix.get(key(a))! - ix.get(key(b))!);
  return [...fresh, ...saved];
}

/** Move one id onto another's place: after it when moving down the list, before it when moving up. */
export function moveKey(list: string[], k: string, over: string): string[] {
  const from = list.indexOf(k), to = list.indexOf(over);
  if (from < 0 || to < 0 || k === over) return list;
  const out = list.filter((x) => x !== k);
  out.splice(out.indexOf(over) + (from < to ? 1 : 0), 0, k);
  return out;
}

/** The saved orders in a profile, keeping only lists of short strings. */
export function listOrder(profile: unknown): ListOrder {
  const o = profile && typeof profile === 'object' ? (profile as Record<string, unknown>).order : null;
  const out: ListOrder = {};
  if (!o || typeof o !== 'object') return out;
  for (const t of ORDER_TABS) {
    const v = (o as Record<string, unknown>)[t];
    if (Array.isArray(v)) out[t] = v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64).slice(0, ORDER_MAX);
  }
  return out;
}
