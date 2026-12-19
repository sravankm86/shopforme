// Deterministic ($0) wardrobe guardrails ported from validation/ops.py & repeat_caps.py.
// Executed in code inside Inngest workflows before any AI output touches Neon Postgres.

export type Role = 'base' | 'warm' | 'insulation';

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

export interface GuardOutfit {
  id?: string;
  scenarioId: string;
  scenarioSlug?: string;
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

function compositionKey(items: { itemId: string; role: Role }[]): string {
  const byRole: Record<Role, string[]> = { base: [], warm: [], insulation: [] };
  for (const edge of items) byRole[edge.role].push(edge.itemId);
  return JSON.stringify([
    [...new Set(byRole.base)].sort(),
    [...new Set(byRole.warm)].sort(),
    [...new Set(byRole.insulation)].sort(),
  ]);
}

export function isItemEligible(item: GuardItem): boolean {
  if (item.isRejected || item.stage === 'archived') return false;
  if (item.stage === 'watchlist') return true;
  if (item.stage === 'ordered') return item.status === 'Unconfirmed' || item.status === 'Kept';
  return item.status === '' || item.status === 'Kept';
}

export function preflightCandidates(
  allItems: GuardItem[],
  existingOutfits: GuardOutfit[],
  candidates: GuardOutfit[],
  caps: RepeatCapConfig,
  blankExceptions: Set<string> = new Set(),
) {
  const itemById = new Map(allItems.map((i) => [i.id, i]));
  const exempt = new Set(caps.exemptCategories.map((c) => c.toLowerCase()));
  const usage = new Map<string, number>();
  const perScenario = new Map<string, number>();
  const liveCombos = new Set<string>();
  const rejectedCombos = new Set<string>();

  for (const o of existingOutfits) {
    const comp = compositionKey(o.items);
    if (o.isRejected) {
      rejectedCombos.add(comp);
      continue;
    }
    if (o.isRetired) continue;
    const isTentative = o.items.some((e) => itemById.get(e.itemId)?.stage === 'watchlist');
    if (isTentative) continue;
    liveCombos.add(comp);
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
    let isTentative = false;

    for (const edge of cand.items) {
      const it = itemById.get(edge.itemId);
      if (!it) {
        reasons.push(`missing_item:${edge.itemId}`);
        continue;
      }
      if (it.stage === 'watchlist') isTentative = true;
      if (!isItemEligible(it)) reasons.push(`ineligible:${it.id}`);
      if (it.scenarioIds.length > 0 && !it.scenarioIds.includes(cand.scenarioId)) {
        reasons.push(`scenario_violation:${it.id}`);
      } else if (it.scenarioIds.length === 0 && !blankExceptions.has(it.id)) {
        reasons.push(`untagged:${it.id}`);
      }
      if (edge.role === 'base') {
        if (it.layer === 'Shoes' || it.category === 'Shoes') hasShoes = true;
        else if (it.layer === 'Base' || it.layer === 'Dress Jacket') hasBase = true;
        else reasons.push(`wrong_role:${it.id}`);
        if (it.weatherMode === 'Hot' || it.weatherMode === 'Cold') baseModes.add(it.weatherMode);
      } else if (edge.role === 'warm' && it.layer !== 'Warm') {
        reasons.push(`wrong_role:${it.id}`);
      } else if (edge.role === 'insulation' && it.layer !== 'Insulation') {
        reasons.push(`wrong_role:${it.id}`);
      }
    }

    if (!isTentative) {
      if (!hasBase) reasons.push('missing_base');
      if (cand.scenarioSlug !== 'home' && !hasShoes) reasons.push('missing_shoes');
    }
    if (baseModes.size > 1) reasons.push('weather_conflict:Hot+Cold');

    const comp = compositionKey(cand.items);
    if (rejectedCombos.has(comp)) reasons.push('rejected_exact');
    if (!isTentative && liveCombos.has(comp)) reasons.push('duplicate_composition');

    if (!isTentative && reasons.length === 0) {
      for (const id of new Set(cand.items.map((e) => e.itemId))) {
        const it = itemById.get(id)!;
        if (exempt.has(it.category.toLowerCase())) continue;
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
      if (!isTentative) {
        liveCombos.add(comp);
        for (const id of new Set(cand.items.map((e) => e.itemId))) {
          usage.set(id, (usage.get(id) ?? 0) + 1);
          const k = `${id}:${cand.scenarioId}`;
          perScenario.set(k, (perScenario.get(k) ?? 0) + 1);
        }
      }
    }
  });

  return { ok: rejected.length === 0, accepted, rejected };
}
