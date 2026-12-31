// Dec 26 (his words): "When an outfit are not generated, we need explain why and we need a clear workflow for
// suggest an outfit". When a Generate makes nothing, the app says in one plain line what stopped it, naming the
// item or rule, and offers next steps. The reason comes from the reasons the gate already records for each
// outfit it turned down. The closest outfit is the turned-down one that breaks exactly one soft rule, so showing
// it costs no new model call. Hard faults (a missing or unavailable item, a broken shape, an outfit he hid or
// already has) never make it the closest, because those aren't outfits to keep anyway.

export interface EmptyItem { id: string; label: string; weatherMode?: string | null }
export interface EmptyCandidate { scenarioId: string; weatherMode?: string | null; items: { itemId: string; role: 'base' | 'warm' }[] }
export type EmptyFix =
  | { kind: 'weather'; weather: 'Hot' | 'Cold'; label: string }
  | { kind: 'item'; itemId: string; label: string }
  | { kind: 'limits'; label: string };
export interface EmptyWhy { text: string; fix?: EmptyFix }
/** The reason shown when no recorded rule explains an empty Generate. */
export const EMPTY_NONE = "The stylist couldn't put an outfit together this time.";
export const EMPTY_GENERIC = "The stylist couldn't put a complete outfit together from what fits.";
export interface ClosestOutfit { scenarioId: string; weatherMode: string | null; items: { itemId: string; role: 'base' | 'warm' }[]; rule: string }

type Kind = 'weather' | 'occasion' | 'cap' | 'shoes' | 'duplicate' | 'shape' | 'other';
interface Parsed { kind: Kind; itemId?: string; detail?: string }

export function parseReason(r: string): Parsed {
  const [code, a, b] = r.split(':');
  if (code === 'weather_conflict' && a && a !== 'Hot+Cold') return { kind: 'weather', itemId: a, detail: (b ?? '').split('!=')[0] };
  if (code === 'weather_conflict') return { kind: 'shape', detail: 'mixed' };
  if (code === 'scenario_violation') return { kind: 'occasion', itemId: a };
  if (code === 'overall_cap' || code === 'scenario_cap') return { kind: 'cap', itemId: a, detail: (b ?? '').split('>')[1] };
  if (code === 'missing_shoes') return { kind: 'shoes' };
  if (code === 'duplicate_composition' || code === 'rejected_exact') return { kind: 'duplicate' };
  if (code === 'missing_base' || code.startsWith('shape') || code === 'wrong_role' || code === 'empty_outfit') return { kind: 'shape' };
  return { kind: 'other' };
}

const SOFT: Kind[] = ['weather', 'occasion', 'cap', 'shoes'];
// "The Navy Sandals are", "The Pony Tee is": names that end in a plain s read as plural.
const plural = (label: string) => /[^s]s$/i.test(label.trim());
const is = (label: string) => (plural(label) ? 'are' : 'is');
const isnt = (label: string) => (plural(label) ? "aren't" : "isn't");
const key = (p: Parsed) => p.kind + ':' + (p.itemId ?? '');

function ruleLine(p: Parsed, label: (id: string) => string, occasion: string): string {
  const it = p.itemId ? label(p.itemId) : '';
  if (p.kind === 'weather') return `The ${it} ${is(it)} for ${(p.detail || 'other').toLowerCase()} weather`;
  if (p.kind === 'occasion') return `The ${it} ${isnt(it)} tagged for ${occasion}`;
  if (p.kind === 'cap') return `The ${it} ${is(it)} already in ${p.detail ?? 'the most'} outfits, your limit`;
  if (p.kind === 'shoes') return `It has no shoes for ${occasion}`;
  return 'It breaks one of your wardrobe rules';
}

