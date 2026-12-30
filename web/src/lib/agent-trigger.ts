import { z } from 'zod';
import { CATEGORIES } from './ai/prompts.ts';

export const TriggerSchema = z.object({
  userId: z.string().uuid(),
  job: z.enum([
    'build_outfits',
    'judge_watchlist',
    'discover_shopping',
    'generate_tryon',
    'easy_intake',
    'check_connection',
  ]),
  retryRunId: z.string().uuid().optional(),
  scenarioId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  outfitId: z.string().uuid().optional(),
  rawInput: z.string().max(4000).optional(),
  stage: z.enum(['owned', 'watchlist']).optional().default('watchlist'),
  // Find items (discover_shopping) inputs
  category: z.enum(CATEGORIES).optional(),
  weatherMode: z.enum(['Hot', 'Cold', 'All']).optional(),
  maxPriceCents: z.number().int().nonnegative().nullable().optional(),
  brands: z.array(z.string().max(120)).max(20).optional(),
  // Generate outfits (build_outfits) inputs
  weather: z.enum(['Hot', 'Cold']).optional(),
  anchorItemId: z.string().uuid().optional(),
  // Dec 25 (Add outfits): items every outfit keeps, kinds to leave out, and how kinds are worn (from the words box).
  keepItemIds: z.array(z.string().uuid()).max(6).optional(),
  skipKinds: z.array(z.enum(['warm', 'shoes', 'accessory'])).max(3).optional(),
  // Dec 30 short sheet: make the rest without these items, or let one item past its repeat limits once.
  withoutIds: z.array(z.string().uuid()).max(6).optional(),
  allowOnceId: z.string().uuid().optional(),
  wearKinds: z.record(z.enum(['Shirts', 'Layers', 'Pants']), z.record(z.enum(['Front', 'Sleeves', 'Hem', 'Tuck']), z.string().max(40))).optional(),
  autoTryon: z.boolean().optional(),
  // Dec 26: started from a look photo on Add outfits. preferUnused and suggestToBuy are still accepted from older
  // clients; since Dec 27 (the taste bar) unused items always go first and the app starts a find when a Generate falls short.
  inspired: z.boolean().optional(),
  preferUnused: z.boolean().optional(),
  suggestToBuy: z.boolean().optional(),
  batchId: z.string().uuid().optional(),
  count: z.union([z.number().int().min(1).max(5), z.literal(10)]).optional(),
  // Shared optional free-text note (discover_shopping & build_outfits)
  note: z.string().max(1000).optional(),
  // Try-on fix inputs
  layer: z.enum(['Base', 'Warm']).optional(),
  // Dec 22: redo only these try-on photos (Base = without the layer, Warm = with it).
  layers: z.array(z.enum(['Base', 'Warm'])).min(1).max(2).optional(),
  // Dec 22: how each item is worn. Values are checked against each item's options in the worker.
  wear: z.object({
    pose: z.object({ Arms: z.string().max(40).optional() }).optional(),
    items: z.record(z.string().uuid(), z.record(z.string().max(16), z.string().max(40))).optional(),
  }).optional(),
  fixNote: z.string().max(2000).optional(),
  fixTags: z.array(z.string().max(64)).optional().default([]),
  parentOutputId: z.string().uuid().optional(),
  parentMediaAssetId: z.string().uuid().optional(),
  // REMOVE WITH TRYON_BLIND_GRADING
  replaceOpenGradingSet: z.boolean().optional(),
});

export type TriggerInput = z.infer<typeof TriggerSchema>;

export const EVENT_BY_JOB = {
  build_outfits: 'wardrobe/outfits.build',
  judge_watchlist: 'wardrobe/watchlist.judge',
  discover_shopping: 'wardrobe/shopping.discover',
  generate_tryon: 'wardrobe/tryon.generate',
  easy_intake: 'wardrobe/item.intake',
  check_connection: 'wardrobe/connection.check',
} as const;

export const TITLE_BY_JOB = {
  build_outfits: 'Build outfits',
  judge_watchlist: 'Generating outfits',
  discover_shopping: 'Find items',
  generate_tryon: 'Generate AI try-on',
  easy_intake: 'Easy add item',
  check_connection: 'Check worker connection',
} as const;

