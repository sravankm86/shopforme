// Pure adaptive taste engine for Generate outfits (no DB / Next imports).
// Implements the 3-layer taste design:
//   1. Stated rules (policies, scope='styling' | limit)
//   2. Learned taste (decayed Beta posterior with finicky-hide high bar)
//   3. Recent examples (last 30d kept + reasoned hidden looks)

export type StylePattern = 'plain' | 'print' | 'tartan' | 'stripe' | 'graphic';
export type ShoeType = 'dress' | 'sneaker_slim' | 'sneaker_chunky' | 'sandal' | 'boot';
export type BottomType = 'jeans_light' | 'jeans_dark' | 'chino' | 'cord' | 'jogger' | 'shorts' | 'tartan';
export type LearnableKind = 'full' | 'finicky';
export type TasteDirection = '+' | '-';
export type TasteStatus = 'active' | 'fading' | 'expired';
export type TasteOverride = 'none' | 'confirmed' | 'rejected';

export interface ItemStyleTags {
  pattern: StylePattern;
  formality: 1 | 2 | 3;
  colorFamily: string;
  shoeType?: ShoeType;
  bottomType?: BottomType;
}

export interface TasteItemInput {
  id: string;
  name: string;
  shortName?: string;
  category: string;
  layer: string;
  color?: string;
  notes?: string;
  styleTags?: Partial<ItemStyleTags> | null;
}

export interface TasteGradeEvent {
  outputId: string;
  outfitId: string | null;
  event: 'saved' | 'liked' | 'rejected' | 'edited' | 'cleared' | 'note';
  createdAt: string | Date;
  scenarioSlug?: string | null;
  weather?: string | null;
  reasons?: string[];
  rejectReason?: string | null;
  note?: string | null;
  learnable?: LearnableKind | null;
  items: { itemId: string; role: string }[];
  removedItemIds?: string[];
  addedItemIds?: string[];
  extraFeatures?: string[];
  weightOverride?: number;
}

export interface LearnedTasteEvidence {
  keptCount: number;
  hiddenCount: number;
  finickyHiddenCount: number;
  editedCount: number;
  distinctFinickyDays60d: number;
  last5OutputIds: string[];
  lastSeenAt: string | null;
  topChips: Record<string, number>;
}

export interface LearnedTasteLine {
  featureKey: string;
  statement: string;
  direction: TasteDirection;
  alpha: number;
  beta: number;
  nEff: number;
  confidence: number;
  lowConfidence: boolean;
  status: TasteStatus;
  evidence: LearnedTasteEvidence;
  override: TasteOverride;
  overrideAt: string | null;
}

export const TASTE_HALF_LIFE_DAYS = 21;
export const TASTE_WINDOW_DAYS = 120;
export const FINICKY_WEIGHT = 0.15;
export const FINICKY_MIN_COUNT = 8;
export const FINICKY_MIN_DAYS = 3;
export const FINICKY_WINDOW_DAYS = 60;
export const FINICKY_RERANK_MULTIPLIER = 0.25;
export const OVERRIDE_EXPIRY_DAYS = 90;
export const CONFIRMED_HALF_LIFE_MULTIPLIER = 3;

const Z_80 = 1.2816;
const MS_PER_DAY = 86_400_000;

/**
 * Classifies a hide/reject action as reasoned ('full') or finicky ('finicky').
 * Bare 'Other' with no reject text or note counts as finicky.
 */
export function classifyHideLearnable(input: {
  reasons?: string[] | null;
  rejectReason?: string | null;
  note?: string | null;
}): LearnableKind {
  const hasRealChip = (input.reasons ?? []).some((r) => {
    const trimmed = String(r ?? '').trim();
    return trimmed.length > 0 && trimmed.toLowerCase() !== 'other';
  });
  if (hasRealChip) return 'full';
  if ((input.rejectReason ?? '').trim().length > 0) return 'full';
  if ((input.note ?? '').trim().length > 0) return 'full';
  return 'finicky';
}

export function inferColorFamily(color: string, name: string): string {
  const hay = `${color} ${name}`.toLowerCase();
  const families: [string, RegExp][] = [
    ['navy', /\bnavy\b/],
    ['blue_light', /\b(light blue|sky|powder|baby blue|sea breeze|ice blue|wash)\b/],
    ['blue', /\b(blue|indigo|cobalt|denim)\b/],
    ['green', /\b(green|olive|sage|forest|emerald|mojito|moss|mint|khaki green)\b/],
    ['red', /\b(red|burgundy|maroon|crimson|wine|rust|rose)\b/],
    ['brown', /\b(brown|tan|camel|saddle|mocha|chocolate|chestnut|khaki|beige|taupe|sand)\b/],
    ['black', /\bblack\b/],
    ['white', /\b(white|ivory|cream|off[- ]?white|ecru)\b/],
    ['grey', /\b(gr[ae]y|charcoal|silver|ash|heather)\b/],
    ['pink', /\b(pink|blush|coral|salmon)\b/],
    ['yellow', /\b(yellow|mustard|gold)\b/],
    ['purple', /\b(purple|lavender|plum|violet)\b/],
  ];
  for (const [family, rx] of families) {
    if (rx.test(hay)) return family;
  }
  return (color || '').trim().toLowerCase().split(/\s+/)[0] || 'neutral';
}

