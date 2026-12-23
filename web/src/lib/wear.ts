// How each item is worn in a try-on (Dec 22): pose plus per-item choices such as sleeves
// rolled or a cardigan buttoned. Options come from each item's wear traits: the AI style
// tagger reads sleeves, closure and hem when an item is added; older items fall back to a
// reading of the name, category and layer. Only these enumerated values ever reach a prompt.

export type Sleeves = 'long' | 'short' | 'none';
export type Closure = 'buttons' | 'zip' | 'none';
export type Hem = 'cuffable' | 'none';
export interface WearTraits { sleeves: Sleeves; closure: Closure; hem: Hem }

export interface WearItem {
  id: string;
  name: string;
  shortName?: string | null;
  category: string;
  layer: string;
  wearTraits?: Partial<WearTraits> | null;
}

/** One choice the person can make for an item, e.g. Sleeves: Down | Rolled. */
export interface WearGroup { key: 'Front' | 'Sleeves' | 'Hem' | 'Tuck'; label: string; options: string[] }

/** Chosen values. Missing keys mean the stylist decides. */
export interface WearChoice {
  pose?: { Arms?: string };
  items?: Record<string, Partial<Record<WearGroup['key'], string>>>;
}

export const POSE_GROUP = { key: 'Arms' as const, label: 'Arms', options: ['Relaxed', 'In pockets', 'Folded'] };

const isLayer = (layer: string) => layer === 'Warm' || layer === 'Dress Jacket';

export function inferWearTraits(item: Pick<WearItem, 'name' | 'shortName' | 'category' | 'layer'>): WearTraits {
  const t = `${item.name} ${item.shortName ?? ''}`.toLowerCase();
  const closure: Closure = /\b(zip|zipped|half[- ]zip|quarter[- ]zip|track jacket|golf jacket|windbreaker|fleece)\b/.test(t)
    ? 'zip'
    : /\b(cardigan|vest|waistcoat|blazer|overshirt|shirt jacket|button|jacket|coat|oxford|shirt|polo|henley|flannel)\b/.test(t) && !/\b(tee|t-shirt|tank|sweatshirt|hoodie)\b/.test(t)
      ? 'buttons'
      : 'none';
  let sleeves: Sleeves = 'none';
  if (item.category === 'Shirts' || item.category === 'Sweaters' || item.category === 'Outerwear') {
    if (/\b(short[- ]sleeve|tee|t-shirt|tank|vest|polo|camp)\b/.test(t)) sleeves = /\b(vest|tank)\b/.test(t) ? 'none' : 'short';
    else sleeves = 'long';
  }
  const hem: Hem = item.category === 'Pants' && !/\b(jogger|sweatpant|legging)/.test(t) ? 'cuffable' : 'none';
  return { sleeves, closure, hem };
}

export function wearTraitsOf(item: WearItem): WearTraits {
  const base = inferWearTraits(item);
  const ai = item.wearTraits ?? {};
  return {
    sleeves: ai.sleeves === 'long' || ai.sleeves === 'short' || ai.sleeves === 'none' ? ai.sleeves : base.sleeves,
    closure: ai.closure === 'buttons' || ai.closure === 'zip' || ai.closure === 'none' ? ai.closure : base.closure,
    hem: ai.hem === 'cuffable' || ai.hem === 'none' ? ai.hem : base.hem,
  };
}

export function wearGroups(item: WearItem): WearGroup[] {
  const tr = wearTraitsOf(item);
  const groups: WearGroup[] = [];
  if (isLayer(item.layer)) {
    if (tr.closure !== 'none') groups.push({ key: 'Front', label: 'Front', options: ['Open', tr.closure === 'zip' ? 'Zipped' : 'Buttoned'] });
    if (tr.sleeves === 'long') groups.push({ key: 'Sleeves', label: 'Sleeves', options: ['Down', 'Pushed up'] });
    return groups;
  }
  if (item.category === 'Shirts' || item.category === 'Sweaters') {
    if (tr.sleeves === 'long') groups.push({ key: 'Sleeves', label: 'Sleeves', options: ['Down', 'Rolled'] });
    groups.push({ key: 'Tuck', label: 'Hem', options: ['Tucked in', 'Untucked'] });
    return groups;
  }
  if (tr.hem === 'cuffable') groups.push({ key: 'Hem', label: 'Hem', options: ['Full length', 'Cuffed'] });
  return groups;
}

