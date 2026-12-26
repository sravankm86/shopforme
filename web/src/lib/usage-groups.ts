// Dec 23 (his words): "I prefer to organise wardrobe page by category. We can keep - Not in a
// kept look". Dec 26 (his words): it "should only include items not a part of any outfits
// including outfits that are not kept". Items in no outfit come first (kept, new and to-buy
// looks all count; hidden looks don't, since they are gone from the app), then one group per
// category, in the app's category order; categories outside that list follow by name.
// Every item shows once.

export interface UgItem { id: string; category: string }
export interface UgLook { id: string; scenarioId: string; kept: boolean; itemIds: string[] }
export interface UgSection<T> { id: string; name: string; sub?: string; items: T[]; action: boolean }

export function wardrobeSections<T extends UgItem>(input: {
  shown: T[];          // items on screen after search and weather
  looks: UgLook[];     // every look on screen: kept, not yet decided, and with items to buy
  order: readonly string[]; // the app's category order
}): UgSection<T>[] {
  const used = new Set<string>();
  for (const l of input.looks) for (const i of l.itemIds) used.add(i);
  const out: UgSection<T>[] = [];
  const unused = input.shown.filter((i) => !used.has(i.id));
  if (unused.length) out.push({ id: 'unused', name: 'Not in an outfit', sub: 'Style them in a look, or retire them.', items: unused, action: true });
  const rest = input.shown.filter((i) => used.has(i.id));
  const rank = (c: string) => { const k = input.order.indexOf(c); return k < 0 ? input.order.length : k; };
  const cats = [...new Set(rest.map((i) => i.category || 'Other'))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const c of cats) out.push({ id: 'c-' + c, name: c, items: rest.filter((i) => (i.category || 'Other') === c), action: false });
  return out;
}