export function buildTriggerPayload(data: TriggerInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    scenarioId: data.scenarioId ?? null,
    stage: data.stage,
  };
  if (data.retryRunId) payload.retryOf = data.retryRunId;
  if (data.job === 'easy_intake') payload.rawInput = data.rawInput?.trim();
  if (data.job === 'discover_shopping') {
    if (data.category !== undefined) payload.category = data.category;
    if (data.weatherMode !== undefined) payload.weatherMode = data.weatherMode;
    if (data.maxPriceCents !== undefined) payload.maxPriceCents = data.maxPriceCents;
    if (data.brands !== undefined) payload.brands = data.brands;
    if (data.note !== undefined) payload.note = data.note.trim();
    if (data.batchId) payload.batchId = data.batchId;
  }
  if (data.job === 'build_outfits' || data.job === 'judge_watchlist') {
    if (data.autoTryon !== undefined) payload.autoTryon = data.autoTryon;
    if (data.batchId) payload.batchId = data.batchId;
  }
  if (data.job === 'build_outfits') {
    if (data.weather !== undefined) payload.weather = data.weather;
    if (data.anchorItemId !== undefined) payload.anchorItemId = data.anchorItemId;
    if (data.keepItemIds?.length) payload.keepItemIds = [...new Set(data.keepItemIds)];
    if (data.skipKinds?.length) payload.skipKinds = [...new Set(data.skipKinds)];
    if (data.withoutIds?.length) payload.withoutIds = [...new Set(data.withoutIds)];
    if (data.allowOnceId) payload.allowOnceId = data.allowOnceId;
    if (data.wearKinds && Object.keys(data.wearKinds).length) payload.wearKinds = data.wearKinds;
    if (data.count !== undefined) payload.count = data.count;
    if (data.note !== undefined) payload.note = data.note.trim();
    if (data.inspired) payload.inspired = true;
    if (data.preferUnused) payload.preferUnused = true;
  }
  if(data.job==='generate_tryon'){
    if(data.fixNote!==undefined)payload.fixNote=data.fixNote.trim();
    payload.fixTags=data.fixTags;
    if(data.parentOutputId)payload.parentOutputId=data.parentOutputId;
    if(data.parentMediaAssetId)payload.parentMediaAssetId=data.parentMediaAssetId;
    if(data.layers?.length)payload.layers=[...new Set(data.layers)];
    if(data.wear)payload.wear=data.wear;
  }
  return payload;
}

export function restoreTriggerFromPayload(
  base: { userId: string; job: TriggerInput['job']; retryRunId: string; itemId?: string | null; outfitId?: string | null },
  payload: Record<string, unknown>,
) {
  return TriggerSchema.safeParse({
    userId: base.userId,
    job: base.job,
    retryRunId: base.retryRunId,
    itemId: base.itemId ?? undefined,
    outfitId: base.outfitId ?? undefined,
    scenarioId: payload.scenarioId ?? undefined,
    stage: payload.stage ?? undefined,
    rawInput: payload.rawInput ?? undefined,
    category: payload.category ?? undefined,
    weatherMode: payload.weatherMode ?? undefined,
    maxPriceCents: payload.maxPriceCents ?? undefined,
    brands: payload.brands ?? undefined,
    weather: payload.weather ?? undefined,
    anchorItemId: payload.anchorItemId ?? undefined,
    keepItemIds: payload.keepItemIds ?? undefined,
    skipKinds: payload.skipKinds ?? undefined,
    wearKinds: payload.wearKinds ?? undefined,
    count: payload.count ?? undefined,
    autoTryon: payload.autoTryon ?? undefined,
    batchId: payload.batchId ?? undefined,
    note: payload.note ?? undefined,
    inspired: payload.inspired ?? undefined,
    preferUnused: payload.preferUnused ?? undefined,
    suggestToBuy: payload.suggestToBuy ?? undefined,
    fixNote:payload.fixNote??undefined,
    fixTags:payload.fixTags??undefined,
    parentOutputId:payload.parentOutputId??undefined,
    parentMediaAssetId:payload.parentMediaAssetId??undefined,
    layers:payload.layers??undefined,
    wear:payload.wear??undefined,
  });
}
