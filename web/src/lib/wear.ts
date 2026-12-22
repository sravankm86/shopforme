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

/** Plain lines for the try-on prompt. Layer choices apply only to the photo with the layer. */
export function wearLines(items: WearItem[], choice: WearChoice | null | undefined, withLayer: boolean): string[] {
  const c = sanitizeWear(choice, items);
  const lines: string[] = [];
  const arms = c.pose?.Arms;
  if (arms) lines.push(`Pose: arms ${arms === 'Relaxed' ? 'relaxed at the sides' : arms === 'In pockets' ? 'with hands in the pockets' : 'folded across the chest'}, still facing the camera.`);
  for (const item of items) {
    if (isLayer(item.layer) && !withLayer) continue;
    const picked = c.items?.[item.id];
    if (!picked) continue;
    const parts: string[] = [];
    if (picked.Front) parts.push(`worn ${picked.Front.toLowerCase()}`);
    if (picked.Sleeves) parts.push(picked.Sleeves === 'Down' ? 'sleeves down to the wrist' : picked.Sleeves === 'Rolled' ? 'sleeves rolled to the elbow' : 'sleeves pushed up to the forearm');
    if (picked.Tuck) parts.push(picked.Tuck === 'Tucked in' ? 'tucked in' : 'untucked');
    if (picked.Hem) parts.push(picked.Hem === 'Cuffed' ? 'hem cuffed once at the ankle' : 'hem down, full length');
    if (parts.length) lines.push(`${itemName(item)}: ${parts.join(', ')}.`);
  }
  return lines;
}

/** The warm layer's chosen front, for the layer instruction ("worn open" instead of "open or buttoned"). */
export function layerFront(items: WearItem[], choice: WearChoice | null | undefined): string | null {
  const c = sanitizeWear(choice, items);
  for (const item of items) if (isLayer(item.layer) && c.items?.[item.id]?.Front) return c.items[item.id]!.Front!.toLowerCase();
  return null;
}