/** The one main reason, in a plain line, and the fix that matches it. */
export function explainEmpty(input: {
  rejectedReasons: string[][];
  items: EmptyItem[];
  occasion: string;
  weather?: 'Hot' | 'Cold' | null;
  requiredIds: string[];
  filteredBeforeGate?: number;
}): EmptyWhy {
  const byId = new Map(input.items.map((i) => [i.id, i]));
  const label = (id: string) => byId.get(id)?.label || 'item';
  const occ = input.occasion || 'this occasion';
  if (!input.rejectedReasons.length) {
    return { text: input.requiredIds.length ? "The stylist couldn't make an outfit that keeps every item you picked." : EMPTY_NONE };
  }
  // Count each cause once per outfit, then take the most common one. Kept items win ties, since he chose them.
  const counts = new Map<string, { p: Parsed; n: number }>();
  for (const reasons of input.rejectedReasons) {
    const seen = new Set<string>();
    for (const r of reasons) {
      const p = parseReason(r);
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const c = counts.get(k) ?? { p, n: 0 };
      c.n += p.itemId && input.requiredIds.includes(p.itemId) ? 1.5 : 1;
      counts.set(k, c);
    }
  }
  const rank = (k: Kind) => (SOFT.includes(k) ? 0 : k === 'duplicate' ? 1 : 2);
  const top = [...counts.values()].sort((x, y) => rank(x.p.kind) - rank(y.p.kind) || y.n - x.n)[0].p;
  const it = top.itemId ? label(top.itemId) : '';
  switch (top.kind) {
    case 'weather': {
      const w = (top.detail === 'Hot' ? 'Hot' : 'Cold') as 'Hot' | 'Cold';
      const picked = input.weather ? `, and you picked ${input.weather}` : `, and these outfits are for ${w === 'Hot' ? 'cold' : 'hot'} weather`;
      const kept = !!top.itemId && input.requiredIds.includes(top.itemId);
      return { text: `The ${it} ${is(it)} for ${w.toLowerCase()} weather${picked}.`, ...(kept ? { fix: { kind: 'weather', weather: w, label: `Generate for ${w} weather` } } : {}) };
    }
    case 'occasion':
      return { text: `The ${it} ${isnt(it)} tagged for ${occ}.`, fix: { kind: 'item', itemId: top.itemId!, label: `Edit the ${it}` } };
    case 'cap':
      return { text: `The ${it} ${is(it)} already in ${top.detail ?? 'the most'} outfits, your limit for one item.`, fix: { kind: 'limits', label: 'Change repeat limits' } };
    case 'shoes':
      return { text: `None of your shoes fit ${occ}${input.weather ? ' in ' + input.weather.toLowerCase() + ' weather' : ''}.` };
    case 'duplicate':
      return { text: 'Every outfit the stylist made is one you already have or hid.' };
    default:
      return { text: EMPTY_GENERIC };
  }
}

/** The turned-down outfit that breaks exactly one soft rule; the first such one wins. */
export function closestOutfit(input: {
  candidates: EmptyCandidate[];
  rejected: { index: number; reasons: string[] }[];
  items: EmptyItem[];
  occasion: string;
}): ClosestOutfit | null {
  const byId = new Map(input.items.map((i) => [i.id, i]));
  const label = (id: string) => byId.get(id)?.label || 'item';
  for (const r of input.rejected) {
    const parsed = r.reasons.map(parseReason);
    if (parsed.some((p) => !SOFT.includes(p.kind))) continue;
    const keys = new Set(parsed.map(key));
    if (keys.size !== 1) continue;
    const c = input.candidates[r.index];
    if (!c || !c.items.length) continue;
    return { scenarioId: c.scenarioId, weatherMode: c.weatherMode ?? null, items: c.items, rule: ruleLine(parsed[0], label, input.occasion || 'this occasion') };
  }
  return null;
}

/** Order-free key for an outfit's items, to find the saved closest outfit again on the client. */
export const itemsKey = (items: { itemId: string }[]) => items.map((e) => e.itemId).sort().join('|');

interface BuildRun {
  id: string; jobName: string | null; status: string; createdAt: string; finishedAt: string | null;
  payload?: { batchId?: string; count?: number; createdOutfitIds?: string[]; emptyWhy?: EmptyWhy; closest?: ClosestOutfit };
}
/** A Generate is one batch of runs, one per occasion. It counts as empty once every run finished and none made an
 * outfit, within ten minutes of the last one finishing. The run with a fix (else with a reason) speaks for it. */
