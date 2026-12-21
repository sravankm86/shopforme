// REMOVE WITH OUTFIT_COMPARE_MODELS
// Pure helpers for blind 2-model outfit comparison (Gemini 3.5 Flash vs Gemini 3.1 Pro).

export type OutfitModelSlot = 'A' | 'B';
export type OutfitExecutionMode = 'classic' | 'compare';

export const DEFAULT_OUTFIT_COMPARE_MODEL_A = 'gemini-3.5-flash';
export const DEFAULT_OUTFIT_COMPARE_MODEL_B = 'muse-spark-1.3';
export const DEFAULT_OUTFIT_COMPARE_DAILY_CAP = 30;

export function isOutfitCompareKillSwitchOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.OUTFIT_COMPARE_MODELS === '1';
}

export function getOutfitCompareModels(
  env: NodeJS.ProcessEnv = process.env,
): { A: string; B: string } {
  return {
    A: env.OUTFIT_COMPARE_MODEL_A?.trim() || DEFAULT_OUTFIT_COMPARE_MODEL_A,
    B: env.OUTFIT_COMPARE_MODEL_B?.trim() || DEFAULT_OUTFIT_COMPARE_MODEL_B,
  };
}

export function getOutfitCompareDailyCap(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number.parseInt(env.OUTFIT_COMPARE_DAILY_CAP ?? '', 10);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_OUTFIT_COMPARE_DAILY_CAP;
  return raw;
}

export function resolveOutfitExecutionMode(input: {
  userCompareEnabled?: boolean | null;
  dailyCompareCount?: number;
  env?: NodeJS.ProcessEnv;
}): { mode: OutfitExecutionMode; capHit: boolean } {
  const env = input.env ?? process.env;
  if (!isOutfitCompareKillSwitchOn(env)) return { mode: 'classic', capHit: false };
  if (!input.userCompareEnabled) return { mode: 'classic', capHit: false };
  const cap = getOutfitCompareDailyCap(env);
  if ((input.dailyCompareCount ?? 0) >= cap) return { mode: 'classic', capHit: true };
  return { mode: 'compare', capHit: false };
}

/** Order-independent signature of an outfit's items (role + itemId). */
export function outfitItemSignature(items: { itemId: string; role: string }[]): string {
  const unique = [...new Set(items.map((e) => `${e.role}:${e.itemId}`))];
  unique.sort();
  return unique.join('|');
}

export interface CompareCandidateLook<T = unknown> {
  slot: OutfitModelSlot;
  model: string;
  aiRunId: string | null;
  signature: string;
  items: { itemId: string; role: string }[];
  payload: T;
  checkFlags: string[];
  isTie: boolean;
}

/**
 * Deduplicates identical item sets across slots A and B.
 * Keeps the first occurrence, flags it with `compare_duplicate`, and marks `isTie: true`
 * so the summary counts it as a tie for both models.
 */
export function mergeAndDedupeCompareLooks<T>(
  slotALooks: { model: string; aiRunId: string | null; items: { itemId: string; role: string }[]; payload: T }[],
  slotBLooks: { model: string; aiRunId: string | null; items: { itemId: string; role: string }[]; payload: T }[],
): CompareCandidateLook<T>[] {
  const bySig = new Map<string, CompareCandidateLook<T>>();
  const result: CompareCandidateLook<T>[] = [];

  for (const look of slotALooks) {
    const signature = outfitItemSignature(look.items);
    if (bySig.has(signature)) continue;
    const entry: CompareCandidateLook<T> = {
      slot: 'A',
      model: look.model,
      aiRunId: look.aiRunId,
      signature,
      items: look.items,
      payload: look.payload,
      checkFlags: [],
      isTie: false,
    };
    bySig.set(signature, entry);
    result.push(entry);
  }

  for (const look of slotBLooks) {
    const signature = outfitItemSignature(look.items);
    const existing = bySig.get(signature);
    if (existing) {
      if (existing.slot === 'A' && !existing.isTie) {
        existing.isTie = true;
        existing.checkFlags = [...new Set([...existing.checkFlags, 'compare_duplicate'])];
      }
      continue;
    }
    const entry: CompareCandidateLook<T> = {
      slot: 'B',
      model: look.model,
      aiRunId: look.aiRunId,
      signature,
      items: look.items,
      payload: look.payload,
      checkFlags: [],
      isTie: false,
    };
    bySig.set(signature, entry);
    result.push(entry);
  }

  return result;
}

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic seeded Fisher-Yates shuffle (mulberry32 PRNG). */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const arr = [...items];
  let state = hashSeed(seed) || 1;
  const rand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface OutfitCompareRunRow {
  id: string;
  model: string;
  modelSlot: OutfitModelSlot;
  status: string;
  costUsd: number;
  latencyMs: number;
  rejectedCount: number;
}

export interface OutfitCompareLookRow {
  outputId: string;
  outfitId: string | null;
  outfitName: string;
  modelSlot: OutfitModelSlot;
  model: string;
  isTie: boolean;
  wasSeen: boolean;
  wasKept: boolean;
  wasHidden: boolean;
  wasEdited: boolean;
  note: string;
  createdAt: string;
}

