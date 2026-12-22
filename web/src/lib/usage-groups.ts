// Dec 22: Wardrobe and Outfits grouped by how things get used, with nothing hard-coded and
// nothing asked of the person. Two action groups come first (items in no kept look, and
// items used the most); the rest are clusters of items worn the same way, named from the
// person's own occasion names. Everything is computed from the looks they kept.

export interface UgItem { id: string; category: string }
export interface UgLook { id: string; scenarioId: string; kept: boolean; itemIds: string[] }
export interface UgScenario { id: string; name: string }
export interface UgSection<T> { id: string; name: string; sub?: string; items: T[]; action: boolean }

const CUT = 0.35; // average-link cut between groups
const FOLD = 0.6; // a single item joins its nearest group when closer than this

type Vec = number[];
const dist = (a: Vec, b: Vec) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));

/** "Cold, outdoors" -> "Cold outdoors"; the person's own words, tidied. */
export function occasionPhrase(name: string): string {
  const t = name.replace(/\s*,\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

export function usageProfiles(items: UgItem[], looks: UgLook[], scenarios: UgScenario[]) {
  const sc = scenarios.map((s) => s.id);
  const kept = new Map<string, number[]>();
  const co = new Map<string, Map<string, number>>();
  for (const l of looks) {
    const idx = sc.indexOf(l.scenarioId);
    for (const i of l.itemIds) {
      if (l.kept && idx >= 0) {
        const v = kept.get(i) ?? sc.map(() => 0);
        v[idx] += 1;
        kept.set(i, v);
      }
      const m = co.get(i) ?? new Map<string, number>();
      for (const j of l.itemIds) if (j !== i) m.set(j, (m.get(j) ?? 0) + 1);
      co.set(i, m);
    }
  }
  const prof = (id: string): Vec | null => {
    const v = kept.get(id);
    const t = v?.reduce((a, b) => a + b, 0) ?? 0;
    return v && t ? v.map((x) => x / t) : null;
  };
  const feat = new Map<string, Vec>();
  for (const it of items) {
    const a = prof(it.id);
    if (!a) continue;
    let acc = sc.map(() => 0), n = 0;
    for (const [j, c] of co.get(it.id) ?? []) {
      const p = prof(j);
      if (!p) continue;
      acc = acc.map((x, k) => x + c * p[k]);
      n += c;
    }
    feat.set(it.id, n ? a.map((x, k) => (x + acc[k] / n) / 2) : a);
  }
  const keptCount = (id: string) => kept.get(id)?.reduce((a, b) => a + b, 0) ?? 0;
  return { feat, keptCount, keptBy: (id: string) => kept.get(id) ?? sc.map(() => 0) };
}

export function clusterByUse(ids: string[], feat: Map<string, Vec>): string[][] {
  let cl = ids.filter((id) => feat.has(id)).map((id) => [id]);
  const cd = (A: string[], B: string[]) => {
    let s = 0;
    for (const a of A) for (const b of B) s += dist(feat.get(a)!, feat.get(b)!);
    return s / (A.length * B.length);
  };
  while (cl.length > 1) {
    let best = { d: Infinity, a: 0, b: 0 };
    for (let a = 0; a < cl.length; a++) for (let b = a + 1; b < cl.length; b++) {
      const d = cd(cl[a], cl[b]);
      if (d < best.d) best = { d, a, b };
    }
    if (best.d > CUT) break;
    cl[best.a] = [...cl[best.a], ...cl[best.b]];
    cl = cl.filter((_, i) => i !== best.b);
  }
  let changed = true;
  while (changed && cl.length > 1) {
    changed = false;
    for (let x = 0; x < cl.length; x++) {
      if (cl[x].length !== 1) continue;
      let best = { d: Infinity, y: -1 };
      for (let y = 0; y < cl.length; y++) if (y !== x) { const d = cd(cl[x], cl[y]); if (d < best.d) best = { d, y }; }
      if (best.d < FOLD) {
        cl[best.y] = [...cl[best.y], ...cl[x]];
        cl = cl.filter((_, i) => i !== x);
        changed = true;
        break;
      }
    }
  }
  return cl;
}

/** Name a group from the occasions its items are kept for: the top one, or the top two when close. */
export function nameGroup(ids: string[], keptBy: (id: string) => number[], scenarios: UgScenario[]): string {
  const tot = scenarios.map(() => 0);
  for (const id of ids) keptBy(id).forEach((v, k) => (tot[k] += v));
  const order = tot.map((v, k) => [v, k]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]);
  if (!order.length) return 'Other';
  const first = occasionPhrase(scenarios[order[0][1]].name);
  if (order[1] && order[1][0] >= 0.6 * order[0][0]) return `${first} and ${occasionPhrase(scenarios[order[1][1]].name).toLowerCase()}`;
  return first;
}

export function wardrobeSections<T extends UgItem>(input: {
  shown: T[];            // items on screen after search, weather and category
  all: T[];              // every owned item, to learn groups from
  looks: UgLook[];       // live looks (kept and not yet decided)
  scenarios: UgScenario[];
  repeatCap: number;     // the person's overall repeat cap
  exempt: string[];      // categories that can repeat without limit
  category?: string;     // a category chip, if one is on
}): UgSection<T>[] {
  const { feat, keptCount, keptBy } = usageProfiles(input.all, input.looks, input.scenarios);
  const shownIds = new Set(input.shown.map((i) => i.id));
  const used = new Set<string>();
  const out: UgSection<T>[] = [];
  const take = (id: string, name: string, sub: string, pred: (i: T) => boolean, action: boolean) => {
    const its = input.shown.filter((i) => !used.has(i.id) && pred(i));
    its.forEach((i) => used.add(i.id));
    if (its.length) out.push({ id, name, sub, items: its, action });
  };
  take('unused', 'Not in a kept look', 'Style them in a look, or retire them.', (i) => keptCount(i.id) === 0, true);
  take('heavy', 'Used the most', `Each is in ${input.repeatCap} or more kept looks.`, (i) => !input.exempt.includes(i.category) && keptCount(i.id) >= input.repeatCap, true);
  const pool = input.all.filter((i) => !input.category || i.category === input.category).map((i) => i.id);
  const groups = clusterByUse(pool, feat).map((g) => ({ name: nameGroup(g, keptBy, input.scenarios), ids: new Set(g) }));
  const merged: { name: string; ids: Set<string> }[] = [];
  for (const g of groups) {
    const m = merged.find((x) => x.name === g.name);
    if (m) g.ids.forEach((id) => m.ids.add(id)); else merged.push(g);
  }
  const named: UgSection<T>[] = [];
  merged.forEach((g, k) => {
    const its = input.shown.filter((i) => !used.has(i.id) && g.ids.has(i.id));
    its.forEach((i) => used.add(i.id));
    if (its.length) named.push({ id: 'g' + k, name: g.name, items: its, action: false });
  });
  named.sort((a, b) => b.items.length - a.items.length);
  out.push(...named);
  const rest = input.shown.filter((i) => !used.has(i.id) && shownIds.has(i.id));
  if (rest.length) out.push({ id: 'rest', name: 'Other', items: rest, action: false });
  return out;
}
