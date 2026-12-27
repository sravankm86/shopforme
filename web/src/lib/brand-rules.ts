// Dec 27 (his words): "i want to make sure that i have favourite brands for different item types. For ex. I do not want
// shoes from on running". Each saved brand is a favourite or one to avoid, for any item or for chosen item types. Every
// buy search (Find, How close, and the buy search a Generate starts) reads these; a pick from a brand to avoid for its
// item type is dropped even if the search returns it.

export interface BrandRule { name: string; avoid: boolean; categories: string[] }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const low = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Saved brands (old plain names, or {name, is_favourite, avoid, categories}) as rules. Old entries are favourites for any item. */
export function brandRules(raw: unknown): BrandRule[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((b) => {
    if (typeof b === 'string') return b.trim() ? [{ name: b.trim(), avoid: false, categories: [] }] : [];
    if (!b || typeof b !== 'object') return [];
    const e = b as Record<string, unknown>;
    const name = str(e.name ?? e.brand);
    if (!name) return [];
    const categories = Array.isArray(e.categories) ? e.categories.map(str).filter(Boolean) : [];
    return [{ name, avoid: e.avoid === true, categories }];
  });
}

const fits = (r: BrandRule, category?: string | null) => !r.categories.length || (!!category && r.categories.includes(category));

/** For a search of one item type (or any): the favourites that apply, the brands to avoid, and lines for the other item types. */
export function brandsFor(rules: BrandRule[], category?: string | null) {
  const favourite = rules.filter((r) => !r.avoid && (category ? fits(r, category) : !r.categories.length)).map((r) => r.name);
  const avoid = rules.filter((r) => r.avoid && (category ? fits(r, category) : !r.categories.length)).map((r) => r.name);
  const byType = (want: boolean) => {
    if (category) return [];
    const m = new Map<string, string[]>();
    for (const r of rules) if (r.avoid === want) for (const c of r.categories) m.set(c, [...(m.get(c) ?? []), r.name]);
    return [...m.entries()].map(([c, names]) => `${c}: ${names.join(', ')}`);
  };
  return { favourite, avoid, favouriteByType: byType(false), avoidByType: byType(true) };
}

/** True when a found product's brand is one to avoid for its item type. */
export function avoidedPick(rules: BrandRule[], brand: string, category: string) {
  const b = low(brand);
  if (!b) return false;
  return rules.some((r) => r.avoid && fits(r, category) && (low(r.name) === b || b.startsWith(low(r.name)) || low(r.name).startsWith(b)));
}

/** "Avoid · Shoes", "Favourite · Any item". */
export function brandRuleSub(e: Record<string, unknown>) {
  const [r] = brandRules([e]);
  if (!r) return '';
  return `${r.avoid ? 'Avoid' : 'Favourite'} · ${r.categories.length ? r.categories.join(', ') : 'Any item'}`;
}

// Dec 27 (his words): "In brands, mark the relevant stuff like “for” based in what I own. Whenever an item is added to
// wardrobe, it automatically adds the brand and corresponding preferences". An owned item adds its brand as a favourite for
// its item type. A brand to avoid is never changed or overruled: no favourite is added for a type it avoids.

type Entry = Record<string, unknown>;
const same = (a: string, b: string) => !!low(a) && low(a) === low(b);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Same brand when one name's words start the other's: "On" and "On running", not "On" and "Onia". */
const related = (a: string, b: string) => { const x = words(a), y = words(b); const [s, l] = x.length <= y.length ? [x, y] : [y, x]; return s.length > 0 && s.every((w, i) => l[i] === w); };
const nameOf = (e: unknown) => (typeof e === 'string' ? e.trim() : e && typeof e === 'object' ? str((e as Entry).name ?? (e as Entry).brand) : '');

/** The saved brands after noting owned items (brand + item type). Returns the same array when nothing changes. */
export function withOwnedBrands(saved: unknown, owned: { brand: string; category: string }[]): unknown[] {
  const list: unknown[] = Array.isArray(saved) ? [...saved] : [];
  let changed = false;
  const byBrand = new Map<string, { name: string; cats: Set<string> }>();
  for (const o of owned) {
    const name = o.brand.trim();
    if (!name || !o.category) continue;
    const k = low(name);
    if (!byBrand.has(k)) byBrand.set(k, { name, cats: new Set() });
    byBrand.get(k)!.cats.add(o.category);
  }
  for (const { name, cats } of byBrand.values()) {
    // A brand to avoid also covers the short and long forms of its name ("On" and "On running").
    const rules = brandRules(list.filter((e) => same(nameOf(e), name) || (e && typeof e === 'object' && (e as Entry).avoid === true && related(nameOf(e), name))));
    const avoided = (c: string) => rules.some((r) => r.avoid && (!r.categories.length || r.categories.includes(c)));
    const want = [...cats].filter((c) => !avoided(c));
    if (!want.length) continue;
    const i = list.findIndex((e) => same(nameOf(e), name) && !(e && typeof e === 'object' && (e as Entry).avoid === true));
    if (i < 0) { list.push({ name, is_favourite: true, avoid: false, categories: want.sort() }); changed = true; continue; }
    const e: Entry = typeof list[i] === 'string' ? { name: list[i] as string } : { ...(list[i] as Entry) };
    const had = Array.isArray(e.categories) ? (e.categories as unknown[]).map(str).filter(Boolean) : [];
    const next = [...new Set([...had, ...want])].sort();
    if (next.length !== had.length || typeof list[i] === 'string' || e.categories === undefined) {
      list[i] = { ...e, name: nameOf(e), is_favourite: true, avoid: false, categories: next };
      changed = true;
    }
  }
  return changed ? list : (Array.isArray(saved) ? saved : []);
}