export interface OutfitCompareModelStats {
  modelSlot: OutfitModelSlot;
  modelName: string;
  generates: number;
  looksMade: number;
  looksRejectedByGate: number;
  passRate: number;
  looksSeen: number;
  keptRate: number;
  hiddenRate: number;
  editedRate: number;
  looksWithNote: number;
  ties: number;
  avgCostPerGenerate: number;
  avgCostPerLook: number;
  avgSecondsPerGenerate: number;
  failedGenerates: number;
}

export interface OutfitCompareNote {
  outfitId: string | null;
  outfitName: string;
  modelSlot: OutfitModelSlot;
  modelName: string;
  note: string;
  createdAt: string;
}

export interface ClassicBaselineStats {
  modelName: string;
  looksSeen: number;
  keptRate: number;
  hiddenRate: number;
}

export interface OutfitCompareSummary {
  models: OutfitCompareModelStats[];
  /** Models tested earlier in a slot (e.g. Gemini 3.1 Pro before Muse Spark), kept for reference. */
  earlier: OutfitCompareModelStats[];
  baseline: ClassicBaselineStats;
  notes: OutfitCompareNote[];
}

function pct1(num: number, den: number): number {
  return den > 0 ? Math.round((num / den) * 1000) / 10 : 0;
}

export function computeOutfitCompareSummary(input: {
  runs: OutfitCompareRunRow[];
  looks: OutfitCompareLookRow[];
  baselineLooks: { wasSeen: boolean; wasKept: boolean; wasHidden: boolean }[];
  baselineModelName: string;
  models?: { A: string; B: string };
}): OutfitCompareSummary {
  const modelNames = input.models ?? getOutfitCompareModels();
  const slots: OutfitModelSlot[] = ['A', 'B'];

  const statsFor = (slot: OutfitModelSlot, modelName: string, sharedTies?: number): OutfitCompareModelStats => {
    // Group by the model that actually ran, so a slot's earlier model doesn't mix into the current one.
    const slotRuns = input.runs.filter((r) => r.modelSlot === slot && r.model === modelName);
    const slotLooks = input.looks.filter((l) => l.modelSlot === slot && l.model === modelName);
    const seenLooks = slotLooks.filter((l) => l.wasSeen);
    const rejectedByGate = slotRuns.reduce((sum, r) => sum + (r.rejectedCount || 0), 0);
    const looksMade = slotLooks.length;
    const totalCandidates = looksMade + rejectedByGate;
    const okRuns = slotRuns.filter((r) => r.status === 'ok');
    const failedRuns = slotRuns.filter((r) => r.status === 'failed').length;
    const costSum = slotRuns.reduce((sum, r) => sum + (Number.isFinite(r.costUsd) ? r.costUsd : 0), 0);
    const latencySum = okRuns.reduce((sum, r) => sum + (Number.isFinite(r.latencyMs) ? r.latencyMs : 0), 0);
    // A tie is one look both models made, so it counts for both sides of the current pair.
    const ties = sharedTies ?? slotLooks.filter((l) => l.isTie).length;

    return {
      modelSlot: slot,
      modelName,
      generates: slotRuns.length,
      looksMade,
      looksRejectedByGate: rejectedByGate,
      passRate: pct1(looksMade, totalCandidates),
      looksSeen: seenLooks.length,
      keptRate: pct1(seenLooks.filter((l) => l.wasKept).length, seenLooks.length),
      hiddenRate: pct1(seenLooks.filter((l) => l.wasHidden).length, seenLooks.length),
      editedRate: pct1(seenLooks.filter((l) => l.wasEdited).length, seenLooks.length),
      looksWithNote: slotLooks.filter((l) => l.note.trim().length > 0).length,
      ties,
      avgCostPerGenerate: slotRuns.length > 0 ? Math.round((costSum / slotRuns.length) * 10000) / 10000 : 0,
      avgCostPerLook: looksMade > 0 ? Math.round((costSum / looksMade) * 10000) / 10000 : 0,
      avgSecondsPerGenerate: okRuns.length > 0 ? Math.round((latencySum / okRuns.length / 1000) * 10) / 10 : 0,
      failedGenerates: failedRuns,
    };
  };

  const currentTies = input.looks.filter(
    (l) => l.isTie && (l.model === modelNames.A || l.model === modelNames.B),
  ).length;
  const models: OutfitCompareModelStats[] = slots.map((slot) => statsFor(slot, modelNames[slot], currentTies));
  const earlier: OutfitCompareModelStats[] = [];
  for (const slot of slots) {
    const others = [...new Set(input.runs.filter((r) => r.modelSlot === slot && r.model !== modelNames[slot]).map((r) => r.model))];
    for (const m of others) earlier.push(statsFor(slot, m));
  }

  const baseSeen = input.baselineLooks.filter((l) => l.wasSeen);
  const baseline: ClassicBaselineStats = {
    modelName: input.baselineModelName,
    looksSeen: baseSeen.length,
    keptRate: pct1(baseSeen.filter((l) => l.wasKept).length, baseSeen.length),
    hiddenRate: pct1(baseSeen.filter((l) => l.wasHidden).length, baseSeen.length),
  };

  const notes: OutfitCompareNote[] = input.looks
    .filter((l) => l.note.trim().length > 0)
    .map((l) => ({
      outfitId: l.outfitId,
      outfitName: l.outfitName,
      modelSlot: l.modelSlot,
      modelName: l.model || modelNames[l.modelSlot],
      note: l.note.trim(),
      createdAt: l.createdAt,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { models, earlier, baseline, notes };
}