/** Deterministic fallback style tags from name, color, category, layer, and notes. */
export function inferStyleTagsFallback(item: TasteItemInput): ItemStyleTags {
  const text = `${item.name} ${item.shortName ?? ''} ${item.color ?? ''} ${item.notes ?? ''}`.toLowerCase();

  let pattern: StylePattern = 'plain';
  if (/\b(tartan|plaid|check|gingham)\b/.test(text)) pattern = 'tartan';
  else if (/\b(stripe|striped|pinstripe|chevron)\b/.test(text)) pattern = 'stripe';
  else if (/\b(graphic|snoopy|dog|car|logo|pony|hawaii|tropical|surf)\b/.test(text)) pattern = 'graphic';
  else if (/\b(print|printed|floral|paisley|dot|polka|camo|pattern|motif|embroid)\b/.test(text)) pattern = 'print';

  let formality: 1 | 2 | 3 = 2;
  if (item.category === 'Shoes') {
    if (/\b(wingtip|oxford|derby|loafer|brogue|dress shoe|monk)\b/.test(text)) formality = 3;
    else if (/\b(sandal|slide|flip|croc|9060|chunky|runner|arishi)\b/.test(text)) formality = 1;
    else formality = 2;
  } else if (/\b(blazer|suit|dress shirt|velvet|silk|oxford|brogue|trouser|chino|button[- ]?down)\b/.test(text)) {
    formality = 3;
  } else if (/\b(tee|t-shirt|tank|cami|short|jogger|hoodie|sweat|graphic|drawstring|sandal|sneaker|hawaii|snoopy)\b/.test(text)) {
    formality = 1;
  }

  let shoeType: ShoeType | undefined;
  if (item.category === 'Shoes') {
    if (/\b(wingtip|oxford|derby|loafer|brogue|dress)\b/.test(text)) shoeType = 'dress';
    else if (/\b(sandal|slide|flip)\b/.test(text)) shoeType = 'sandal';
    else if (/\b(boot|chelsea|chukka)\b/.test(text)) shoeType = 'boot';
    else if (/\b(9060|chunky|platform|dad shoe|trail)\b/.test(text)) shoeType = 'sneaker_chunky';
    else shoeType = 'sneaker_slim';
  }

  let bottomType: BottomType | undefined;
  if (item.category === 'Shorts') bottomType = 'shorts';
  else if (item.category === 'Pants') {
    if (/\b(tartan|plaid)\b/.test(text)) bottomType = 'tartan';
    else if (/\b(cord|corduroy)\b/.test(text)) bottomType = 'cord';
    else if (/\b(jogger|sweat|fleece|track)\b/.test(text)) bottomType = 'jogger';
    else if (/\b(jeans?|denim)\b/.test(text)) {
      bottomType = /\b(light|pale|sky|wash|ice)\b/.test(text) ? 'jeans_light' : 'jeans_dark';
    } else bottomType = 'chino';
  }

  return {
    pattern,
    formality,
    colorFamily: inferColorFamily(item.color ?? '', item.name),
    ...(shoeType ? { shoeType } : {}),
    ...(bottomType ? { bottomType } : {}),
  };
}

export function resolveItemStyleTags(item: TasteItemInput): ItemStyleTags {
  const fb = inferStyleTagsFallback(item);
  const raw = item.styleTags;
  if (!raw || typeof raw !== 'object') return fb;
  return {
    pattern: raw.pattern ?? fb.pattern,
    formality: raw.formality ?? fb.formality,
    colorFamily: raw.colorFamily ?? fb.colorFamily,
    ...(raw.shoeType ?? fb.shoeType ? { shoeType: raw.shoeType ?? fb.shoeType } : {}),
    ...(raw.bottomType ?? fb.bottomType ? { bottomType: raw.bottomType ?? fb.bottomType } : {}),
  };
}

function isTop(item: TasteItemInput): boolean {
  return item.layer === 'Base' && (item.category === 'Shirts' || item.category === 'Sweaters');
}
function isBottom(item: TasteItemInput): boolean {
  return item.layer === 'Base' && (item.category === 'Pants' || item.category === 'Shorts');
}
function isShoe(item: TasteItemInput): boolean {
  return item.category === 'Shoes' || item.layer === 'Shoes';
}
function isWarm(item: TasteItemInput): boolean {
  return item.layer === 'Warm' || item.layer === 'Dress Jacket';
}

export interface ExtractedFeatures {
  itemFeatures: string[];
  pairFeatures: string[];
  attributeFeatures: string[];
  all: string[];
}

