// Deterministic ($0) wardrobe guardrails ported from validation/ops.py & repeat_caps.py.
// Executed in code inside Inngest workflows before any AI output touches Neon Postgres.

export type Role = 'base' | 'warm';

export interface GuardItem {
  id: string;
  stage: 'watchlist' | 'ordered' | 'owned' | 'archived';
  status: string;
  category: string;
  layer: string;
  weatherMode: 'Hot' | 'Cold' | 'All';
  isRejected: boolean;
  scenarioIds: string[];
  brandName?: string;
  name?: string;
  color?: string;
  sizeLabel?: string;
  productUrl?: string | null;
  orderRef?: string | null;
  sku?: string | null;
}

/** Dec 27 (his pick "Kept outfits widen tags"): an item he has in a kept outfit counts for that outfit's occasion,
 * whatever its own tags say. Untagged items already fit any occasion and stay as they are. Hidden and retired
 * outfits don't count. Saved tags are not changed; this widens only what one run may use.
 */
export function withKeptOccasions(items: GuardItem[], outfits: GuardOutfit[]): GuardItem[] {
  const extra = new Map<string, Set<string>>();
  for (const o of outfits) {
    if (!o.isLocked || o.isRejected || o.isRetired) continue;
    for (const e of o.items) (extra.get(e.itemId) ?? extra.set(e.itemId, new Set()).get(e.itemId)!).add(o.scenarioId);
  }
  return items.map((item) => {
    const add = extra.get(item.id);
    if (!add || !item.scenarioIds.length) return item;
    const next = [...new Set([...item.scenarioIds, ...add])];
    return next.length === item.scenarioIds.length ? item : { ...item, scenarioIds: next };
  });
}

/** Explicit build-around selection overrides only the anchor's occasion preference for this run.
 * Do not modify saved tags or relax weather, availability, caps or other items' preferences.
 */
export function withExplicitAnchorOccasion(items: GuardItem[], anchorId?: string | null | string[], scenarioId?: string | null): GuardItem[] {
  const ids = new Set((Array.isArray(anchorId) ? anchorId : [anchorId]).filter((x): x is string => !!x));
  if (!ids.size || !scenarioId) return items;
  return items.map((item) =>
    ids.has(item.id) && item.scenarioIds.length && !item.scenarioIds.includes(scenarioId)
      ? { ...item, scenarioIds: [...item.scenarioIds, scenarioId] }
      : item,
  );
}

export interface GuardOutfit {
  id?: string;
  scenarioId: string;
  scenarioSlug?: string;
  weatherMode?: 'Hot' | 'Cold' | 'All';
  items: { itemId: string; role: Role }[];
  isLocked?: boolean;
  isRejected?: boolean;
  isRetired?: boolean;
}

export interface RepeatCapConfig {
  overall: number;
  perScenario: Record<string, number>;
  exemptCategories: string[];
}

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_', 'srsltid',
]);

export function normalizeUrl(url?: string | null): string {
  if (!url) return '';
  const text = url.trim();
  if (!text) return '';
  try {
    const parsed = new URL(text);
    const kept = [...parsed.searchParams.entries()]
      .filter(([k]) => !TRACKING_PARAMS.has(k.toLowerCase()))
      .sort(([a], [b]) => a.localeCompare(b));
    parsed.search = new URLSearchParams(kept).toString();
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    parsed.hash = '';
    return parsed.toString().toLowerCase();
  } catch {
    return text.toLowerCase().replace(/\/+$/, '');
  }
}