export function emptyBatch<R extends BuildRun>(runs: R[], last: R, now: number): { run: R; closest?: ClosestOutfit; count: number } | null {
  const batch = runs.filter((r) => r.jobName === 'build_outfits' && (last.payload?.batchId ? r.payload?.batchId === last.payload.batchId : r.id === last.id));
  if (!batch.length || !batch.every((r) => r.status === 'partial' && !r.payload?.createdOutfitIds?.length)) return null;
  const done = Math.max(...batch.map((r) => Date.parse(r.finishedAt ?? r.createdAt)));
  if (!(now - done < 10 * 60e3)) return null;
  const run = batch.find((r) => r.payload?.emptyWhy?.fix) ?? batch.find((r) => r.payload?.emptyWhy) ?? last;
  const closest = batch.find((r) => r.payload?.closest)?.payload?.closest;
  return { run, ...(closest ? { closest } : {}), count: batch.reduce((a, r) => a + (r.payload?.count ?? 0), 0) };
}

/** Dec 26: a kept item that no outfit can use, found before the stylist runs (no model call). */
export type AnchorBlock =
  | { itemId: string; cause: 'weather' | 'warm'; needs: 'Hot' | 'Cold' }
  | { itemId: string; cause: 'occasion'; scenarioId: string }
  | { itemId: string; cause: 'cap'; cap: number }
  | { itemId: string; cause: 'home' | 'other' };

export function explainAnchorBlock(b: AnchorBlock, label: string, occasion: string, weather?: 'Hot' | 'Cold' | null): EmptyWhy {
  const it = label || 'item';
  const occ = occasion || 'this occasion';
  const picked = weather ? `, and you picked ${weather}` : '';
  switch (b.cause) {
    case 'weather':
      return { text: `The ${it} ${is(it)} for ${b.needs.toLowerCase()} weather${picked}.`, fix: { kind: 'weather', weather: b.needs, label: `Generate for ${b.needs} weather` } };
    case 'warm':
      return { text: `The ${it} ${is(it)} a warm layer${picked}.`, fix: { kind: 'weather', weather: 'Cold', label: 'Generate for Cold weather' } };
    case 'occasion':
      return { text: `The ${it} ${isnt(it)} tagged for ${occ}.`, fix: { kind: 'item', itemId: b.itemId, label: `Edit the ${it}` } };
    case 'cap':
      return { text: `The ${it} ${is(it)} already in ${b.cap} outfits, your limit for one item.`, fix: { kind: 'limits', label: 'Change repeat limits' } };
    case 'home':
      return { text: `Home outfits leave out warm layers and shoes, so the ${it} can't be in one.` };
    default:
      return { text: `The ${it} can't go in a ${occ} outfit right now.` };
  }
}

/** Dec 30 (his words): "We need a better experience for fell Short". When a Generate makes fewer outfits than he asked
 *  for, the sheet counts honestly, names the one rule that stopped the rest with the item it was about, and offers
 *  fixes that need no web search: make the rest without that item, let it past its repeat limit once, or the closest
 *  outfit. The reason comes from the reasons the gate already recorded, so it costs no model call. */