/** Deterministic feature extraction for a look (no LLM). */
export function extractLookFeatures(
  lookItems: { itemId: string; role: string }[],
  itemMap: Map<string, TasteItemInput>,
  context?: { scenarioSlug?: string | null; weather?: string | null },
): ExtractedFeatures {
  const items = lookItems
    .map((e) => itemMap.get(e.itemId))
    .filter((x): x is TasteItemInput => Boolean(x));

  const itemFeatures = [...new Set(items.map((i) => `item:${i.id}`))];
  const tops = items.filter(isTop);
  const bottoms = items.filter(isBottom);
  const shoes = items.filter(isShoe);
  const warms = items.filter(isWarm);

  const pairSet = new Set<string>();
  const addPair = (a: string, b: string) => {
    const [x, y] = a < b ? [a, b] : [b, a];
    pairSet.add(`pair:${x}+${y}`);
  };
  for (const t of tops) for (const b of bottoms) addPair(t.id, b.id);
  for (const b of bottoms) for (const s of shoes) addPair(b.id, s.id);
  for (const w of warms) for (const t of tops) addPair(w.id, t.id);

  const attrSet = new Set<string>();
  for (const t of tops) {
    const tt = resolveItemStyleTags(t);
    for (const b of bottoms) {
      const bt = resolveItemStyleTags(b);
      const topPat = tt.pattern === 'plain' ? 'plain' : 'print';
      const botPat = bt.pattern === 'tartan' ? 'tartan' : bt.pattern === 'plain' ? 'plain' : 'print';
      attrSet.add(`pattern:top=${topPat}&bottom=${botPat}`);
      if (tt.pattern !== 'plain' && bt.pattern !== 'plain') {
        attrSet.add('pattern:top=print&bottom=print');
      }
      if (tt.colorFamily && bt.colorFamily && tt.colorFamily === bt.colorFamily) {
        attrSet.add('color:top=bottom');
      }
      if (Math.abs(tt.formality - bt.formality) >= 2) {
        attrSet.add('formality_gap:top-bottom>=2');
      }
    }
  }
  for (const b of bottoms) {
    const bt = resolveItemStyleTags(b);
    if (bt.bottomType) {
      attrSet.add(`bottomType:${bt.bottomType}`);
    }
    for (const s of shoes) {
      const st = resolveItemStyleTags(s);
      if (st.shoeType && bt.bottomType) {
        attrSet.add(`shoes:${st.shoeType}&bottom=${bt.bottomType}`);
      }
      const baseFormality = Math.max(bt.formality, ...tops.map((t) => resolveItemStyleTags(t).formality));
      if (st.formality - baseFormality >= 2) {
        attrSet.add('formality_gap:shoes-base>=2');
      }
    }
  }
  for (const s of shoes) {
    const st = resolveItemStyleTags(s);
    for (const t of tops) {
      const tt = resolveItemStyleTags(t);
      if (st.formality - tt.formality >= 2) {
        attrSet.add('formality_gap:shoes-base>=2');
      }
    }
  }

  const sc = context?.scenarioSlug?.trim().toLowerCase();
  const wx = context?.weather?.trim();
  const suffix = sc ? `@${sc}${wx && wx !== 'All' && wx !== 'Both' ? `:${wx}` : ''}` : '';
  const baseAttrs = [...attrSet];
  if (suffix) {
    for (const f of baseAttrs) {
      attrSet.add(`${f}${suffix}`);
    }
  }

  const pairFeatures = [...pairSet];
  const attributeFeatures = [...attrSet];
  return {
    itemFeatures,
    pairFeatures,
    attributeFeatures,
    all: [...itemFeatures, ...pairFeatures, ...attributeFeatures],
  };
}

/** Human-readable template statement for a feature key (no LLM invention). */
export function formatFeatureStatement(
  featureKey: string,
  evidence: { keptCount: number; hiddenCount: number; finickyHiddenCount?: number },
  itemLabelById?: Map<string, string>,
): string {
  const [base, ctx] = featureKey.split('@');
  const ctxLabel = ctx ? ` for ${ctx.replace(':', ' ')}` : '';
  const counts = `(kept ${evidence.keptCount}, hid ${evidence.hiddenCount}${evidence.finickyHiddenCount ? `, +${evidence.finickyHiddenCount} no-reason` : ''})`;

  if (base === 'pattern:top=print&bottom=print') return `Patterned top with patterned bottom${ctxLabel} ${counts}`;
  if (base === 'pattern:top=print&bottom=tartan') return `Patterned top with tartan bottom${ctxLabel} ${counts}`;
  if (base === 'pattern:top=plain&bottom=tartan') return `Plain top with tartan bottom${ctxLabel} ${counts}`;
  if (base === 'pattern:top=plain&bottom=plain') return `Plain top with plain bottom${ctxLabel} ${counts}`;
  if (base === 'formality_gap:shoes-base>=2') return `Dress shoes with casual base pieces${ctxLabel} ${counts}`;
  if (base === 'formality_gap:top-bottom>=2') return `Big formality gap between top and bottom${ctxLabel} ${counts}`;
  if (base === 'color:top=bottom') return `Matching top and bottom color${ctxLabel} ${counts}`;
  if (base.startsWith('shoes:') && base.includes('&bottom=')) {
    const m = /^shoes:([^&]+)&bottom=(.+)$/.exec(base);
    if (m) return `${m[1].replace('_', ' ')} shoes with ${m[2].replace('_', ' ')}${ctxLabel} ${counts}`;
  }
  if (base.startsWith('bottomType:')) {
    return `${base.replace('bottomType:', '').replace('_', ' ')}${ctxLabel} ${counts}`;
  }
  if (base.startsWith('item:')) {
    const id = base.slice(5);
    return `${itemLabelById?.get(id) ?? id}${ctxLabel} ${counts}`;
  }
  if (base.startsWith('pair:')) {
    const [a, b] = base.slice(5).split('+');
    return `${itemLabelById?.get(a) ?? a} with ${itemLabelById?.get(b) ?? b}${ctxLabel} ${counts}`;
  }
  return `${base}${ctxLabel} ${counts}`;
}

