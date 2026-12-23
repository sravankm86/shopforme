// Dec 23 (his words): "I prefer to organise wardrobe page by category. We can keep - Not in a
// kept look". Items in no kept look come first, then one group per category, in the app's
// category order; categories outside that list follow by name. Every item shows once.

export interface UgItem { id: string; category: string }
export interface UgLook { id: string; scenarioId: string; kept: boolean; itemIds: string[] }
export interface UgSection<T> { id: string; name: string; sub?: string; items: T[]; action: boolean }

export function wardrobeSections<T extends UgItem>(input: {
  shown: T[];          // items on screen after search and weather
  looks: UgLook[];     // live looks (kept and not yet decided)
  order: readonly string[]; // the app's category order
}): UgSection<T>[] {
  const kept = new Set<string>();
  for (const l of input.looks) if (l.kept) for (const i of l.itemIds) kept.add(i);
  const out: UgSection<T>[] = [];
  const unused = input.shown.filter((i) => !kept.has(i.id));
  if (unused.length) out.push({ id: 'unused', name: 'Not in a kept look', sub: 'Style them in a look, or retire them.', items: unused, action: true });
  const rest = input.shown.filter((i) => kept.has(i.id));
  const rank = (c: string) => { const k = input.order.indexOf(c); return k < 0 ? input.order.length : k; };
  const cats = [...new Set(rest.map((i) => i.category || 'Other'))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const c of cats) out.push({ id: 'c-' + c, name: c, items: rest.filter((i) => (i.category || 'Other') === c), action: false });
  return out;
}