function normToken(v?: string | null): string {
  return String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function dedupeItem(
  existing: GuardItem[],
  incoming: Pick<GuardItem, 'brandName' | 'name' | 'color' | 'sizeLabel' | 'productUrl' | 'orderRef' | 'sku'>,
) {
  const inOrder = normToken(incoming.orderRef);
  const inSku = normToken(incoming.sku);
  const inUrl = normalizeUrl(incoming.productUrl);
  const inBrand = normToken(incoming.brandName);
  const inName = normToken(incoming.name);
  const inColor = normToken(incoming.color);
  const inSize = normToken(incoming.sizeLabel);
  const inTokens = new Set(inName ? inName.split(' ') : []);

  const exact: { id: string; status: string; blocked: boolean; signals: string[] }[] = [];
  const ambiguous: { id: string; status: string; blocked: boolean; signals: string[] }[] = [];

  for (const item of existing) {
    const signals: string[] = [];
    if (inOrder && normToken(item.orderRef) === inOrder) signals.push('order_ref');
    if (inSku && normToken(item.sku) === inSku) signals.push('sku');
    if (inUrl && normalizeUrl(item.productUrl) === inUrl) signals.push('url');
    const exBrand = normToken(item.brandName);
    const exName = normToken(item.name);
    const exColor = normToken(item.color);
    const exSize = normToken(item.sizeLabel);
    if (inBrand && exBrand === inBrand && inName && exName) {
      if (
        inName === exName &&
        (!inColor || !exColor || inColor === exColor) &&
        (!inSize || !exSize || inSize === exSize)
      ) {
        signals.push('brand_style_color_size');
      } else {
        const exTokens = new Set(exName.split(' '));
        const inter = [...inTokens].filter((t) => exTokens.has(t)).length;
        const union = new Set([...inTokens, ...exTokens]).size || 1;
        if (inter / union >= 0.6 && (!inColor || !exColor || inColor === exColor)) {
          signals.push('brand_similar_name');
        }
      }
    }
    if (!signals.length) continue;
    const blocked =
      item.stage === 'archived' ||
      ['Returned', 'Passed on', 'Return started'].includes(item.status);
    const entry = { id: item.id, status: item.status, blocked, signals };
    if (signals.some((s) => s === 'order_ref' || s === 'sku' || s === 'brand_style_color_size')) {
      exact.push(entry);
    } else {
      ambiguous.push(entry);
    }
  }

  const action = exact.length
    ? exact.some((e) => e.blocked)
      ? 'block_returned_or_removed'
      : 'reuse_canonical'
    : ambiguous.length
      ? 'ask_user'
      : 'create_new';

  return { action, exactMatches: exact, ambiguousMatches: ambiguous };
}

/** Dec 30 (his words): "We should consider shoes as accessories and we should not generate if only thing they differ ON
 *  is accessories." The duplicate key for generated outfits leaves out shoes and accessories; hand-made outfits never
 *  pass this check, so he can still save two that differ only in those. */
export const isAccessory = (i: Pick<GuardItem, 'category' | 'layer'> | undefined) =>
  !!i && (i.layer === 'Shoes' || i.category === 'Shoes' || i.category === 'Accessories');
function compositionKey(items: { itemId: string; role: Role }[]): string {
  const byRole: Record<Role, string[]> = { base: [], warm: [] };
  for (const edge of items) byRole[edge.role].push(edge.itemId);
  return JSON.stringify([
    [...new Set(byRole.base)].sort(),
    [...new Set(byRole.warm)].sort(),
  ]);
}
/** Same clothes with only shoes or accessories changed count as one outfit. */
export function clothesKey(items: { itemId: string; role: Role }[], itemById: Map<string, GuardItem>): string {
  return compositionKey(items.filter((e) => !isAccessory(itemById.get(e.itemId))));
}

/** Dec 30 (his words): to-buy items join a Generate "Only on the board", and a board item joins only the occasions it's
 *  tagged for. An untagged item fits any occasion; a tag for another weather of the same occasion still fits (that run
 *  widens it). Any other board item sits out of this run, and the board warned him before Generate. */
export function boardFit(
  items: GuardItem[],
  ids: string[],
  scenarioId: string | null | undefined,
  sameOccasion: (a: string, b: string) => boolean = (a, b) => a === b,
): { keep: string[]; sitOut: string[]; items: GuardItem[] } {
  if (!scenarioId || !ids.length) return { keep: ids, sitOut: [], items };
  const byId = new Map(items.map((i) => [i.id, i]));
  const keep: string[] = [], sitOut: string[] = [], widen = new Set<string>();
  for (const id of ids) {
    const it = byId.get(id);
    if (!it || !it.scenarioIds.length || it.scenarioIds.includes(scenarioId)) keep.push(id);
    else if (it.scenarioIds.some((s) => sameOccasion(s, scenarioId))) { keep.push(id); widen.add(id); }
    else sitOut.push(id);
  }
  return {
    keep,
    sitOut,
    items: widen.size ? items.map((i) => (widen.has(i.id) ? { ...i, scenarioIds: [...i.scenarioIds, scenarioId] } : i)) : items,
  };
}

export function isItemEligible(item: GuardItem): boolean {
  if (item.isRejected || item.stage === 'archived') return false;
  if (item.stage === 'watchlist') return true;
  if (item.stage === 'ordered') return item.status === 'Unconfirmed' || item.status === 'Kept';
  return item.status === '' || item.status === 'Kept';
}

/**
 * Outfit shape check: one complete base (top + bottom, a set, or a one-piece with an
 * optional top), at most one pair of shoes and one warm layer, nothing doubled.
 * Added after evals showed models proposing two tops or a top with no bottom.
 */
export function structureIssues(pieces: GuardItem[], isHome: boolean): string[] {
  const kind = (i: GuardItem) =>
    i.layer === 'Shoes' || i.category === 'Shoes' ? 'shoes'
      : i.layer === 'Warm' ? 'warm'
        : i.layer === 'Dress Jacket' ? 'jacket'
          : i.category === 'Pants' || i.category === 'Shorts' ? 'bottom'
            : i.category === 'Sets' ? 'set'
              : i.category === 'One-pieces' ? 'onepiece'
                : i.category === 'Accessories' ? 'accessory' : 'top';
  const n = (k: string) => pieces.filter((i) => kind(i) === k).length;
  const out: string[] = [];
  const tops = n('top'), bottoms = n('bottom'), sets = n('set'), ones = n('onepiece');
  if (tops > 1) out.push('shape:two_tops');
  if (bottoms > 1) out.push('shape:two_bottoms');
  if (sets + ones > 1) out.push('shape:two_base_outfits');
  if (sets === 1 && tops + bottoms > 0) out.push('shape:set_padded');
  if (ones === 1 && bottoms > 0) out.push('shape:bottom_under_onepiece');
  if (sets + ones === 0 && (tops === 0 || bottoms === 0)) out.push('shape:incomplete_base');
  if (n('shoes') > 1) out.push('shape:two_shoes');
  if (n('warm') > 1) out.push('shape:two_warm_layers');
  if (isHome && n('warm') > 0) out.push('shape:warm_at_home');
  return out;
}

export function preflightCandidates(
  allItems: GuardItem[],
  existingOutfits: GuardOutfit[],
  candidates: GuardOutfit[],
  caps: RepeatCapConfig,
  blankExceptions: Set<string> = new Set(),
  // Dec 25 (Add outfits): the person set Shoes to None, so a look without shoes is what they asked for.
  // Dec 30 ("Allow it once more"): this item may go past its repeat limits in this run; saved limits stay as they are.
  opts: { allowNoShoes?: boolean; allowOnce?: string } = {},
) {
  const itemById = new Map(allItems.map((i) => [i.id, i]));
  const exempt = new Set(caps.exemptCategories.map((c) => c.toLowerCase()));
  const usage = new Map<string, number>();
  const perScenario = new Map<string, number>();
  const liveCombos = new Set<string>();
  const rejectedCombos = new Set<string>();

  for (const o of existingOutfits) {
    const comp = compositionKey(o.items);
    const clothes = clothesKey(o.items, itemById);
    if (o.isRejected) {
      rejectedCombos.add(comp);
      continue;
    }
    if (o.isRetired) continue;
    // Dec 30: every outfit gets the same checks, so an outfit with an item to buy counts as one you have for
    // duplicates. Repeat limits still count only outfits made of what you own.
    liveCombos.add(clothes);
    const isTentative = o.items.some((e) => itemById.get(e.itemId)?.stage === 'watchlist');
    if (isTentative) continue;
    for (const id of new Set(o.items.map((e) => e.itemId))) {
      usage.set(id, (usage.get(id) ?? 0) + 1);
      const k = `${id}:${o.scenarioId}`;
      perScenario.set(k, (perScenario.get(k) ?? 0) + 1);
    }
  }

  const accepted: { index: number; outfit: GuardOutfit }[] = [];
  const rejected: { index: number; reasons: string[] }[] = [];

  candidates.forEach((cand, index) => {
    const reasons: string[] = [];
    if (!cand.scenarioId) reasons.push('missing_scenario');
    if (!cand.items.length) reasons.push('empty_outfit');

    const baseModes = new Set<'Hot' | 'Cold'>();
    let hasBase = false;
    let hasShoes = false;

    for (const edge of cand.items) {
      const it = itemById.get(edge.itemId);
      if (!it) {
        reasons.push(`missing_item:${edge.itemId}`);
        continue;
      }
      if (!isItemEligible(it)) reasons.push(`ineligible:${it.id}`);
      // Empty occasion preference = OK with any occasion; non-empty must include the outfit's occasion.
      if (it.scenarioIds.length > 0 && !it.scenarioIds.includes(cand.scenarioId)) {
        reasons.push(`scenario_violation:${it.id}`);
      }
      void blankExceptions;
      // Weather compatibility: piece's weatherMode must include the outfit's weatherMode.
      if (
        cand.weatherMode &&
        cand.weatherMode !== 'All' &&
        it.weatherMode !== 'All' &&
        it.weatherMode !== cand.weatherMode
      ) {
        reasons.push(`weather_conflict:${it.id}:${it.weatherMode}!=${cand.weatherMode}`);
      }
      if (edge.role === 'base') {
        if (it.layer === 'Shoes' || it.category === 'Shoes') hasShoes = true;
        else if (it.layer === 'Base' || it.layer === 'Dress Jacket') hasBase = true;
        else reasons.push(`wrong_role:${it.id}`);
        if (it.weatherMode === 'Hot' || it.weatherMode === 'Cold') baseModes.add(it.weatherMode);
      } else if (edge.role === 'warm' && it.layer !== 'Warm') {
        reasons.push(`wrong_role:${it.id}`);
      }
    }

    reasons.push(...structureIssues(cand.items.map((e) => itemById.get(e.itemId)).filter((x): x is GuardItem => !!x), cand.scenarioSlug === 'home'));

    if (!hasBase) reasons.push('missing_base');
    if (cand.scenarioSlug !== 'home' && !hasShoes && !opts.allowNoShoes) reasons.push('missing_shoes');
    if (baseModes.size > 1) reasons.push('weather_conflict:Hot+Cold');

    const comp = compositionKey(cand.items);
    if (rejectedCombos.has(comp)) reasons.push('rejected_exact');
    const clothes = clothesKey(cand.items, itemById);
    if (liveCombos.has(clothes)) reasons.push('duplicate_composition');

    if (reasons.length === 0) {
      for (const id of new Set(cand.items.map((e) => e.itemId))) {
        const it = itemById.get(id)!;
        if (exempt.has(it.category.toLowerCase())) continue;
        if (opts.allowOnce === id) continue;
        const nextOverall = (usage.get(id) ?? 0) + 1;
        if (nextOverall > caps.overall) reasons.push(`overall_cap:${id}:${nextOverall}>${caps.overall}`);
        const scCap = caps.perScenario[cand.scenarioId];
        const nextSc = (perScenario.get(`${id}:${cand.scenarioId}`) ?? 0) + 1;
        if (scCap !== undefined && nextSc > scCap) reasons.push(`scenario_cap:${id}:${nextSc}>${scCap}`);
      }
    }

    if (reasons.length) {
      rejected.push({ index, reasons });
    } else {
      accepted.push({ index, outfit: cand });
      liveCombos.add(clothes);
      for (const id of new Set(cand.items.map((e) => e.itemId))) {
        usage.set(id, (usage.get(id) ?? 0) + 1);
        const k = `${id}:${cand.scenarioId}`;
        perScenario.set(k, (perScenario.get(k) ?? 0) + 1);
      }
    }
  });

  return { ok: rejected.length === 0, accepted, rejected };
}

/** Dec 25 (Add outfits): a candidate keeps every item the person picked and none of the kinds they set to None. */
export function candidateFitsPicks(
  items: { itemId: string }[],
  requiredIds: string[],
  skippedKinds: Set<string>,
  kindOf: (itemId: string) => string | undefined,
): boolean {
  if (!requiredIds.every((id) => items.some((e) => e.itemId === id))) return false;
  if (skippedKinds.size && items.some((e) => !requiredIds.includes(e.itemId) && skippedKinds.has(kindOf(e.itemId) ?? ''))) return false;
  return true;
}