function betaInterval80(alpha: number, beta: number): { mean: number; lo: number; hi: number } {
  const sum = alpha + beta;
  const mean = alpha / sum;
  const variance = (alpha * beta) / (sum * sum * (sum + 1));
  const sd = Math.sqrt(Math.max(0, variance));
  return {
    mean,
    lo: Math.max(0, mean - Z_80 * sd),
    hi: Math.min(1, mean + Z_80 * sd),
  };
}

function decayWeight(ageDays: number, halfLifeDays: number): number {
  if (ageDays <= 0) return 1;
  return Math.pow(0.5, ageDays / halfLifeDays);
}

function utcDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface RebuildTasteOptions {
  now?: Date;
  itemMap: Map<string, TasteItemInput>;
  existingOverrides?: Map<string, { override: TasteOverride; overrideAt: string | null }>;
  existingStatuses?: Map<string, TasteStatus>;
  baselineKeepRate?: number;
}

/**
 * Rebuilds learned_taste lines purely from grade events (no LLM).
 * Handles:
 *  - 21-day half-life decay (3x for confirmed overrides) over a 120-day window
 *  - cleared events removing earlier signals on the same output
 *  - finicky hides: 0.15 weight backing existing reasoned negative lines,
 *    or standalone low-confidence line only at >=8 hides across >=3 days in 60d with 0 keeps
 *  - 90-day expiry on 'rejected' overrides
 */