/** Keep only known items, groups and option values, so free text never reaches the prompt. */
export function sanitizeWear(choice: unknown, items: WearItem[]): WearChoice {
  const out: WearChoice = {};
  if (!choice || typeof choice !== 'object') return out;
  const c = choice as WearChoice;
  const arms = c.pose?.Arms;
  if (typeof arms === 'string' && POSE_GROUP.options.includes(arms)) out.pose = { Arms: arms };
  for (const item of items) {
    const picked = c.items?.[item.id];
    if (!picked || typeof picked !== 'object') continue;
    const kept: Partial<Record<WearGroup['key'], string>> = {};
    for (const g of wearGroups(item)) {
      const v = picked[g.key];
      if (typeof v === 'string' && g.options.includes(v)) kept[g.key] = v;
    }
    if (Object.keys(kept).length) (out.items ??= {})[item.id] = kept;
  }
  return out;
}

export function hasWearChoice(choice: WearChoice | null | undefined): boolean {
  return !!choice && (!!choice.pose?.Arms || Object.values(choice.items ?? {}).some((v) => Object.keys(v).length > 0));
}

const itemName = (i: WearItem) => (i.shortName || i.name).trim();

/** Physical description of each option, for the whole garment. Keys are the enumerated options above. */
const FRONT: Record<string, string> = {
  Open: 'worn open, every button or the zip undone, the two front panels hanging apart so the top underneath shows down the whole front',
  Buttoned: 'worn buttoned, every front button fastened from the hem up',
  Zipped: 'worn zipped, the zip closed from the hem up to the chest',
};
const SLEEVES: Record<string, string> = {
  Down: 'both sleeves down at full length with the cuffs at the wrists, not rolled or pushed up',
  Rolled: 'both sleeves rolled up neatly to just below the elbow, the same on both arms',
  'Pushed up': 'both sleeves pushed up to mid-forearm, the same on both arms',
};
const TUCK: Record<string, string> = {
  'Tucked in': 'the whole hem tucked into the waistband all the way around, front, sides and back, so the full waistband shows',
  Untucked: 'the whole hem left out, hanging loose and straight over the waistband all the way around, front, sides and back; no part of it tucked in, not even at the front, so the waistband and fly are covered',
};
const HEM: Record<string, string> = {
  'Full length': 'both legs at full length, falling straight over the top of the shoes or boots and covering any boot shaft, not cuffed, rolled, cropped or tucked into the boots',
  Cuffed: 'both legs turned up once at the ankle, the same on both legs',
};

/** Plain lines for the try-on prompt. Layer choices apply only to the photo with the layer. */
export function wearLines(items: WearItem[], choice: WearChoice | null | undefined, withLayer: boolean): string[] {
  const c = sanitizeWear(choice, items);
  const lines: string[] = [];
  const arms = c.pose?.Arms;
  if (arms) lines.push(`Pose: ${arms === 'Relaxed' ? 'arms relaxed at the sides' : arms === 'In pockets' ? 'both hands in the front pockets' : 'arms folded across the chest'}, still facing the camera.`);
  for (const item of items) {
    if (isLayer(item.layer) && !withLayer) continue;
    const picked = c.items?.[item.id];
    if (!picked) continue;
    // Each choice names the whole garment's physical state (tryon-v2.3), not just a label,
    // because image models fall back to catalog habits such as a front-only tuck.
    const parts: string[] = [];
    if (picked.Front) parts.push(FRONT[picked.Front] ?? `worn ${picked.Front.toLowerCase()}`);
    if (picked.Sleeves) parts.push(SLEEVES[picked.Sleeves] ?? picked.Sleeves.toLowerCase());
    if (picked.Tuck) parts.push(TUCK[picked.Tuck] ?? picked.Tuck.toLowerCase());
    if (picked.Hem) parts.push(HEM[picked.Hem] ?? picked.Hem.toLowerCase());
    if (parts.length) lines.push(`${itemName(item)}: ${parts.join('; ')}.`);
  }
  return lines;
}