export interface ShortWhy { text: string; itemId?: string; cause: 'cap' | 'occasion' | 'weather' | 'shoes' | 'duplicate' | 'other' }
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export function explainShort(input: { made: number; asked: number; rejectedReasons: string[][]; items: EmptyItem[]; occasion: string }): ShortWhy | null {
  const missing = input.asked - input.made;
  if (missing <= 0) return null;
  const byId = new Map(input.items.map((i) => [i.id, i]));
  const label = (id: string) => byId.get(id)?.label || 'item';
  const occ = input.occasion || 'this occasion';
  const more = input.made === 0 ? (missing === 1 ? 'The outfit' : 'The outfits') : missing === 1 ? 'One more' : `The other ${missing}`;
  const counts = new Map<string, { code: string; id: string; next: number; cap: number; n: number }>();
  for (const reasons of input.rejectedReasons) {
    const seen = new Set<string>();
    for (const r of reasons) {
      const [code, id = '', d = ''] = r.split(':');
      const k = code + ':' + id;
      if (seen.has(k)) continue;
      seen.add(k);
      const [next, cap] = d.split('>').map(Number);
      const c = counts.get(k) ?? { code, id, next: next || 0, cap: cap || 0, n: 0 };
      c.n++;
      counts.set(k, c);
    }
  }
  const order = ['scenario_cap', 'overall_cap', 'scenario_violation', 'weather_conflict', 'missing_shoes', 'duplicate_composition', 'rejected_exact'];
  const top = [...counts.values()].filter((c) => order.includes(c.code)).sort((a, b) => b.n - a.n || order.indexOf(a.code) - order.indexOf(b.code))[0];
  if (!top) return { text: input.made === 0 ? "The stylist couldn't find an outfit that fits your rules." : `The stylist found only ${input.made} outfit${input.made === 1 ? '' : 's'} that fit your rules.`, cause: 'other' };
  const it = label(top.id);
  const plural = /[^s]s$/i.test(it.trim());
  switch (top.code) {
    case 'scenario_cap':
    case 'overall_cap': {
      const time = ORD[top.next] ? `a ${ORD[top.next]} time` : `${top.next} times`;
      const where = top.code === 'scenario_cap' ? ` in ${occ}` : '';
      const limit = top.code === 'scenario_cap' ? `${top.cap} an occasion` : `${top.cap} overall`;
      return { text: `${more} would have used the ${it} ${time}${where}, and your limit is ${limit}.`, itemId: top.id, cause: 'cap' };
    }
    case 'scenario_violation':
      return { text: `${more} needed the ${it}, which ${plural ? "aren't" : "isn't"} tagged ${occ}.`, itemId: top.id, cause: 'occasion' };
    case 'weather_conflict':
      return top.id && top.id !== 'Hot+Cold'
        ? { text: `${more} needed the ${it}, which ${plural ? 'are' : 'is'} for other weather.`, itemId: top.id, cause: 'weather' }
        : { text: `${more} mixed hot and cold weather items.`, cause: 'weather' };
    case 'missing_shoes':
      return { text: `${more} had no shoes that fit ${occ}.`, cause: 'shoes' };
    default:
      return { text: `${more} matched outfits you already have or hid, apart from shoes or extras.`, cause: 'duplicate' };
  }
}

/** Dec 31: an item the repeat limits left out of a Generate, before the stylist saw the list. */
export interface CappedOut { itemId: string; kind: string; scope: 'occasion' | 'overall'; cap: number }

/** Dec 31: when a Generate made fewer than asked and no recorded reason explains it, the repeat limits usually do: they
 *  take items off the stylist's list, so no rejection names them. Name the most needed one (a top or bottom first),
 *  so the sheet can offer "Allow it once more". */
export function explainCappedOut(input: { made: number; asked: number; capped: CappedOut[]; items: EmptyItem[]; occasion: string }): ShortWhy | null {
  const missing = input.asked - input.made;
  if (missing <= 0 || !input.capped.length) return null;
  const rank = (k: string) => (['top', 'bottom', 'set', 'onepiece'].includes(k) ? 0 : k === 'warm' ? 1 : 2);
  const top = [...input.capped].sort((a, b) => rank(a.kind) - rank(b.kind))[0];
  const it = input.items.find((i) => i.id === top.itemId)?.label || 'item';
  const plural = /[^s]s$/i.test(it.trim());
  const more = input.made === 0 ? (missing === 1 ? 'The outfit' : 'The outfits') : missing === 1 ? 'One more' : `The other ${missing}`;
  const where = top.scope === 'occasion' ? ` in ${input.occasion || 'this occasion'}` : '';
  const limit = top.scope === 'occasion' ? `${top.cap} an occasion` : `${top.cap} overall`;
  return { text: `${more} ran out of items your repeat limits allow: the ${it} ${plural ? 'are' : 'is'} already in ${top.cap} outfits${where}, and your limit is ${limit}.`, itemId: top.itemId, cause: 'cap' };
}