export function rebuildLearnedTaste(
  events: TasteGradeEvent[],
  opts: RebuildTasteOptions,
): LearnedTasteLine[] {
  const now = opts.now ?? new Date();
  const nowMs = now.getTime();
  const windowCutoffMs = nowMs - TASTE_WINDOW_DAYS * MS_PER_DAY;
  const finickyCutoffMs = nowMs - FINICKY_WINDOW_DAYS * MS_PER_DAY;

  // Sort chronologically and apply `cleared` events to cancel prior save/reject on the same output.
  const sorted = [...events].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const activeByOutput = new Map<string, TasteGradeEvent[]>();
  for (const ev of sorted) {
    const t = new Date(ev.createdAt).getTime();
    if (!Number.isFinite(t) || t < windowCutoffMs) continue;
    if (ev.event === 'cleared') {
      activeByOutput.delete(ev.outputId);
      continue;
    }
    const list = activeByOutput.get(ev.outputId) ?? [];
    list.push(ev);
    activeByOutput.set(ev.outputId, list);
  }

  // Compute baseline keep rate from reasoned kept vs hidden events (default 0.5 when sparse).
  let baseKeep = 0;
  let baseHide = 0;
  for (const list of activeByOutput.values()) {
    for (const ev of list) {
      if (ev.event === 'saved' || ev.event === 'liked') baseKeep += 1;
      else if (ev.event === 'rejected' && (ev.learnable ?? classifyHideLearnable(ev)) === 'full') baseHide += 1;
    }
  }
  const baseline =
    opts.baselineKeepRate ?? (baseKeep + baseHide >= 4 ? (baseKeep + 2) / (baseKeep + baseHide + 4) : 0.5);

  interface Bucket {
    reasonedPosW: number;
    reasonedNegW: number;
    finickyNegW: number;
    keptCount: number;
    hiddenCount: number;
    finickyHiddenCount: number;
    finicky60dCount: number;
    finicky60dDays: Set<string>;
    kept60dCount: number;
    editedCount: number;
    outputIds: string[];
    lastSeenAt: string | null;
    topChips: Record<string, number>;
    isAttributeFeature: boolean;
  }

  const buckets = new Map<string, Bucket>();
  const getBucket = (key: string, isAttr: boolean): Bucket => {
    let b = buckets.get(key);
    if (!b) {
      b = {
        reasonedPosW: 0,
        reasonedNegW: 0,
        finickyNegW: 0,
        keptCount: 0,
        hiddenCount: 0,
        finickyHiddenCount: 0,
        finicky60dCount: 0,
        finicky60dDays: new Set(),
        kept60dCount: 0,
        editedCount: 0,
        outputIds: [],
        lastSeenAt: null,
        topChips: {},
        isAttributeFeature: isAttr,
      };
      buckets.set(key, b);
    }
    return b;
  };

  for (const list of activeByOutput.values()) {
    for (const ev of list) {
      const d = new Date(ev.createdAt);
      const ageDays = Math.max(0, (nowMs - d.getTime()) / MS_PER_DAY);
      const extracted = extractLookFeatures(ev.items, opts.itemMap, {
        scenarioSlug: ev.scenarioSlug,
        weather: ev.weather,
      });
      const attrSet = new Set(extracted.attributeFeatures);
      const features = [...new Set([...extracted.all, ...(ev.extraFeatures ?? [])])];

      const recordTouch = (b: Bucket, attachChips: boolean) => {
        if (!b.outputIds.includes(ev.outputId)) b.outputIds.push(ev.outputId);
        const iso = d.toISOString();
        if (!b.lastSeenAt || iso > b.lastSeenAt) b.lastSeenAt = iso;
        if (attachChips && b.isAttributeFeature) {
          for (const chip of ev.reasons ?? []) {
            const c = chip.trim();
            if (!c || c.toLowerCase() === 'other') continue;
            b.topChips[c] = (b.topChips[c] ?? 0) + 1;
          }
        }
      };

      if (ev.event === 'saved' || ev.event === 'liked') {
        for (const f of features) {
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const w = decayWeight(ageDays, halfLife) * (ev.weightOverride ?? 1);
          const b = getBucket(f, attrSet.has(f));
          b.reasonedPosW += w;
          b.keptCount += 1;
          if (d.getTime() >= finickyCutoffMs) b.kept60dCount += 1;
          recordTouch(b, false);
        }
      } else if (ev.event === 'rejected') {
        const learnable = ev.learnable ?? classifyHideLearnable(ev);
        for (const f of features) {
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const w = decayWeight(ageDays, halfLife) * (ev.weightOverride ?? 1);
          const b = getBucket(f, attrSet.has(f));
          if (learnable === 'finicky') {
            b.finickyNegW += w * FINICKY_WEIGHT;
            b.finickyHiddenCount += 1;
            if (d.getTime() >= finickyCutoffMs) {
              b.finicky60dCount += 1;
              b.finicky60dDays.add(utcDayKey(d));
            }
            recordTouch(b, false);
          } else {
            b.reasonedNegW += w;
            b.hiddenCount += 1;
            recordTouch(b, true);
          }
        }
      } else if (ev.event === 'note') {
        // Note-extracted features carry weight 2 (negative by default unless overridden).
        const nw = (ev.weightOverride ?? 2);
        for (const f of ev.extraFeatures ?? []) {
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const w = decayWeight(ageDays, halfLife) * Math.abs(nw);
          const b = getBucket(f, true);
          if (nw >= 0) b.reasonedPosW += w;
          else b.reasonedNegW += w;
          recordTouch(b, true);
        }
      } else if (ev.event === 'edited') {
        // Look as a whole gets +0.5; removed items -1; added items +1.
        for (const f of features) {
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const b = getBucket(f, attrSet.has(f));
          b.reasonedPosW += 0.5 * decayWeight(ageDays, halfLife);
          b.editedCount += 1;
          recordTouch(b, false);
        }
        for (const id of ev.removedItemIds ?? []) {
          const f = `item:${id}`;
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const b = getBucket(f, false);
          b.reasonedNegW += decayWeight(ageDays, halfLife);
          b.editedCount += 1;
          recordTouch(b, false);
        }
        for (const id of ev.addedItemIds ?? []) {
          const f = `item:${id}`;
          const ov = opts.existingOverrides?.get(f);
          const halfLife = ov?.override === 'confirmed' ? TASTE_HALF_LIFE_DAYS * CONFIRMED_HALF_LIFE_MULTIPLIER : TASTE_HALF_LIFE_DAYS;
          const b = getBucket(f, false);
          b.reasonedPosW += decayWeight(ageDays, halfLife);
          b.editedCount += 1;
          recordTouch(b, false);
        }
      }
    }
  }

  const itemLabelById = new Map<string, string>();
  for (const [id, it] of opts.itemMap.entries()) {
    itemLabelById.set(id, it.shortName || it.name);
  }

  const lines: LearnedTasteLine[] = [];
  for (const [featureKey, b] of buckets.entries()) {
    const ovRaw = opts.existingOverrides?.get(featureKey);
    let override: TasteOverride = ovRaw?.override ?? 'none';
    let overrideAt: string | null = ovRaw?.overrideAt ?? null;
    // Overrides expire after 90 days so taste can return if grades keep backing it.
    if (override !== 'none' && overrideAt) {
      const ovAgeDays = (nowMs - new Date(overrideAt).getTime()) / MS_PER_DAY;
      if (ovAgeDays >= OVERRIDE_EXPIRY_DAYS) {
        override = 'none';
        overrideAt = null;
      }
    }

    const reasonedEff = b.reasonedPosW + b.reasonedNegW;
    const reasonedAlpha = 1 + b.reasonedPosW;
    const reasonedBeta = 1 + b.reasonedNegW;
    const reasonedInterval = betaInterval80(reasonedAlpha, reasonedBeta);

    const hasReasonedPos = reasonedEff >= 3 && reasonedInterval.lo > baseline;
    const hasReasonedNeg = reasonedEff >= 3 && reasonedInterval.hi < baseline;

    const qualifiesStandaloneFinicky =
      b.finicky60dCount >= FINICKY_MIN_COUNT &&
      b.finicky60dDays.size >= FINICKY_MIN_DAYS &&
      b.kept60dCount === 0;

    let alpha = reasonedAlpha;
    let beta = reasonedBeta;
    let nEff = reasonedEff;
    let direction: TasteDirection | null = null;
    let lowConfidence = false;

    if (hasReasonedNeg) {
      // Finicky hides back an existing reasoned negative line at 0.15 weight each.
      beta += b.finickyNegW;
      nEff += b.finickyNegW;
      direction = '-';
    } else if (hasReasonedPos) {
      direction = '+';
    } else if (qualifiesStandaloneFinicky) {
      // Finicky-only line cleared the high bar.
      beta += b.finickyNegW;
      nEff = b.finickyNegW;
      direction = '-';
      lowConfidence = true;
    }

    const prevStatus = opts.existingStatuses?.get(featureKey);
    let status: TasteStatus = 'expired';
    if (direction) {
      status = 'active';
    } else if (prevStatus === 'active' || prevStatus === 'fading') {
      status = reasonedEff >= 1.5 ? 'fading' : 'expired';
      direction = reasonedInterval.mean >= baseline ? '+' : '-';
    } else {
      continue;
    }

    const finalInterval = betaInterval80(alpha, beta);
    const confidence = lowConfidence
      ? Math.min(0.49, Math.max(0.15, baseline - finalInterval.mean))
      : Math.min(0.99, Math.max(0, direction === '+' ? finalInterval.mean - baseline + 0.5 : baseline - finalInterval.mean + 0.5));

    const evidence: LearnedTasteEvidence = {
      keptCount: b.keptCount,
      hiddenCount: b.hiddenCount,
      finickyHiddenCount: b.finickyHiddenCount,
      editedCount: b.editedCount,
      distinctFinickyDays60d: b.finicky60dDays.size,
      last5OutputIds: b.outputIds.slice(-5),
      lastSeenAt: b.lastSeenAt,
      topChips: b.topChips,
    };

    lines.push({
      featureKey,
      statement: formatFeatureStatement(featureKey, evidence, itemLabelById),
      direction,
      alpha: Math.round(alpha * 1000) / 1000,
      beta: Math.round(beta * 1000) / 1000,
      nEff: Math.round(nEff * 1000) / 1000,
      confidence: Math.round(confidence * 1000) / 1000,
      lowConfidence,
      status,
      evidence,
      override,
      overrideAt,
    });
  }

  // Reasoned active lines first (strongest first), then low-confidence finicky-only lines, then fading.
  lines.sort((a, b) => {
    const rank = (l: LearnedTasteLine) =>
      l.status === 'active' ? (l.lowConfidence ? 1 : 0) : l.status === 'fading' ? 2 : 3;
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return b.nEff * b.confidence - a.nEff * a.confidence;
  });

  return lines;
}