/** The warm layer's chosen front, for the layer instruction ("worn open" instead of "open or buttoned"). */
export function layerFront(items: WearItem[], choice: WearChoice | null | undefined): string | null {
  const c = sanitizeWear(choice, items);
  for (const item of items) if (isLayer(item.layer) && c.items?.[item.id]?.Front) return c.items[item.id]!.Front!.toLowerCase();
  return null;
}

/**
 * Dec 23 (eval capture): what a set of picks tests, as "category|group=value" plus "pose=value",
 * so the capture can tell a new scenario from one it already has.
 */
export function wearFacets(items: WearItem[], choice: WearChoice | null | undefined, withLayer: boolean): string[] {
  const c = sanitizeWear(choice, items);
  const out = new Set<string>();
  if (c.pose?.Arms) out.add(`pose=${c.pose.Arms}`);
  for (const item of items) {
    if (isLayer(item.layer) && !withLayer) continue;
    const picked = c.items?.[item.id];
    if (!picked) continue;
    for (const [k, v] of Object.entries(picked)) if (v) out.add(`${item.category}|${k}=${v}`);
  }
  return [...out].sort();
}

/** Dec 25 (Add outfits): words like "shirt untucked, cardigan open" set how a kind is worn.
 *  Shirts covers shirts and sweaters worn as the top, Layers covers warm layers and dress jackets,
 *  Pants covers bottoms. Only values that item offers survive sanitizeWear. */
export type WearKind = 'Shirts' | 'Layers' | 'Pants';
export type WearKinds = Partial<Record<WearKind, Partial<Record<WearGroup['key'], string>>>>;
export function wearKindOf(item: Pick<WearItem, 'category' | 'layer'>): WearKind | null {
  if (isLayer(item.layer)) return 'Layers';
  if (item.category === 'Shirts' || item.category === 'Sweaters') return 'Shirts';
  if (item.category === 'Pants' || item.category === 'Shorts') return 'Pants';
  return null;
}
export function wearFromKinds(items: WearItem[], kinds: WearKinds | null | undefined): WearChoice {
  if (!kinds) return {};
  const raw: WearChoice = { items: {} };
  for (const it of items) {
    const k = wearKindOf(it);
    const pick = k ? kinds[k] : undefined;
    if (pick && Object.keys(pick).length) raw.items![it.id] = { ...pick };
  }
  return sanitizeWear(raw, items);
}

/** Dec 24 (his yes, built Dec 25): each item remembers how he last wore it. The newest try-on that held the item wins;
 *  if that try-on left the item blank, it is blank again. No table: the try-on runs already keep their choices. */
export function rememberedWear(
  itemIds: string[],
  runs: { outfitId: string | null; createdAt: string; wear?: WearChoice | null }[],
  outfitItems: Map<string, string[]>,
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const newest = [...runs].filter((r) => r.outfitId && r.wear).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const id of itemIds) {
    const run = newest.find((r) => outfitItems.get(r.outfitId!)?.includes(id));
    const row = run?.wear?.items?.[id];
    if (row && Object.keys(row).length) out[id] = { ...(row as Record<string, string>) };
  }
  return out;
}
/** Start from the outfit's own last choices; an item it never set takes the item's remembered choice. */
export function prefillWear(saved: WearChoice | null | undefined, remembered: Record<string, Record<string, string>>, itemIds: string[]): WearChoice {
  const w: WearChoice = JSON.parse(JSON.stringify(saved ?? {}));
  for (const id of itemIds) {
    if (w.items?.[id] || !remembered[id]) continue;
    (w.items ??= {})[id] = { ...remembered[id] } as NonNullable<WearChoice['items']>[string];
  }
  return w;
}