/** Filters active non-rejected taste lines for prompt inclusion (max 8, reasoned first). */
export function selectTasteLinesForPrompt(lines: LearnedTasteLine[], limit = 8): LearnedTasteLine[] {
  return lines
    .filter((l) => l.status === 'active' && l.override !== 'rejected')
    .sort((a, b) => {
      if (a.lowConfidence !== b.lowConfidence) return a.lowConfidence ? 1 : -1;
      return b.nEff * b.confidence - a.nEff * a.confidence;
    })
    .slice(0, limit);
}

/** Log-odds taste score for a candidate look (low-confidence finicky lines get 0.25x weight). */
export function scoreCandidateByTaste(
  lookItems: { itemId: string; role: string }[],
  itemMap: Map<string, TasteItemInput>,
  lines: LearnedTasteLine[],
  context?: { scenarioSlug?: string | null; weather?: string | null },
): { score: number; unknownFeatureCount: number; negativeOrExpiredCount: number } {
  const byKey = new Map(lines.map((l) => [l.featureKey, l]));
  const extracted = extractLookFeatures(lookItems, itemMap, context);
  let score = 0;
  let unknownFeatureCount = 0;
  let negativeOrExpiredCount = 0;

  for (const key of extracted.all) {
    const line = byKey.get(key);
    if (!line) {
      unknownFeatureCount += 1;
      continue;
    }
    if (line.override === 'rejected') continue;
    if (line.status === 'expired' || line.direction === '-') {
      negativeOrExpiredCount += 1;
    }
    if (line.status === 'expired') continue;
    const rawLogOdds = Math.log(Math.max(0.01, line.alpha) / Math.max(0.01, line.beta));
    const weight = line.lowConfidence ? FINICKY_RERANK_MULTIPLIER : 1;
    score += rawLogOdds * weight;
  }

  return { score, unknownFeatureCount, negativeOrExpiredCount };
}

/**
 * Reranks candidate outfits by taste score, preserving at least 1 explore look
 * when requestedCount >= 3 (never drops the explore look).
 */
export function rerankAndSelectOutfits<T extends { items: { itemId: string; role: string }[]; scenarioId?: string }>(
  candidates: T[],
  requestedCount: number,
  itemMap: Map<string, TasteItemInput>,
  lines: LearnedTasteLine[],
  context?: { scenarioSlug?: string | null; weather?: string | null },
): { selected: { candidate: T; score: number; explore: boolean }[]; droppedCount: number } {
  if (candidates.length === 0) return { selected: [], droppedCount: 0 };

  const scored = candidates.map((candidate, idx) => ({
    candidate,
    idx,
    ...scoreCandidateByTaste(candidate.items, itemMap, lines, context),
  }));

  const exploreTarget =
    requestedCount >= 3
      ? Math.min(scored.length, Math.max(1, Math.round(requestedCount / 5)))
      : 0;
  const exploreIndices = new Set<number>();
  if (exploreTarget > 0) {
    const sortedForExplore = [...scored].sort(
      (a, b) =>
        b.unknownFeatureCount + b.negativeOrExpiredCount -
        (a.unknownFeatureCount + a.negativeOrExpiredCount),
    );
    for (const s of sortedForExplore.slice(0, exploreTarget)) {
      exploreIndices.add(s.idx);
    }
  }

  const exploreEntries = scored
    .filter((s) => exploreIndices.has(s.idx))
    .map((s) => ({ candidate: s.candidate, score: s.score, explore: true }));
  const others = scored
    .filter((s) => !exploreIndices.has(s.idx))
    .sort((a, b) => b.score - a.score);

  const slotsForOthers = Math.max(0, requestedCount - exploreEntries.length);
  const pickedOthers = others.slice(0, slotsForOthers).map((s) => ({
    candidate: s.candidate,
    score: s.score,
    explore: false,
  }));

  const selected = [...pickedOthers, ...exploreEntries];

  return {
    selected,
    droppedCount: Math.max(0, candidates.length - selected.length),
  };
}

/** Computes removedItemIds and addedItemIds between old and new outfit_items edges. */
export function diffOutfitEdges(
  beforeEdges: { itemId: string }[],
  afterEdges: { itemId: string }[],
): { removedItemIds: string[]; addedItemIds: string[] } {
  const beforeSet = new Set(beforeEdges.map((e) => e.itemId));
  const afterSet = new Set(afterEdges.map((e) => e.itemId));
  return {
    removedItemIds: [...beforeSet].filter((id) => !afterSet.has(id)),
    addedItemIds: [...afterSet].filter((id) => !beforeSet.has(id)),
  };
}

/** Fixed feature vocabulary for note-to-taste extraction (matches extractLookFeatures). */
export const NOTE_FEATURE_VOCABULARY = [
  'pattern:top=print&bottom=print',
  'pattern:top=print&bottom=tartan',
  'pattern:top=plain&bottom=tartan',
  'formality_gap:shoes-base>=2',
  'formality_gap:top-bottom>=2',
  'color:top=bottom',
  'shoes:dress&bottom=jeans_light',
  'shoes:dress&bottom=jeans_dark',
  'shoes:sneaker_chunky&bottom=shorts',
  'bottomType:jeans_light',
  'bottomType:jeans_dark',
  'bottomType:jogger',
  'bottomType:cord',
  'bottomType:tartan',
  'bottomType:shorts',
] as const;

export const NOTE_FEATURE_SET = new Set<string>(NOTE_FEATURE_VOCABULARY);

/** Deterministic hash for caching extracted note features without external deps. */
export function hashNoteText(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  let h1 = 0xdeadbeef ^ normalized.length;
  let h2 = 0x41c6ce57 ^ normalized.length;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface NoteFeatureCandidate {
  featureKey: string;
  direction: TasteDirection;
  reason: string;
}

/** Deterministic fallback mapper from free-text look note / reject reason to fixed vocabulary features. */
export function extractNoteFeaturesFallback(note: string): NoteFeatureCandidate[] {
  const t = note.trim().toLowerCase();
  if (!t) return [];
  const out: NoteFeatureCandidate[] = [];
  const push = (featureKey: string, direction: TasteDirection, reason: string) => {
    if (!NOTE_FEATURE_SET.has(featureKey)) return;
    if (!out.some((x) => x.featureKey === featureKey)) out.push({ featureKey, direction, reason });
  };

  if (/\b(drawstring|jogger|sweat|casual pant).{0,40}\b(formal|dress|button[- ]?down|oxford|collared|nice shirt)\b/.test(t) ||
      /\b(formal|dress|button[- ]?down|oxford|collared|nice shirt).{0,40}\b(drawstring|jogger|sweat|casual pant)\b/.test(t)) {
    push('formality_gap:top-bottom>=2', '-', 'note: formality mismatch between top and bottom');
  }
  if (/\b(wingtip|dress shoe|oxford|derby|loafer).{0,40}\b(jean|tee|graphic|casual|short)\b/.test(t) ||
      /\b(jean|tee|graphic|casual|short).{0,40}\b(wingtip|dress shoe|oxford|derby|loafer)\b/.test(t)) {
    push('formality_gap:shoes-base>=2', '-', 'note: dress shoes clash with casual pieces');
  }
  if (/\b(pattern|print|busy|clash|tartan|plaid).{0,35}\b(pattern|print|tartan|plaid|top|bottom|shirt|pant)\b/.test(t)) {
    push('pattern:top=print&bottom=print', '-', 'note: pattern clash');
  }
  if (/\b(chunky|9060|bulky|runner).{0,35}\b(short|hawaii|tropical)\b/.test(t)) {
    push('shoes:sneaker_chunky&bottom=shorts', '-', 'note: chunky sneakers with shorts');
  }
  if (/\b(light blue|pale|light wash)\s+jeans?\b/.test(t)) {
    const pos = /\b(love|like|great|good|prefer|keep)\b/.test(t) && !/\b(not|no|don't|avoid|hate)\b/.test(t);
    push('bottomType:jeans_light', pos ? '+' : '-', 'note: light blue jeans');
  }
  if (/\b(same color|matchy|too much \w+|monochrome)\b/.test(t)) {
    push('color:top=bottom', '-', 'note: matching color clash');
  }
  return out.slice(0, 3);
}

/** Detects strong learned-taste lines opposing a stated styling policy. */
export function detectPolicyContradictions(
  lines: LearnedTasteLine[],
  policies: { id: string; statement: string; kind: string; scope?: string }[],
): { featureKey: string; policyId: string; policyStatement: string; tasteStatement: string }[] {
  const strong = lines.filter(
    (l) => l.status === 'active' && l.override === 'none' && !l.lowConfidence && l.confidence >= 0.9 && l.nEff >= 5,
  );
  const out: { featureKey: string; policyId: string; policyStatement: string; tasteStatement: string }[] = [];
  for (const l of strong) {
    const tokens = l.featureKey
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((t) => t.length >= 4 && !['item', 'pair', 'pattern', 'bottomtype', 'shoes', 'color'].includes(t));
    if (!tokens.length) continue;
    for (const p of policies) {
      if (p.scope && p.scope !== 'styling') continue;
      const ps = p.statement.toLowerCase();
      const matched = tokens.some((t) => ps.includes(t));
      if (!matched) continue;
      const policyNegative = /\b(no|never|avoid|don't|do not|skip|hate)\b/.test(ps);
      const tastePositive = l.direction === '+';
      if (policyNegative === tastePositive) {
        out.push({
          featureKey: l.featureKey,
          policyId: p.id,
          policyStatement: p.statement,
          tasteStatement: l.statement,
        });
      }
    }
  }
  return out;
}

/** Exact ROC-AUC (Mann-Whitney U) for binary kept (1) vs hidden (0) scores. */
export function computeTasteAuc(scores: number[], labels: (0 | 1)[]): number {
  const pairs = scores.map((s, i) => ({ s, y: labels[i] })).filter((p) => p.y === 0 || p.y === 1);
  const pos = pairs.filter((p) => p.y === 1);
  const neg = pairs.filter((p) => p.y === 0);
  if (!pos.length || !neg.length) return 0.5;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) {
      if (p.s > n.s) wins += 1;
      else if (p.s === n.s) wins += 0.5;
    }
  }
  return Math.round((wins / (pos.length * neg.length)) * 10000) / 10000;
}

/** Kill switch: TASTE_PROFILE=0 falls back to today's prompt. */
export function isTasteProfileEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TASTE_PROFILE !== '0';
}

/** Deterministic 50/50 assignment per Generate run for live A/B comparison. */
export function resolveTasteRunArm(runId: string, env: NodeJS.ProcessEnv = process.env): 'on' | 'off' {
  if (!isTasteProfileEnabled(env)) return 'off';
  if (env.TASTE_PROFILE === '1') return 'on';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < runId.length; i++) {
    h ^= runId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h & 1) === 0 ? 'on' : 'off';
}
