import { explainEmpty, explainAnchorBlock, explainShort, closestOutfit } from '../lib/empty-generate';
import { createHash } from 'node:crypto';
import type { FailureEventArgs } from 'inngest';
import { NonRetriableError } from 'inngest';
import { clampOutfitName } from '@/lib/outfit-name';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inngest } from './client';
import { avoidedPick, brandRules, brandsFor } from '@/lib/brand-rules';
import { noteOwnedBrands } from '@/lib/owned-brands';
import { evalLoopFunctions } from './eval-loop-jobs';
import { cleanItemPhotoJob } from './clean-photo-job';
import { priceWatchJob } from './price-watch-job';
import { getDb, withTenantContext } from '@/db';
import { expireQueuedRuns } from '@/lib/queued-runs';
import {
  activityLog,
  aiOutputs,
  aiRuns,
  itemOwners,
  itemScenarios,
  items,
  mediaAssets,
  outfitItems,
  outfits,
  policies,
  scenarios,
  // REMOVE WITH TRYON_BLIND_GRADING
  tryonGradingSets,
  users,
  inspirations,
} from '@/db/schema';
import { inspirationNotesFor, type InspirationNote } from '@/lib/stylist-prefs';
import { BAR_SCORE_VERSION, BarScoreSchema, barScorePrompt, toBarScores, weakOutfits, type BarOccasion, type BarOutfit, type BarScores } from '@/lib/ai/bar-score';
import { BAR_NOTES } from '@/lib/ai/prompts';
import { getObjectBuffer, putObjectBuffer } from '@/lib/r2';
import { modelImage } from '@/lib/ai/model-image';
// Dec 29: photos sent to a model are read through this, so an AVIF photo goes as a JPEG.
const modelObject = async (key: string) => modelImage(await getObjectBuffer(key));
// REMOVE WITH TRYON_BLIND_GRADING
import { generateTryonCandidate } from '@/lib/ai/tryon-provider';
import { isMetaImageModel, selectMetaInputImages } from '@/lib/ai/meta';
import { notedTryonAttempts, tryonHistoryBlock, tryonImageGuide } from '@/lib/ai/tryon-history';
import { museTryonRequest, tryonLayerNote, tryonPieceDesc } from '@/lib/ai/tryon-request';
import { captureWearPicks } from '@/lib/ai/eval-capture-db';
import { hashSafetyIdentifier } from '@/lib/ai/openai-image';
import {
  getTryonGradeModels,
  shuffleAndLabelCandidates,
  type TryonExecutionMode,
  gradingSlots,
  summarizeProviderError,
} from '@/lib/ai/tryon-grading';
// REMOVE WITH OUTFIT_COMPARE_MODELS
import {
  getOutfitCompareModels,
  mergeAndDedupeCompareLooks,
  seededShuffle,
  type OutfitExecutionMode,
  type OutfitModelSlot,
} from '@/lib/ai/outfit-compare';
import {
  rerankAndSelectOutfits,
  resolveTasteRunArm,
  type ItemStyleTags,
  type TasteItemInput,
} from '@/lib/ai/taste';
import {
  loadTasteContextForGenerate,
  rebuildUserTasteInDb,
  tagItemStyleWithAi,
} from '@/lib/ai/taste-db';
import { groupOccasions } from '@/components/occasion-groups';
import { compositionDigest, currentTryonMedia, planTryonRedo, signedTryonSet } from '@/lib/outfit-integrity';
import { hasWearChoice, layerFront, sanitizeWear, wearFacets, wearFromKinds, wearLines, type WearChoice, type WearItem, type WearKinds } from '@/lib/wear';
import {
  boardFit,
  dedupeItem,
  preflightCandidates,
  withExplicitAnchorOccasion,
  withKeptOccasions,
  candidateFitsPicks,
  type GuardItem,
  type GuardOutfit,
  type Role,
} from '@/lib/validation';
import { generateGroundedText, generateJson, emptyUsage, addUsage, costUsd, type GeminiUsage } from '@/lib/ai/gemini';
// REMOVE WITH OUTFIT_COMPARE_MODELS: compare slots may be Gemini or Meta Muse Spark.
import { generateMetaJson, isMetaTextModel } from '@/lib/ai/meta-text';
const generateCompareJson: typeof generateJson = (opts) =>
  isMetaTextModel(opts.model)
    ? generateMetaJson({ model: opts.model, system: opts.system, prompt: opts.prompt, schema: opts.schema })
    : generateJson(opts);
import {
  PROMPT_VERSIONS,
  classifyLinkCheck,
  enqueueWatchlistJudge,
  priceBand,
  recordAiOutput,
  tryonOutputForMedia,
  recordAiRun,
  recordFeedbackEvent,
  resolveJobRollout,
  linkOutputToItem,
  watchlistInputHash,
  type AiTrigger,
} from '@/lib/ai/telemetry';
import { inferPatternType } from '@/lib/ai/slices';
import {
  buildDiscoveryPromptByVersion,
  buildIntakePromptByVersion,
  buildOutfitPromptByVersion,
  buildTryonPartsByVersion,
  tryonFinalCheck,
  buildWatchlistPromptByVersion,
  tryonLayerSpecs,
} from '@/lib/ai/prompt-registry';
import {
  CandidateOutfitsSchemaV2,
  DiscoveryPicksSchemaV2,
  EasyIntakeSchemaV2,
  WatchlistJudgmentSchemaV2,
  decodeWatchlistLook,
  computeAiFilledFields,
  computeThinCategories,
  decodeOutfitsV2,
  discoveryPromptV2,
  intakePromptV2,
  normalizeIntake,
  outfitPromptV2,
  watchlistPromptV2,
  pieceKind,
  skippedPieceKinds,
  type SkipKind,
} from '@/lib/ai/prompts';
import { resolveRedirect, verifyProductLink } from '@/lib/ai/links';
import { extractProductFacts, type StockAvailability } from '@/lib/ai/page';
import { downloadProductImageToR2 } from '@/lib/ai/media-download';
import { isPortraitDimensions, readImageDimensions } from '@/lib/ai/image-dimensions';
import {
  candidateMatchesNoteConstraints,
  extractCheckableNoteConstraints,
  findMustPolicyConflict,
  formatBuildOutfitsDoneMessage,
  formatSavedSizes,
  inferProfileAudience,
  isSizeOnlyClarification,
  isWrongAudiencePick,
  resolveSavedSizeForCategory,
} from '@/lib/ai/brief-d-guards';

/**
 * Model per tier, overridable by env without code changes. Defaults chosen from the evals in
 * web/evals (Dec 2026): Gemini 2.5 models are refused for new API keys, and the v2 prompts meet
 * the quality bars on 3.1 Flash-Lite at a fraction of the cost. Discovery needs Google Search
 * plus JSON output in one call, which Gemini 3 supports.
 */
export function getModelName(tier: 'intake' | 'style' | 'search' | 'tryon'): string {
  if (tier === 'intake') return process.env.GEMINI_INTAKE_MODEL || 'gemini-3.1-flash-lite';
  if (tier === 'style') return process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-flash-lite';
  if (tier === 'search') return process.env.GEMINI_SEARCH_MODEL || 'gemini-3-flash-preview';
  // Dec 21: Muse Image 2 won Sravan's blind try-on tests; TRYON_MODEL overrides (e.g. a Gemini image model).
  return process.env.TRYON_MODEL || 'muse-image-2.0';
}

/** Billed tokens for the activity log: tool (search) tokens count as input, thinking as output. */
function logTokens(u: GeminiUsage) {
  return { inputTokens: u.inputTokens + u.toolTokens, outputTokens: u.outputTokens + u.thoughtTokens };
}

async function markRunStatus(
  runId: string,
  status: 'running' | 'succeeded' | 'partial' | 'failed',
  fields: {
    body?: string;
    modelName?: string;
    inputTokens?: number;
    outputTokens?: number;
    payload?: Record<string, unknown>;
    itemId?: string | null;
    outfitId?: string | null;
  } = {},
) {
  const db = getDb();
  await db
    .update(activityLog)
    .set({
      status,
      ...(fields.body !== undefined ? { body: fields.body } : {}),
      ...(fields.modelName !== undefined ? { modelName: fields.modelName } : {}),
      ...(fields.inputTokens !== undefined ? { inputTokens: fields.inputTokens } : {}),
      ...(fields.outputTokens !== undefined ? { outputTokens: fields.outputTokens } : {}),
      ...(fields.payload !== undefined ? { payload: sql`${activityLog.payload} || ${JSON.stringify(fields.payload)}::jsonb` } : {}),
      ...(fields.itemId !== undefined ? { itemId: fields.itemId } : {}),
      ...(fields.outfitId !== undefined ? { outfitId: fields.outfitId } : {}),
      ...(status === 'succeeded' || status === 'partial' || status === 'failed'
        ? { finishedAt: new Date() }
        : {}),
    })
    .where(eq(activityLog.id, runId));
}

/**
 * Atomically claim a queued run before any paid work. A delayed event that
 * reaches the current worker after the user cancelled it must do nothing.
 */
async function claimQueuedRun(runId: string, householdId: string, userId: string, jobName: string, modelName: string) {
  await expireQueuedRuns(householdId,userId);
  const db = getDb();
  const [claimed] = await db.update(activityLog).set({ status: 'running', modelName })
    .where(and(
      eq(activityLog.id, runId), eq(activityLog.householdId, householdId),
      eq(activityLog.userId, userId), eq(activityLog.jobName, jobName),
      eq(activityLog.kind, 'agent_run'), eq(activityLog.status, 'queued'),
    )).returning({ id: activityLog.id });
  return Boolean(claimed);
}

/** Keep retries visibly running until the executor reports its terminal failure. */
function failRunAfterRetries(jobName: string) {
  return async ({ event, error }: FailureEventArgs) => {
    const input = z.object({
      runId: z.string().uuid(), householdId: z.string().uuid(), userId: z.string().uuid(),
    }).safeParse(event.data.event.data);
    if (!input.success) return;
    const { runId, householdId, userId } = input.data;
    await getDb().update(activityLog).set({
      status: 'failed', body: error.message || 'Background task failed.', finishedAt: new Date(),
    }).where(and(
      eq(activityLog.id, runId), eq(activityLog.householdId, householdId), eq(activityLog.userId, userId),
      eq(activityLog.kind, 'agent_run'), eq(activityLog.jobName, jobName),
      inArray(activityLog.status, ['queued', 'running']),
    ));
  };
}

/** Dec 26: what Settings adds to one Generate (Dec 27: unused items first is always on).
 *  Saved inspirations go in as their notes (never the photos), and not at all when a look photo leads this run. */
async function generateExtras(householdId: string, userId: string, _profile: unknown, o: { inspired: boolean; preferUnused: boolean }) {
  let notes: InspirationNote[] = [];
  if (!o.inspired) {
    try {
      notes = await getDb().select({ scenarioIds: inspirations.scenarioIds, note: inspirations.note, createdAt: inspirations.createdAt })
        .from(inspirations).where(and(eq(inspirations.householdId, householdId), eq(inspirations.userId, userId)))
        .orderBy(desc(inspirations.createdAt)).limit(60);
    } catch { notes = []; } // the table arrives with schema/migrations/inspirations.sql
  }
  // Dec 27 (his model): the taste bar is inspirations plus kept outfits, and an outfit "should be attempted to construct
  // with as many wardrobe items as possible". Unused items always go first; the old switch is no longer read.
  return { preferUnused: true, inspirations: notes };
}

/** Dec 27: score each new outfit against the bar for its occasion (inspirations and kept outfits), keep the score and the
 *  gap on the run, and retire the weak ones before he sees them, keeping at least the best one. One small call a run. */
async function scoreAgainstBar(o: {
  householdId: string; userId: string; ids: string[]; photos: { mimeType: string; data: string }[]; notes: InspirationNote[];
  outfitsById: Map<string, { scenarioId: string; items: { itemId: string }[] }>;
  ctx: { items: { id: string; name: string; shortName?: string | null; color?: string | null }[]; guardOutfits: { scenarioId: string; isLocked?: boolean; isRetired?: boolean; items: { itemId: string }[] }[] };
  scById: Map<string, { name: string }>; trigger: AiTrigger;
}): Promise<{ scores: BarScores; retired: string[] } | null> {
  try {
    const label = (id: string) => { const it = o.ctx.items.find((x) => x.id === id); return it ? `${it.shortName || it.name}${it.color ? ` (${it.color})` : ''}` : ''; };
    const occIds = [...new Set(o.ids.map((id) => o.outfitsById.get(id)?.scenarioId).filter((x): x is string => !!x))];
    const bars: BarOccasion[] = occIds.map((sid) => ({
      occasion: o.scById.get(sid)?.name ?? 'this occasion',
      loved: inspirationNotesFor(o.notes, sid, BAR_NOTES),
      kept: o.ctx.guardOutfits.filter((g) => g.scenarioId === sid && g.isLocked && !g.isRetired).map((g) => g.items.map((e) => label(e.itemId)).filter(Boolean)),
    })).filter((b) => b.loved.length || b.kept.length);
    if (!bars.length) return null; // no bar for these occasions yet: nothing to score against
    const outs: BarOutfit[] = o.ids.flatMap((id) => { const g = o.outfitsById.get(id); return g && bars.some((b) => b.occasion === (o.scById.get(g.scenarioId)?.name ?? 'this occasion')) ? [{ id, occasion: o.scById.get(g.scenarioId)?.name ?? 'this occasion', items: g.items.map((e) => label(e.itemId)).filter(Boolean) }] : []; });
    if (!outs.length) return null;
    const { system, prompt } = barScorePrompt(outs, bars, o.photos.length);
    const model = getModelName('style');
    const t0 = Date.now();
    const res = await generateJson({ model, temperature: 0, schema: BarScoreSchema, system, prompt, ...(o.photos.length ? { inlineImages: o.photos } : {}) });
    await recordAiRun({ job: 'bar_score', householdId: o.householdId, userId: o.userId, trigger: o.trigger, model, promptVersion: BAR_SCORE_VERSION, usage: res.usage, costUsd: res.costUsd, latencyMs: Date.now() - t0, status: 'ok' });
    const scores = toBarScores(res.object as z.infer<typeof BarScoreSchema>, outs.map((x) => x.id));
    const retired = weakOutfits(scores, outs.map((x) => x.id));
    if (retired.length) await getDb().update(outfits).set({ isRetired: true, lastUpdatedBy: 'bar', updatedAt: new Date() }).where(and(eq(outfits.householdId, o.householdId), eq(outfits.userId, o.userId), inArray(outfits.id, retired)));
    return { scores, retired };
  } catch (err) {
    console.error('bar score failed', err);
    return null;
  }
}

/** Dec 27: ask for the item's clean collage photo in the background; never fails the add. */
async function queueCleanPhoto(householdId: string, userId: string, itemId: string, imageUrls: string[]) {
  try { await inngest.send({ name: 'wardrobe/item.clean-photo', data: { householdId, userId, itemId, imageUrls: imageUrls.slice(0, 8) } }); } catch (err) { console.error('clean photo not queued', err); }
}

/** Dec 27: the inspiration photos themselves go to Generate and to the bar score, up to 4, newest first: those tagged
 *  with the run's occasions, then untagged ones. Each is shrunk to 512 px so it costs a few hundred tokens. */
async function barPhotos(householdId: string, userId: string, scenarioIds: string[], max = 4): Promise<{ mimeType: string; data: string }[]> {
  try {
    const rows = await getDb().select({ id: inspirations.id, scenarioIds: inspirations.scenarioIds })
      .from(inspirations).where(and(eq(inspirations.householdId, householdId), eq(inspirations.userId, userId)))
      .orderBy(desc(inspirations.createdAt)).limit(60);
    const pick = [...rows.filter((r) => r.scenarioIds.some((id) => scenarioIds.includes(id))), ...rows.filter((r) => !r.scenarioIds.length)].slice(0, max);
    if (!pick.length) return [];
    const assets = await getDb().select({ entityId: mediaAssets.entityId, storageUrl: mediaAssets.storageUrl })
      .from(mediaAssets).where(and(eq(mediaAssets.householdId, householdId), eq(mediaAssets.entityType, 'inspiration'), inArray(mediaAssets.entityId, pick.map((r) => r.id))));
    const sharp = (await import('sharp')).default;
    const out: { mimeType: string; data: string }[] = [];
    for (const r of pick) {
      const a = assets.find((x) => x.entityId === r.id);
      if (!a || a.storageUrl.startsWith('http')) continue;
      const obj = await getObjectBuffer(a.storageUrl).catch(() => null);
      if (!obj) continue;
      const small = await sharp(obj.buffer, { failOn: 'none' }).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer().catch(() => null);
      if (small) out.push({ mimeType: 'image/jpeg', data: small.toString('base64') });
    }
    return out;
  } catch { return []; }
}

async function loadWardrobeContext(householdId: string, userId: string) {
  const db = getDb();
  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.householdId, householdId), eq(users.isActive, true)))
    .limit(1);
  if (!userRow) throw new Error('User not found in household');

  const [scRows, ownerRows, allItems, outfitRows, policyRows] = await Promise.all([
    db
      .select()
      .from(scenarios)
      .where(
        and(
          eq(scenarios.householdId, householdId),
          or(eq(scenarios.userId, userId), isNull(scenarios.userId)),
        ),
      )
      .orderBy(asc(scenarios.sortOrder), asc(scenarios.name)),
    db.select().from(itemOwners).where(eq(itemOwners.userId, userId)),
    db.select().from(items).where(eq(items.householdId, householdId)),
    db
      .select()
      .from(outfits)
      .where(and(eq(outfits.householdId, householdId), eq(outfits.userId, userId))),
    db
      .select()
      .from(policies)
      .where(
        and(
          eq(policies.householdId, householdId),
          eq(policies.userId, userId),
          eq(policies.status, 'active'),
        ),
      ),
  ]);

  const sharedSet = new Set(ownerRows.map((r) => r.itemId));
  const userItems = allItems.filter(
    (it) => it.userId === userId || it.userId === null || sharedSet.has(it.id),
  );
  const itemIds = userItems.map((i) => i.id);
  const outfitIds = outfitRows.map((o) => o.id);

  const [itemScRows, outfitItemRows] = await Promise.all([
    itemIds.length
      ? db.select().from(itemScenarios).where(inArray(itemScenarios.itemId, itemIds))
      : Promise.resolve([]),
    outfitIds.length
      ? db.select().from(outfitItems).where(inArray(outfitItems.outfitId, outfitIds))
      : Promise.resolve([]),
  ]);

  const scByItem = new Map<string, string[]>();
  for (const r of itemScRows) {
    const arr = scByItem.get(r.itemId) ?? [];
    arr.push(r.scenarioId);
    scByItem.set(r.itemId, arr);
  }

  const edgesByOutfit = new Map<string, { itemId: string; role: Role }[]>();
  for (const r of outfitItemRows) {
    const arr = edgesByOutfit.get(r.outfitId) ?? [];
    arr.push({ itemId: r.itemId, role: r.role === 'base' ? 'base' : 'warm' });
    edgesByOutfit.set(r.outfitId, arr);
  }

  const taggedItems: GuardItem[] = userItems.map((it) => ({
    id: it.id,
    stage: it.stage,
    status: it.status,
    category: it.category,
    layer: it.layer,
    weatherMode: it.weatherMode,
    isRejected: it.isRejected,
    scenarioIds: scByItem.get(it.id) ?? [],
    brandName: it.brandName,
    name: it.name,
    color: it.color,
    sizeLabel: it.sizeLabel,
    productUrl: it.productUrl,
    orderRef: it.orderRef,
    sku: it.sku,
  }));

  const scById = new Map(scRows.map((s) => [s.id, s]));
  const guardOutfits: GuardOutfit[] = outfitRows.map((o) => ({
    id: o.id,
    scenarioId: o.scenarioId,
    scenarioSlug: scById.get(o.scenarioId)?.slug,
    items: edgesByOutfit.get(o.id) ?? [],
    isLocked: o.isLocked,
    isRejected: o.isRejected,
    isRetired: o.isRetired,
  }));
  // Dec 27: items in a kept outfit also count for that outfit's occasion (his pick "Kept outfits widen tags").
  const guardItems = withKeptOccasions(taggedItems, guardOutfits);

  return {
    user: userRow,
    scenarios: scRows,
    items: userItems,
    outfits: outfitRows,
    policies: policyRows,
    guardItems,
    guardOutfits,
    scByItem,
    edgesByOutfit,
  };
}

async function allocateOutfitNumbers(userId: string, count: number): Promise<number> {
  const db = getDb();
  const maxRes = await db.execute(sql`
    SELECT COALESCE(MAX(outfit_number), 0) AS max_num
    FROM outfits
    WHERE user_id = ${userId}::uuid
  `);
  const start = Number((maxRes.rows[0] as { max_num?: number } | undefined)?.max_num ?? 0) + 1;
  return count > 0 ? start : start;
}

const GroundedProductLookupSchema = z.object({
  name: z.string().default(''),
  brandName: z.string().default(''),
  color: z.string().default(''),
  price: z.number().nullable().default(null),
  originalPrice: z.number().nullable().default(null),
  currency: z.string().default('USD'),
  availability: z.enum(['in_stock', 'out_of_stock', 'unknown']).default('unknown'),
  imageUrl: z.string().nullable().default(null),
  availableSizes: z.array(z.string()).default([]),
});

interface GroundedProductLookup {
  name: string;
  brandName: string;
  color: string;
  priceCents: number | null;
  originalPriceCents: number | null;
  currency: string;
  availability: StockAvailability;
  imageUrl: string | null;
  availableSizes: string[];
  snippet: string;
  usage: GeminiUsage;
}

async function lookupProductMetadataViaGemini(
  url: string,
  hint = '',
): Promise<GroundedProductLookup | null> {
  const prompt = [
    `Look up the exact product page and current retail listing for this URL: ${url}`,
    hint ? `Additional context: ${hint}` : '',
    'Return ONLY verified facts found for this exact product on the retailer website:',
    '- price: current selling price as a number (e.g. 26.97), or null if not found',
    '- originalPrice: regular / was / strikethrough price as a number (e.g. 90.00) if on sale, else null',
    '- currency: 3-letter ISO code (e.g. USD)',
    '- availability: "in_stock", "out_of_stock", or "unknown"',
    '- imageUrl: direct HTTPS product photo URL (jpg/png/webp) from the retailer or CDN if found, else null',
    '- availableSizes: list of size labels shown on the product page (e.g. ["2-3", "3-4", "4-5"]), or []',
  ]
    .filter(Boolean)
    .join('\n');

  const model = getModelName('search');
  let res: Awaited<ReturnType<typeof generateJson<typeof GroundedProductLookupSchema>>>;
  try {
    res = await generateJson({
      model,
      search: true,
      urlContext: true,
      temperature: 0,
      schema: GroundedProductLookupSchema,
      prompt,
    });
  } catch {
    try {
      res = await generateJson({
        model,
        search: true,
        temperature: 0,
        schema: GroundedProductLookupSchema,
        prompt,
      });
    } catch {
      return null;
    }
  }

  const o = res.object;
  const priceCents =
    typeof o.price === 'number' && Number.isFinite(o.price) && o.price > 0
      ? Math.round(o.price * 100)
      : null;
  const rawOrig =
    typeof o.originalPrice === 'number' && Number.isFinite(o.originalPrice) && o.originalPrice > 0
      ? Math.round(o.originalPrice * 100)
      : null;
  const originalPriceCents =
    rawOrig !== null && (priceCents === null || rawOrig > priceCents) ? rawOrig : null;
  const currency = /^[A-Za-z]{3}$/.test(o.currency.trim()) ? o.currency.trim().toUpperCase() : 'USD';
  const imageUrl = o.imageUrl && /^https?:\/\//i.test(o.imageUrl.trim()) ? o.imageUrl.trim() : null;
  const availableSizes = o.availableSizes.map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const snippet = [
    o.name && `name: ${o.name}`,
    o.brandName && `brand: ${o.brandName}`,
    o.color && `color: ${o.color}`,
    priceCents !== null && `price: ${(priceCents / 100).toFixed(2)} ${currency}`,
    originalPriceCents !== null && `was: ${(originalPriceCents / 100).toFixed(2)} ${currency}`,
    o.availability !== 'unknown' && `availability: ${o.availability}`,
    availableSizes.length > 0 && `sizes: ${availableSizes.join(', ')}`,
  ]
    .filter(Boolean)
    .join('; ');

  return {
    name: o.name.trim(),
    brandName: o.brandName.trim(),
    color: o.color.trim(),
    priceCents,
    originalPriceCents,
    currency,
    availability: o.availability,
    imageUrl,
    availableSizes,
    snippet,
    usage: res.usage,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 1. Easy Add from Link/Text (Jobs 9 & 11)
// ───────────────────────────────────────────────────────────────────────────

export const easyIntakeJob = inngest.createFunction(
  { id: 'easy-intake-item', idempotency: 'event.data.runId', retries: 2, onFailure: failRunAfterRetries('easy_intake') },
  { event: 'wardrobe/item.intake' },
  async ({ event, step }) => {
    const { runId, householdId, userId, rawInput = '', photoMediaId = null, stage } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      rawInput?: string;
      photoMediaId?: string | null;
      stage: 'owned' | 'watchlist';
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'easy_intake', getModelName('intake')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const pageHint = await step.run('fetch-url-metadata', async () => {
        const match = rawInput.match(/https?:\/\/\S+/i);
        if (!match) {
          return {
            url: null as string | null,
            snippet: '',
            priceCents: null as number | null,
            originalPriceCents: null as number | null,
            currency: 'USD',
            imageUrl: null as string | null,
            imageUrls: [] as string[],
            availableSizes: [] as string[],
            availability: 'unknown' as StockAvailability,
            usedFallback: false,
          };
        }
        const url = match[0].replace(/[),.;]+$/, '');
        let snippet = '';
        let priceCents: number | null = null;
        let originalPriceCents: number | null = null;
        let currency = 'USD';
        let imageUrl: string | null = null;
        let imageUrls: string[] = [];
        let availableSizes: string[] = [];
        let availability: StockAvailability = 'unknown';
        let blockedOrFailed = false;

        try {
          const res = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36',
              Accept: 'text/html',
            },
            signal: AbortSignal.timeout(8000),
          });
          if (!res.ok) {
            blockedOrFailed = true;
          } else {
            // Product JSON-LD often sits past the first 24 KB, so read further than before.
            const html = (await res.text()).slice(0, 400_000);
            const facts = extractProductFacts(html, res.url || url);
            snippet = facts.summary;
            priceCents = facts.priceCents;
            originalPriceCents = facts.originalPriceCents;
            currency = facts.currency;
            imageUrl = facts.imageUrl;
            imageUrls = facts.imageUrls;
            availableSizes = facts.sizes;
            availability = facts.availability;
            if (facts.isBlocked) blockedOrFailed = true;
          }
        } catch {
          blockedOrFailed = true;
        }

        let usedFallback = false;
        if (blockedOrFailed || (priceCents === null && !imageUrl)) {
          const fallback = await lookupProductMetadataViaGemini(url, rawInput);
          if (fallback) {
            usedFallback = true;
            if (priceCents === null && fallback.priceCents !== null) priceCents = fallback.priceCents;
            if (originalPriceCents === null && fallback.originalPriceCents !== null) {
              originalPriceCents = fallback.originalPriceCents;
            }
            if (currency === 'USD' && fallback.currency) currency = fallback.currency;
            if (!imageUrl && fallback.imageUrl) imageUrl = fallback.imageUrl;
            if (!availableSizes.length && fallback.availableSizes.length) {
              availableSizes = fallback.availableSizes;
            }
            if (availability === 'unknown' && fallback.availability !== 'unknown') {
              availability = fallback.availability;
            }
            if (fallback.snippet) {
              snippet = [snippet, `grounded lookup: ${fallback.snippet}`].filter(Boolean).join(' | ').slice(0, 1800);
            }
          }
        }

        return {
          url,
          snippet,
          priceCents,
          originalPriceCents,
          currency,
          imageUrl,
          imageUrls,
          availableSizes,
          availability,
          usedFallback,
        };
      });

      const parsed = await step.run('parse-item-with-gemini', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const knownBrands = [
          ...new Set([
            ...ctx.items.map((i) => i.brandName.trim()),
            ...(Array.isArray(ctx.user.brands) ? (ctx.user.brands as unknown[]).map((b) => String(typeof b === 'string' ? b : (b as { name?: string })?.name ?? '')) : []),
          ]),
        ].filter(Boolean).slice(0, 60);

        const inlineImages: { mimeType: string; data: string }[] = [];
        if (photoMediaId) {
          const db = getDb();
          const [asset] = await db
            .select()
            .from(mediaAssets)
            .where(and(eq(mediaAssets.id, photoMediaId), eq(mediaAssets.householdId, householdId)))
            .limit(1);
          if (asset && !asset.storageUrl.startsWith('http')) {
            const obj = await modelObject(asset.storageUrl);
            inlineImages.push({
              mimeType: obj.mimeType || asset.mimeType || 'image/jpeg',
              data: obj.buffer.toString('base64'),
            });
          }
        }

        const rollout = await resolveJobRollout({
          householdId,
          userId,
          job: 'easy_intake',
          defaultPromptVersion: PROMPT_VERSIONS.easy_intake,
          defaultModel: getModelName('intake'),
          seedKey: runId,
        });
        const savedSizes = formatSavedSizes(ctx.user.sizes);
        const p = buildIntakePromptByVersion(rollout.promptVersion, {
          stage,
          rawInput,
          pageSnippet: pageHint.snippet,
          scenarios: ctx.scenarios.filter((s) => s.isActive).map((s) => ({ slug: s.slug, name: s.name })),
          knownBrands,
          hasPhoto: inlineImages.length > 0,
          savedSizes,
          availableSizes: pageHint.availableSizes,
        });
        const t0 = Date.now();
        const result = await generateJson({
          model: rollout.model,
          temperature: 0,
          schema: p.schema,
          system: p.system,
          prompt: p.prompt,
          inlineImages: inlineImages.length ? inlineImages : undefined,
        });
        const latencyMs = Date.now() - t0;
        const aiRunId = await recordAiRun({
          job: 'easy_intake',
          householdId,
          userId,
          trigger: ((event.data as { trigger?: AiTrigger }).trigger ?? 'user'),
          model: rollout.model,
          promptVersion: p.version,
          usage: result.usage,
          costUsd: result.costUsd,
          latencyMs,
          status: 'ok',
          inputSnapshot: {
            stage,
            rawInput,
            photoMediaId,
            pageSnippet: pageHint.snippet,
            knownBrands,
            scenarios: ctx.scenarios.filter((s) => s.isActive).map((s) => ({ slug: s.slug, name: s.name })),
          },
        });
        return { object: p.normalize(result.object), aiRunId, ...logTokens(result.usage) };
      });

      const outcome = await step.run('dedupe-and-save-item', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const obj = { ...parsed.object };
        const productUrl = obj.productUrl || pageHint.url;

        // Backfill verified price / was-price from extracted page metadata if model omitted them
        if (obj.priceCents === null && pageHint.priceCents !== null) {
          obj.priceCents = pageHint.priceCents;
          if (pageHint.currency) obj.currency = pageHint.currency;
        }
        if (obj.originalPriceCents === null && pageHint.originalPriceCents !== null) {
          if (obj.priceCents === null || pageHint.originalPriceCents > obj.priceCents) {
            obj.originalPriceCents = pageHint.originalPriceCents;
          }
        }

        // Prefill size from the profile's saved sizes when the input/page didn't specify one
        let prefilledSavedSize: string | null = null;
        if (!obj.sizeLabel.trim()) {
          prefilledSavedSize = resolveSavedSizeForCategory(
            ctx.user.sizes,
            obj.category,
            pageHint.availableSizes,
          );
          if (prefilledSavedSize) {
            obj.sizeLabel = prefilledSavedSize;
            if (isSizeOnlyClarification(obj.needsClarification)) {
              obj.needsClarification = null;
            }
          }
        }

        const dedupe = dedupeItem(ctx.guardItems, {
          brandName: obj.brandName,
          name: obj.name,
          color: obj.color,
          sizeLabel: obj.sizeLabel,
          productUrl,
        });

        if (dedupe.action === 'reuse_canonical' || dedupe.action === 'block_returned_or_removed') {
          const msg =
            dedupe.action === 'block_returned_or_removed'
              ? `Skipped "${obj.name}" because it matches a previously returned/removed piece.`
              : `Skipped "${obj.name}" because it is already in the wardrobe.`;
          await markRunStatus(runId, 'partial', {
            body: msg,
            inputTokens: parsed.inputTokens,
            outputTokens: parsed.outputTokens,
            payload: { parsed: obj, dedupe },
          });
          return { action: dedupe.action, itemId: null };
        }

        const matchedScenarios = ctx.scenarios.filter(
          (s) => s.isActive && obj.suggestedScenarioSlugs.includes(s.slug),
        );
        const computedStyleTags = await tagItemStyleWithAi({
          id: 'new',
          name: obj.name.trim(),
          shortName: obj.shortName.trim(),
          category: obj.category,
          layer: obj.layer,
          color: obj.color.trim(),
        });

        const created = await withTenantContext(householdId, userId, async (tx) => {
          const [row] = await tx
            .insert(items)
            .values({
              householdId,
              userId,
              stage,
              status: 'Kept',
              wasWatchlisted: stage === 'watchlist',
              brandName: obj.brandName.trim(),
              name: obj.name.trim(),
              shortName: obj.shortName.trim() || obj.name.trim().slice(0, 40),
              category: obj.category,
              layer: obj.layer,
              color: obj.color.trim(),
              sizeLabel: obj.sizeLabel.trim(),
              weatherMode: obj.weatherMode,
              priceCents: obj.priceCents,
              originalPriceCents: obj.originalPriceCents,
              currency: obj.currency.toUpperCase(),
              productUrl,
              notes: '',
              styleTags: computedStyleTags,
            })
            .returning();

          if (matchedScenarios.length) {
            await tx.insert(itemScenarios).values(
              matchedScenarios.map((s) => ({ itemId: row.id, scenarioId: s.id })),
            );
          }

          if (photoMediaId) {
            await tx
              .update(mediaAssets)
              .set({
                entityType: 'item',
                entityId: row.id,
                userId,
                isPrimary: true,
                sortOrder: 0,
              })
              .where(and(eq(mediaAssets.id, photoMediaId), eq(mediaAssets.householdId, householdId)));
          }

          if (obj.needsClarification || dedupe.action === 'ask_user') {
            await tx.insert(activityLog).values({
              householdId,
              userId,
              kind: 'question',
              status: 'open',
              title: `Confirm details for ${row.name}`,
              body:
                obj.needsClarification ||
                'This item looks similar to an existing wardrobe piece. Should we keep both or merge?',
              itemId: row.id,
              jobName: 'easy_intake',
              triggerSource: 'agent',
              payload: { dedupe },
            });
          }
          return row;
        });

        // If added via link without a user-uploaded photo, download the page's product image into private R2
        if (!photoMediaId && pageHint.imageUrl) {
          await downloadProductImageToR2({
            imageUrl: pageHint.imageUrl,
            refererUrl: productUrl,
            householdId,
            userId,
            itemId: created.id,
            isPrimary: true,
          });
        }
        // Dec 27 (his ask): every added item gets one clean single-item photo for its collages, catalog first.
        await queueCleanPhoto(householdId, userId, created.id, pageHint.imageUrls ?? []);
        if (created.stage === 'owned') await noteOwnedBrands(householdId, userId, [{ brand: created.brandName, category: created.category }]);

        // C/D.1: Log each AI-filled intake field as its own output for correction & invented-value rate
        const sourceText = `${rawInput}\n${pageHint.snippet}`.toLowerCase();
        const sourceHasPrice = pageHint.priceCents !== null || /\$\s*\d|price:\s*\d|\b\d+\.\d{2}\b/i.test(sourceText);
        const sourceHasSize =
          Boolean(prefilledSavedSize) ||
          Boolean(formatSavedSizes(ctx.user.sizes)) ||
          /\bsize\b|\b(xs|xl|xxl|xxs|small|medium|large)\b|\b\d{1,2}\s?(?:t|y|m|w|l)\b/i.test(sourceText);
        const pBand = priceBand(created.priceCents);
        const fieldEntries: { name: string; value: string | number | null; sourceHadValue?: boolean }[] = [
          { name: 'brand', value: created.brandName || null },
          { name: 'category', value: created.category },
          { name: 'layer', value: created.layer },
          { name: 'color', value: created.color || null },
          { name: 'size', value: created.sizeLabel || null, sourceHadValue: sourceHasSize },
          { name: 'price', value: created.priceCents, sourceHadValue: sourceHasPrice },
          { name: 'weather', value: created.weatherMode },
        ];
        for (const f of fieldEntries) {
          if (f.value === null || f.value === '') continue;
          await recordAiOutput({
            runId: parsed.aiRunId,
            householdId,
            userId,
            job: 'easy_intake',
            kind: 'intake_field',
            itemId: created.id,
            source: 'intake',
            fieldName: f.name,
            sourceHadValue: f.sourceHadValue ?? null,
            aiValue: { field: f.name, value: f.value },
            occasion: matchedScenarios[0]?.name ?? null,
            category: created.category,
            layer: created.layer,
            brand: created.brandName || null,
            priceBand: pBand,
            weather: created.weatherMode,
            patternType: inferPatternType(`${created.name} ${created.color}`),
          });
        }

        // Auto-generate 2 outfits when an item enters the watchlist via Easy Add
        if (stage === 'watchlist') {
          await enqueueWatchlistJudge({
            householdId,
            userId,
            itemId: created.id,
            itemName: created.name,
            inputHash: watchlistInputHash({
              priceCents: created.priceCents,
              currency: created.currency,
              category: created.category,
              layer: created.layer,
              color: created.color,
              scenarioIds: matchedScenarios.map((s) => s.id),
            }),
            trigger: 'auto',
          });
        }

        const aiFilledFields = computeAiFilledFields(
          obj,
          matchedScenarios.map((s) => s.id),
        );

        await markRunStatus(runId, 'succeeded', {
          body: `Added "${created.name}" to ${stage}.`,
          itemId: created.id,
          inputTokens: parsed.inputTokens,
          outputTokens: parsed.outputTokens,
          payload: {
            parsed: obj,
            itemId: created.id,
            aiFilledFields,
            needsClarification: obj.needsClarification ?? null,
          },
        });
        return {
          action: 'created',
          itemId: created.id,
          aiFilledFields,
          needsClarification: obj.needsClarification ?? null,
        };
      });

      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 2. Build Outfits (Job 1) with deterministic preflightCandidates gate
// ───────────────────────────────────────────────────────────────────────────

/** Queue a durable classic try-on for each newly created, still-visible outfit. */
/** Piece kind by item id, for checking picks and None kinds on candidates. */
function kindOfItem(all:{id:string;category:string;layer:string}[]){const m=new Map(all.map(i=>[i.id,pieceKind(i.category,i.layer)]));return (id:string)=>m.get(id);}

async function autoTryonEvents(parentRunId:string,householdId:string,userId:string) {
  const db=getDb();
  const [parent]=await db.select({payload:activityLog.payload,status:activityLog.status}).from(activityLog).where(and(eq(activityLog.id,parentRunId),eq(activityLog.householdId,householdId),eq(activityLog.userId,userId))).limit(1);
  const payload=parent?.payload as {autoTryon?:boolean;createdOutfitIds?:string[];wearKinds?:WearKinds}|undefined;
  if(!payload?.autoTryon||!['succeeded','partial'].includes(parent?.status??'')||!payload.createdOutfitIds?.length)return [];
  const rows=await db.select({id:outfits.id,isLocked:outfits.isLocked,isRejected:outfits.isRejected,isRetired:outfits.isRetired}).from(outfits).where(and(eq(outfits.householdId,householdId),eq(outfits.userId,userId),inArray(outfits.id,payload.createdOutfitIds)));
  const events=[];
  for(const row of rows){
    if(row.isLocked||row.isRejected||row.isRetired)continue;
    // Dec 25: styling words from Add outfits ("shirt untucked") become this outfit's wear choice.
    let wear:WearChoice|null=null;
    if(payload.wearKinds&&Object.keys(payload.wearKinds).length){
      const rowsW=await db.select({id:items.id,name:items.name,shortName:items.shortName,category:items.category,layer:items.layer,styleTags:items.styleTags}).from(outfitItems).innerJoin(items,eq(items.id,outfitItems.itemId)).where(eq(outfitItems.outfitId,row.id));
      const w=wearFromKinds(rowsW.map(p=>({id:p.id,name:p.name,shortName:p.shortName,category:p.category,layer:p.layer,wearTraits:(p.styleTags??null) as WearItem['wearTraits']})),payload.wearKinds);
      if(hasWearChoice(w))wear=w;
    }
    const hex=createHash('sha256').update('auto-tryon:'+parentRunId+':'+row.id).digest('hex');
    const id=[hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'8'+hex.slice(17,20),hex.slice(20,32)].join('-');
    const [existing]=await db.select({id:activityLog.id}).from(activityLog).where(and(eq(activityLog.householdId,householdId),eq(activityLog.userId,userId),eq(activityLog.outfitId,row.id),eq(activityLog.jobName,'generate_tryon'),inArray(activityLog.status,['queued','running']))).limit(1);
    if(existing&&existing.id!==id)continue;
    await db.insert(activityLog).values({id,householdId,userId,kind:'agent_run',status:'queued',title:'Generate AI try-on',jobName:'generate_tryon',triggerSource:'auto',outfitId:row.id,payload:{parentRunId,tryonMode:'classic',...(wear?{wear}:{})}}).onConflictDoNothing({target:activityLog.id});
    events.push({id,name:'wardrobe/tryon.generate' as const,data:{runId:id,householdId,userId,outfitId:row.id,trigger:'auto',tryonMode:'classic',...(wear?{wear}:{})}});
  }
  return events;
}

export const buildOutfitsJob = inngest.createFunction(
  { id: 'build-outfits', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('build_outfits') },
  { event: 'wardrobe/outfits.build' },
  async ({ event, step }) => {
    const {
      runId,
      householdId,
      userId,
      scenarioId,
      weather = null,
      anchorItemId = null,
      keepItemIds = [],
      skipKinds = [],
      count = null,
      note = '',
      inspired = false,
      preferUnused = false,
      withoutIds = [],
      allowOnceId = null,
      // REMOVE WITH OUTFIT_COMPARE_MODELS
      outfitMode: eventOutfitMode,
      outfitCompareCapHit = false,
    } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      scenarioId?: string | null;
      weather?: 'Hot' | 'Cold' | null;
      anchorItemId?: string | null;
      keepItemIds?: string[] | null;
      skipKinds?: SkipKind[] | null;
      count?: number | null;
      note?: string;
      inspired?: boolean;
      preferUnused?: boolean;
      // Dec 30 short sheet: "Make N more without the X" and "Allow the X once more" (this run only).
      withoutIds?: string[] | null;
      allowOnceId?: string | null;
      // REMOVE WITH OUTFIT_COMPARE_MODELS
      outfitMode?: OutfitExecutionMode;
      outfitCompareCapHit?: boolean;
    };

    // Dec 25 (Add outfits): every outfit keeps the anchor and the picked items; None kinds stay out.
    const requiredIds = [...new Set([anchorItemId, ...(keepItemIds ?? [])].filter((x): x is string => !!x))];
    const skips = (skipKinds ?? []) as SkipKind[];
    const skippedKinds = skippedPieceKinds(skips);
    const allowNoShoes = skips.includes('shoes');
    try {
      // REMOVE WITH OUTFIT_COMPARE_MODELS
      const isCompareMode = eventOutfitMode === 'compare';
      const claimed = await step.run('mark-running', () =>
        claimQueuedRun(runId, householdId, userId, 'build_outfits', isCompareMode ? 'compare' : getModelName('style')),
      );
      if (!claimed) return { skipped: 'Task no longer queued' };

      // REMOVE WITH OUTFIT_COMPARE_MODELS
      if (isCompareMode) {
        const compareGroupId = runId;
        const compareModels = getOutfitCompareModels();
        const triggerSource: AiTrigger = (event.data as { trigger?: AiTrigger }).trigger ?? 'user';

        const prep = await step.run('prepare-compare-plan', async () => {
          const ctx = await loadWardrobeContext(householdId, userId);
          const targetScenarios = ctx.scenarios.filter((s) => s.isActive && (!scenarioId || s.id === scenarioId));
          if (!targetScenarios.length) {
            throw new Error('No active scenarios available to build outfits.');
          }
          const ownedEligible = ctx.guardItems.filter(
            (i) => i.stage === 'owned' && !i.isRejected && (i.status === '' || i.status === 'Kept'),
          );
          if (!ownedEligible.length) {
            throw new Error('No confirmed wardrobe pieces are available. Add and confirm pieces before generating outfits.');
          }
          const rollout = await resolveJobRollout({
            householdId,
            userId,
            job: 'build_outfits',
            defaultPromptVersion: PROMPT_VERSIONS.build_outfits,
            defaultModel: getModelName('style'),
            seedKey: runId,
          });
          const p = buildOutfitPromptByVersion(
            rollout.promptVersion,
            {
              guardItems: withExplicitAnchorOccasion(ctx.guardItems, requiredIds, scenarioId),
              shortNameById: new Map(ctx.items.map((i) => [i.id, i.shortName])),
              guardOutfits: ctx.guardOutfits,
              scenarios: ctx.scenarios,
              targetScenarioId: scenarioId ?? null,
              weather,
              anchorItemId,
              note: note?.trim() || null,
              repeatCapOverall: ctx.user.repeatCapOverall,
              repeatExemptCats: ctx.user.repeatExemptCats,
              policies: ctx.policies,
              ...(await generateExtras(householdId, userId, ctx.user.profile, { inspired, preferUnused })),
            },
            {
              perScenario: scenarioId ? 5 : 3,
              count: count ?? undefined,
              weather,
              anchorItemId,
              keepItemIds: requiredIds.filter((id) => id !== anchorItemId),
              skipKinds: skips,
              note: note?.trim() || null,
            },
          );
          if (!p.requested) {
            const msg = p.anchorBlockedReason || 'Every occasion already has its target number of looks.';
            await markRunStatus(runId, 'partial', {
              body: msg,
              modelName: 'compare',
              payload: { createdOutfitIds: [], rejectedCount: 0, outfitMode: 'compare', ...(anchorItemId ? { anchorItemId } : {}) },
            });
            return { skipped: true as const, promptVersion: rollout.promptVersion, requested: 0, anchorBlockedReason: p.anchorBlockedReason ?? null };
          }
          return {
            skipped: false as const,
            promptVersion: rollout.promptVersion,
            requested: p.requested,
            anchorBlockedReason: p.anchorBlockedReason ?? null,
          };
        });

        if (prep.skipped) return { createdCount: 0, rejectedCount: 0 };

        const runOneModel = async (slot: OutfitModelSlot, modelName: string) => {
          const ctx = await loadWardrobeContext(householdId, userId);
          const itemLookup = new Map(ctx.items.map((i) => [i.id, i]));
          const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));
          const caps = {
            overall: ctx.user.repeatCapOverall,
            perScenario: Object.fromEntries(ctx.scenarios.map((s) => [s.id, s.repeatCap])),
            exemptCategories: ctx.user.repeatExemptCats,
          };
          const p = buildOutfitPromptByVersion(
            prep.promptVersion,
            {
              guardItems: withExplicitAnchorOccasion(ctx.guardItems, requiredIds, scenarioId),
              shortNameById: new Map(ctx.items.map((i) => [i.id, i.shortName])),
              guardOutfits: ctx.guardOutfits,
              scenarios: ctx.scenarios,
              targetScenarioId: scenarioId ?? null,
              weather,
              anchorItemId,
              note: note?.trim() || null,
              repeatCapOverall: ctx.user.repeatCapOverall,
              repeatExemptCats: ctx.user.repeatExemptCats,
              policies: ctx.policies,
              ...(await generateExtras(householdId, userId, ctx.user.profile, { inspired, preferUnused })),
            },
            {
              perScenario: scenarioId ? 5 : 3,
              count: count ?? undefined,
              weather,
              anchorItemId,
              keepItemIds: requiredIds.filter((id) => id !== anchorItemId),
              skipKinds: skips,
              note: note?.trim() || null,
            },
          );
          const baseSnap = {
            outfitMode: 'compare' as const,
            compareGroupId,
            modelSlot: slot,
            targetScenarioId: scenarioId ?? null,
            weather,
            anchorItemId,
            count,
            note: note?.trim() || null,
            scenarios: ctx.scenarios
              .filter((s) => s.isActive)
              .map((s) => ({ id: s.id, name: s.name, slug: s.slug, weatherBand: s.weatherBand, repeatCap: s.repeatCap, targetOutfits: s.targetOutfits })),
            policies: ctx.policies.slice(0, 40).map((pl) => ({ kind: pl.kind, statement: pl.statement })),
            catalogCount: ctx.guardItems.filter((i) => i.stage === 'owned').length,
            guardItems: ctx.guardItems.filter((i) => i.stage === 'owned' && !i.isRejected).slice(0, 120),
          };

          const t0 = Date.now();
          try {
            const gen = await generateCompareJson({ model: modelName, schema: p.schema, system: p.system, prompt: p.prompt });
            const latencyMs = Date.now() - t0;
            let totalIn = logTokens(gen.usage).inputTokens;
            let totalOut = logTokens(gen.usage).outputTokens;

            const rawCandidates = p.decode(gen.object as never);
            const anchorFiltered = rawCandidates.filter((c) => candidateFitsPicks(c.items, requiredIds, skippedKinds, kindOfItem(ctx.items)));
            const droppedForMissingAnchor = rawCandidates.length - anchorFiltered.length;

            const noteCatalog = ctx.items
              .filter((it) => it.stage === 'owned' && !it.isRejected && it.status === 'Kept')
              .map((it) => ({
                id: it.id,
                name: it.name,
                shortName: it.shortName,
                brandName: it.brandName,
                category: it.category,
                layer: it.layer,
                color: it.color,
                notes: it.notes,
              }));
            const noteConstraints = extractCheckableNoteConstraints(note, noteCatalog);
            const hasCheckableNote = noteConstraints.mustIncludeAll.length > 0 || noteConstraints.excludedIds.size > 0;

            let candidateMeta = hasCheckableNote
              ? anchorFiltered.filter((c) => candidateMatchesNoteConstraints(c, noteConstraints).ok)
              : anchorFiltered;

            if (hasCheckableNote && candidateMeta.length < p.requested) {
              const itemLabelById = (id: string) => itemLookup.get(id)?.shortName || itemLookup.get(id)?.name || id;
              const mustDesc = noteConstraints.mustIncludeAll
                .map((req) => `"${req.label}" (use one of: ${[...req.itemIds].slice(0, 6).map(itemLabelById).join(', ')})`)
                .join('; ');
              const exclDesc = noteConstraints.excludedIds.size
                ? `Do NOT use: ${[...noteConstraints.excludedIds].slice(0, 8).map(itemLabelById).join(', ')}.`
                : '';
              const retryPrompt = [
                p.prompt,
                `CORRECTION: Your previous outfits missed the required user note ("${note.trim()}").`,
                mustDesc ? `EVERY outfit MUST include: ${mustDesc}.` : '',
                exclDesc,
                `Return ${p.requested} compliant outfits now.`,
              ]
                .filter(Boolean)
                .join('\n\n');
              try {
                const retryGen = await generateCompareJson({ model: modelName, schema: p.schema, system: p.system, prompt: retryPrompt });
                const rt = logTokens(retryGen.usage);
                totalIn += rt.inputTokens;
                totalOut += rt.outputTokens;
                const retryDecoded = p.decode(retryGen.object as never);
                const retryValid = retryDecoded.filter(
                  (c) =>
                    candidateFitsPicks(c.items, requiredIds, skippedKinds, kindOfItem(ctx.items)) &&
                    candidateMatchesNoteConstraints(c, noteConstraints).ok,
                );
                if (retryValid.length > 0) candidateMeta = [...candidateMeta, ...retryValid];
              } catch {
                // Keep first-pass valid candidates if retry fails
              }
            }

            // Gated strictly against existing looks only (never the other model's looks).
            const gate = preflightCandidates(
              withExplicitAnchorOccasion(ctx.guardItems, requiredIds, scenarioId),
              ctx.guardOutfits,
              candidateMeta.map((c) => {
                const band = weather ?? scById.get(c.scenarioId)?.weatherBand;
                return {
                  scenarioId: c.scenarioId,
                  scenarioSlug: scById.get(c.scenarioId)?.slug,
                  weatherMode: band === 'Hot' || band === 'Cold' ? band : 'All',
                  items: c.items,
                };
              }),
              caps,
              undefined,
              { allowNoShoes },
            );

            const rejectedCount = gate.rejected.length + droppedForMissingAnchor;
            const aiRunId = await recordAiRun({
              job: 'build_outfits',
              householdId,
              userId,
              trigger: triggerSource,
              model: modelName,
              promptVersion: p.version,
              usage: gen.usage,
              costUsd: gen.costUsd,
              latencyMs,
              status: 'ok',
              inputSnapshot: { ...baseSnap, rejectedCount },
            });

            const accepted = gate.accepted.map((acc) => {
              const meta = candidateMeta[acc.index];
              const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
              for (const e of acc.outfit.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
              return {
                model: modelName,
                aiRunId,
                items: [...uniqueEdges.values()],
                payload: {
                  scenarioId: acc.outfit.scenarioId,
                  name: meta?.name?.trim() || '',
                },
              };
            });

            return {
              ok: true as const,
              slot,
              model: modelName,
              aiRunId,
              inputTokens: totalIn,
              outputTokens: totalOut,
              costUsd: gen.costUsd,
              rejectedCount,
              rejectedReasons: gate.rejected.flatMap((r) => r.reasons),
              accepted,
            };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const aiRunId = await recordAiRun({
              job: 'build_outfits',
              householdId,
              userId,
              trigger: triggerSource,
              model: modelName,
              promptVersion: p.version,
              usage: emptyUsage(),
              costUsd: 0,
              latencyMs: Date.now() - t0,
              status: 'failed',
              error: msg.slice(0, 500),
              inputSnapshot: baseSnap,
            });
            return {
              ok: false as const,
              slot,
              model: modelName,
              aiRunId,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              rejectedCount: 0,
              rejectedReasons: [] as string[],
              accepted: [] as {
                model: string;
                aiRunId: string | null;
                items: { itemId: string; role: Role }[];
                payload: { scenarioId: string; name: string };
              }[],
            };
          }
        };

        // Two separate Inngest steps in parallel so one slow/failed call never blocks the other.
        const [resA, resB] = await Promise.all([
          step.run('generate-model-a', () => runOneModel('A', compareModels.A)),
          step.run('generate-model-b', () => runOneModel('B', compareModels.B)),
        ]);

        const compareResult=await step.run('merge-and-save-compare-outfits', async () => {
          const merged = mergeAndDedupeCompareLooks(resA.accepted, resB.accepted);
          const shuffled = seededShuffle(merged, compareGroupId);
          const insertedIds: string[] = [];

          if (shuffled.length > 0) {
            const ctx = await loadWardrobeContext(householdId, userId);
            const itemLookup = new Map(ctx.items.map((i) => [i.id, i]));
            const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));
            const startNumber = await allocateOutfitNumbers(userId, shuffled.length);
            const db = getDb();

            let offset = 0;
            for (const entry of shuffled) {
              const outfitNum = startNumber + offset++;
              const itemsForLook = entry.items ?? [];
              const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
              for (const e of itemsForLook) uniqueEdges.set(`${e.role}:${e.itemId}`, { itemId: e.itemId, role: e.role as Role });

              const [created] = await db
                .insert(outfits)
                .values({
                  householdId,
                  userId,
                  scenarioId: entry.payload.scenarioId,
                  outfitNumber: outfitNum,
                  name: clampOutfitName(entry.payload.name || `AI Look #${outfitNum}`),
                  lastUpdatedBy: 'AI',
                })
                .returning();

              await db.insert(outfitItems).values(
                [...uniqueEdges.values()].map((e) => ({
                  outfitId: created.id,
                  itemId: e.itemId,
                  role: e.role,
                })),
              );
              insertedIds.push(created.id);

              const sc = scById.get(entry.payload.scenarioId);
              const baseModes = new Set(
                [...uniqueEdges.values()]
                  .filter((e) => e.role === 'base')
                  .map((e) => itemLookup.get(e.itemId)?.weatherMode)
                  .filter((w): w is 'Hot' | 'Cold' => w === 'Hot' || w === 'Cold'),
              );
              const lookItems = [...uniqueEdges.values()]
                .map((e) => itemLookup.get(e.itemId))
                .filter((x): x is NonNullable<typeof x> => Boolean(x));
              const leadItem = lookItems[0];
              const maxPriceCents = lookItems.reduce<number | null>((acc, it) => {
                if (it.priceCents === null) return acc;
                return acc === null ? it.priceCents : Math.max(acc, it.priceCents);
              }, null);

              await recordAiOutput({
                runId: entry.aiRunId,
                householdId,
                userId,
                job: 'build_outfits',
                kind: 'look',
                outfitId: created.id,
                anchorItemId,
                source: 'build_outfits',
                checkFlags: entry.checkFlags,
                aiValue: {
                  name: created.name,
                  items: [...uniqueEdges.values()],
                  compareGroupId,
                  modelSlot: entry.slot,
                },
                occasion: sc?.name ?? null,
                weather: weather ?? (baseModes.size === 1 ? [...baseModes][0] : 'All'),
                category: leadItem?.category ?? null,
                layer: leadItem?.layer ?? null,
                priceBand: priceBand(maxPriceCents),
                patternType: lookItems.some((it) => inferPatternType(`${it.name} ${it.color} ${it.notes}`) === 'print')
                  ? 'print'
                  : 'plain',
              });
            }
          }

          const totalIn = resA.inputTokens + resB.inputTokens;
          const totalOut = resA.outputTokens + resB.outputTokens;
          const totalFiltered = resA.rejectedCount + resB.rejectedCount;
          const bodyMsg = insertedIds.length > 0
            ? `Created ${insertedIds.length} outfits.`
            : 'No new outfits could be created within your rules.';

          await markRunStatus(runId, insertedIds.length > 0 ? 'succeeded' : 'partial', {
            body: bodyMsg,
            modelName: 'compare',
            inputTokens: totalIn,
            outputTokens: totalOut,
            payload: {
              createdOutfitIds: insertedIds,
              createdCount: insertedIds.length,
              requestedCount: prep.requested * 2,
              rejectedCount: totalFiltered,
              outfitMode: 'compare',
              compareGroupId,
              ...(anchorItemId ? { anchorItemId } : {}),
              ...(weather ? { weather } : {}),
              ...(count ? { count } : {}),
            },
          });

          return { createdCount: insertedIds.length, rejectedCount: totalFiltered };
        });
        const events=await step.run('queue-auto-tryons',()=>autoTryonEvents(runId,householdId,userId));
        if(events.length)await step.sendEvent('dispatch-auto-tryons',events);
        return compareResult;
      }

      const result = await step.run('generate-and-validate-outfits', async () => {
        const loaded = await loadWardrobeContext(householdId, userId);
        // Dec 30 (his words): "For any outfit generation, let's only scope to wardrobe and to buy items", to-buy items
        // "Only on the board". A board item joins only the occasions it's tagged for; one tagged elsewhere sits out of
        // this run (the board warned before Generate) instead of being forced in. Items he left out stay out.
        const groups = groupOccasions(loaded.scenarios);
        const sameOccasion = (a: string, b: string) => groups.some((g) => g.variants.some((v) => v.id === a) && g.variants.some((v) => v.id === b));
        const without = new Set(withoutIds ?? []);
        const fit = boardFit(loaded.guardItems.map((i) => (without.has(i.id) ? { ...i, isRejected: true } : i)), requiredIds.filter((id) => !without.has(id)), scenarioId, sameOccasion);
        const ctx = { ...loaded, guardItems: fit.items };
        const sitOut = [...fit.sitOut, ...requiredIds.filter((id) => without.has(id))];
        const requiredIds2 = fit.keep;
        const anchorItemId2 = anchorItemId && requiredIds2.includes(anchorItemId) ? anchorItemId : null;
        const targetScenarios = ctx.scenarios.filter(
          (s) => s.isActive && (!scenarioId || s.id === scenarioId),
        );
        if (!targetScenarios.length) {
          throw new Error('No active scenarios available to build outfits.');
        }

        const ownedEligible = ctx.guardItems.filter(
          (i) => i.stage === 'owned' && !i.isRejected && (i.status === '' || i.status === 'Kept'),
        );
        if (!ownedEligible.length) throw new Error('No confirmed wardrobe pieces are available. Add and confirm pieces before generating outfits.');
        const itemLookup = new Map(ctx.items.map((i) => [i.id, i]));
        const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));

        const caps = {
          overall: ctx.user.repeatCapOverall,
          perScenario: Object.fromEntries(ctx.scenarios.map((s) => [s.id, s.repeatCap])),
          exemptCategories: ctx.user.repeatExemptCats,
        };
        const rollout = await resolveJobRollout({
          householdId,
          userId,
          job: 'build_outfits',
          defaultPromptVersion: PROMPT_VERSIONS.build_outfits,
          defaultModel: getModelName('style'),
          seedKey: runId,
        });
        // Dec 30 (his words): "remove all the testing toggles where extra outfits were generated for an AB test". Learned
        // taste shapes every Generate (TASTE_PROFILE=0 still turns it off), and the stylist is asked for the number he asked for.
        const tasteArm = resolveTasteRunArm(runId);
        const tasteCtx =
          tasteArm === 'on'
            ? await loadTasteContextForGenerate({
                householdId,
                userId,
                scenarioIds: targetScenarios.map((s) => s.id),
              })
            : null;
        const promptCount = count ?? undefined;
        const extras = await generateExtras(householdId, userId, ctx.user.profile, { inspired, preferUnused });
        const photos = inspired ? [] : await barPhotos(householdId, userId, targetScenarios.map((s) => s.id));
        const p = buildOutfitPromptByVersion(
          rollout.promptVersion,
          {
            guardItems: ctx.guardItems,
            shortNameById: new Map(ctx.items.map((i) => [i.id, i.shortName])),
            guardOutfits: ctx.guardOutfits,
            scenarios: ctx.scenarios,
            targetScenarioId: scenarioId ?? null,
            weather,
            anchorItemId: anchorItemId2,
            note: note?.trim() || null,
            repeatCapOverall: ctx.user.repeatCapOverall,
            repeatExemptCats: ctx.user.repeatExemptCats,
            policies: ctx.policies,
            ...extras,
            ...(tasteCtx
              ? {
                  tasteLines: tasteCtx.promptLines,
                  recentKeptExamples: tasteCtx.recentKept,
                  recentHiddenExamples: tasteCtx.recentHidden,
                }
              : {}),
          },
          {
            perScenario: scenarioId ? 5 : 3,
            count: promptCount,
            weather,
            anchorItemId: anchorItemId2,
            keepItemIds: requiredIds2.filter((id) => id !== anchorItemId2),
            skipKinds: skips,
            note: note?.trim() || null,
            allowOnceId,
          },
        );
        if (!p.requested) {
          const msg = p.anchorBlockedReason || 'Every occasion already has its target number of looks.';
          // Dec 26: name the kept item that blocked Generate, in plain words, with the fix that fits.
          const blocked = p.anchorBlock ? ctx.items.find((it) => it.id === p.anchorBlock!.itemId) : undefined;
          const emptyWhy = p.anchorBlock
            ? explainAnchorBlock(p.anchorBlock, blocked ? blocked.shortName || blocked.name : '', (scenarioId ? scById.get(scenarioId)?.name : undefined) ?? '', weather === 'Hot' || weather === 'Cold' ? weather : null)
            : { text: p.anchorBlockedReason ? msg : 'Every occasion already has its number of outfits. Hide a few or raise the number in Settings.' };
          await markRunStatus(runId, 'partial', {
            body: msg,
            payload: {
              createdOutfitIds: [], rejectedCount: 0, emptyWhy,
              ...(count ? { count, requestedCount: count } : {}),
              ...(p.anchorBlock?.cause === 'cap' ? { shortWhy: { text: emptyWhy.text, itemId: p.anchorBlock.itemId, cause: 'cap' as const } } : {}),
              ...(sitOut.length ? { sitOut } : {}),
              ...(anchorItemId2 ? { anchorItemId: anchorItemId2 } : {}),
            },
          });
          return { createdCount: 0, rejectedCount: 0 };
        }

        const t0 = Date.now();
        const gen = await generateJson({ model: rollout.model, schema: p.schema, system: p.system, prompt: photos.length ? `${p.prompt}\n\nThe ${photos.length} attached photo${photos.length === 1 ? ' is a look' : 's are looks'} they love for these occasions: match their style with the listed items.` : p.prompt, ...(photos.length ? { inlineImages: photos } : {}) });
        const latencyMs = Date.now() - t0;
        const aiRunId = await recordAiRun({
          job: 'build_outfits',
          householdId,
          userId,
          trigger: ((event.data as { trigger?: AiTrigger }).trigger ?? 'user'),
          model: rollout.model,
          promptVersion: p.version,
          usage: gen.usage,
          costUsd: gen.costUsd,
          latencyMs,
          status: 'ok',
          inputSnapshot: {
            targetScenarioId: scenarioId ?? null,
            weather,
            anchorItemId: anchorItemId2,
            count,
            note: note?.trim() || null,
            scenarios: ctx.scenarios.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, slug: s.slug, weatherBand: s.weatherBand, repeatCap: s.repeatCap, targetOutfits: s.targetOutfits })),
            policies: ctx.policies.slice(0, 40).map((pl) => ({ kind: pl.kind, statement: pl.statement })),
            catalogCount: ctx.guardItems.filter((i) => i.stage === 'owned').length,
            guardItems: ctx.guardItems.filter((i) => i.stage === 'owned' && !i.isRejected).slice(0, 120),
          },
        });
        let totalIn = logTokens(gen.usage).inputTokens;
        let totalOut = logTokens(gen.usage).outputTokens;
        const rawCandidates = p.decode(gen.object as never);
        const anchorFiltered = rawCandidates.filter((c) => candidateFitsPicks(c.items, requiredIds2, skippedKinds, kindOfItem(ctx.items)));
        const droppedForMissingAnchor = rawCandidates.length - anchorFiltered.length;

        // Enforce checkable user note constraints (e.g. "Pair it with dark denim", "No sneakers", easy-off layers)
        const noteCatalog = ctx.items
          .filter((it) => it.stage === 'owned' && !it.isRejected && it.status === 'Kept')
          .map((it) => ({
            id: it.id,
            name: it.name,
            shortName: it.shortName,
            brandName: it.brandName,
            category: it.category,
            layer: it.layer,
            color: it.color,
            notes: it.notes,
          }));
        const noteConstraints = extractCheckableNoteConstraints(note, noteCatalog);
        const hasCheckableNote =
          noteConstraints.mustIncludeAll.length > 0 || noteConstraints.excludedIds.size > 0;

        let candidateMeta = hasCheckableNote
          ? anchorFiltered.filter((c) => candidateMatchesNoteConstraints(c, noteConstraints).ok)
          : anchorFiltered;

        // If checkable note constraints dropped candidates so we have fewer than requested, run one targeted retry
        if (hasCheckableNote && candidateMeta.length < p.requested) {
          const itemLabelById = (id: string) => itemLookup.get(id)?.shortName || itemLookup.get(id)?.name || id;
          const mustDesc = noteConstraints.mustIncludeAll
            .map((req) => `"${req.label}" (use one of: ${[...req.itemIds].slice(0, 6).map(itemLabelById).join(', ')})`)
            .join('; ');
          const exclDesc = noteConstraints.excludedIds.size
            ? `Do NOT use: ${[...noteConstraints.excludedIds].slice(0, 8).map(itemLabelById).join(', ')}.`
            : '';
          const retryPrompt = [
            p.prompt,
            `CORRECTION: Your previous outfits missed the required user note ("${note.trim()}").`,
            mustDesc ? `EVERY outfit MUST include: ${mustDesc}.` : '',
            exclDesc,
            `Return ${p.requested} compliant outfits now.`,
          ]
            .filter(Boolean)
            .join('\n\n');
          try {
            const retryGen = await generateJson({
              model: rollout.model,
              schema: p.schema,
              system: p.system,
              prompt: retryPrompt,
            });
            const rt = logTokens(retryGen.usage);
            totalIn += rt.inputTokens;
            totalOut += rt.outputTokens;
            const retryDecoded = p.decode(retryGen.object as never);
            const retryValid = retryDecoded.filter(
              (c) =>
                candidateFitsPicks(c.items, requiredIds2, skippedKinds, kindOfItem(ctx.items)) &&
                candidateMatchesNoteConstraints(c, noteConstraints).ok,
            );
            if (retryValid.length > 0) {
              candidateMeta = [...candidateMeta, ...retryValid];
            }
          } catch {
            // Keep first-pass valid candidates if retry fails
          }
        }

        // Deterministic gate
        const gateCandidates: GuardOutfit[] = candidateMeta.map((c) => {
          const band = weather ?? scById.get(c.scenarioId)?.weatherBand;
          return {
            scenarioId: c.scenarioId,
            scenarioSlug: scById.get(c.scenarioId)?.slug,
            weatherMode: band === 'Hot' || band === 'Cold' ? band : 'All',
            items: c.items,
          };
        });
        const gate = preflightCandidates(
          ctx.guardItems,
          ctx.guardOutfits,
          gateCandidates,
          caps,
          undefined,
          { allowNoShoes, ...(allowOnceId ? { allowOnce: allowOnceId } : {}) },
        );

        const tasteItemMap = new Map<string, TasteItemInput>(
          ctx.items.map((it) => [
            it.id,
            {
              id: it.id,
              name: it.name,
              shortName: it.shortName,
              category: it.category,
              layer: it.layer,
              color: it.color,
              notes: it.notes,
              styleTags: (it.styleTags as Partial<ItemStyleTags> | null) ?? null,
            },
          ]),
        );
        const targetCount = count ?? p.requested;
        const reranked =
          tasteArm === 'on' && tasteCtx && gate.accepted.length > 0
            ? rerankAndSelectOutfits(
                gate.accepted.map((acc) => ({
                  ...acc,
                  items: acc.outfit.items,
                  scenarioId: acc.outfit.scenarioId,
                })),
                targetCount,
                tasteItemMap,
                tasteCtx.allLines,
                {
                  scenarioSlug: scenarioId ? scById.get(scenarioId)?.slug : null,
                  weather,
                },
              ).selected
            : gate.accepted.map((acc) => ({ candidate: { ...acc, items: acc.outfit.items, scenarioId: acc.outfit.scenarioId }, score: 0, explore: false }));

        const insertedIds: string[] = [];
        if (reranked.length > 0) {
          const startNumber = await allocateOutfitNumbers(userId, reranked.length);
          const db = getDb();
          let offset = 0;
          for (const entry of reranked) {
            const acc = entry.candidate;
            const meta = candidateMeta[acc.index];
            const outfitNum = startNumber + offset++;
            const [created] = await db
              .insert(outfits)
              .values({
                householdId,
                userId,
                scenarioId: acc.outfit.scenarioId,
                outfitNumber: outfitNum,
                name: clampOutfitName(meta?.name?.trim() || `AI Look #${outfitNum}`),
                lastUpdatedBy: 'AI',
              })
              .returning();

            const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
            for (const e of acc.outfit.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
            await db.insert(outfitItems).values(
              [...uniqueEdges.values()].map((e) => ({
                outfitId: created.id,
                itemId: e.itemId,
                role: e.role,
              })),
            );
            insertedIds.push(created.id);

            const sc = scById.get(acc.outfit.scenarioId);
            const baseModes = new Set(
              [...uniqueEdges.values()]
                .filter((e) => e.role === 'base')
                .map((e) => itemLookup.get(e.itemId)?.weatherMode)
                .filter((w): w is 'Hot' | 'Cold' => w === 'Hot' || w === 'Cold'),
            );
            const lookItems = [...uniqueEdges.values()].map((e) => itemLookup.get(e.itemId)).filter((x): x is NonNullable<typeof x> => Boolean(x));
            const leadItem = lookItems[0];
            const maxPriceCents = lookItems.reduce<number | null>((acc, it) => {
              if (it.priceCents === null) return acc;
              return acc === null ? it.priceCents : Math.max(acc, it.priceCents);
            }, null);
            await recordAiOutput({
              runId: aiRunId,
              householdId,
              userId,
              job: 'build_outfits',
              kind: 'look',
              outfitId: created.id,
              anchorItemId: anchorItemId2,
              source: 'build_outfits',
              aiValue: {
                name: created.name,
                items: [...uniqueEdges.values()],
                tasteProfile: tasteArm,
                ...(entry.explore ? { explore: true } : {}),
              },
              occasion: sc?.name ?? null,
              weather: weather ?? (baseModes.size === 1 ? [...baseModes][0] : 'All'),
              category: leadItem?.category ?? null,
              layer: leadItem?.layer ?? null,
              priceBand: priceBand(maxPriceCents),
              patternType: lookItems.some((it) => inferPatternType(`${it.name} ${it.color} ${it.notes}`) === 'print') ? 'print' : 'plain',
            });
          }
        }

        const totalFiltered = gate.rejected.length + droppedForMissingAnchor;
        const requestedCount = p.requested;
        const baseBodyMsg = formatBuildOutfitsDoneMessage({
          createdCount: insertedIds.length,
          requestedCount,
          rejectedReasons: gate.rejected.flatMap((r) => r.reasons),
          anchorItemId: anchorItemId2,
          anchorBlockedReason: p.anchorBlockedReason,
        });
        // REMOVE WITH OUTFIT_COMPARE_MODELS
        const bodyMsg = outfitCompareCapHit
          ? `${baseBodyMsg} Daily compare cap reached; ran classic mode.`
          : baseBodyMsg;

        // Dec 26: when nothing was made, say why in one plain line and keep the closest outfit to offer.
        const emptyExtras = insertedIds.length === 0 ? (() => {
          const emptyItems = ctx.items.map((it) => ({ id: it.id, label: it.shortName || it.name, weatherMode: it.weatherMode }));
          const occasion = (scenarioId ? scById.get(scenarioId)?.name : undefined) ?? '';
          const blockedLabel = p.anchorBlock ? emptyItems.find((i) => i.id === p.anchorBlock!.itemId)?.label ?? '' : '';
          const why = p.anchorBlock
            ? explainAnchorBlock(p.anchorBlock, blockedLabel, occasion, weather === 'Hot' || weather === 'Cold' ? weather : null)
            : p.anchorBlockedReason
            ? { text: p.anchorBlockedReason }
            : explainEmpty({ rejectedReasons: gate.rejected.map((r) => r.reasons), items: emptyItems, occasion, weather: weather === 'Hot' || weather === 'Cold' ? weather : null, requiredIds: requiredIds2 });
          const closest = closestOutfit({ candidates: gateCandidates, rejected: gate.rejected, items: emptyItems, occasion: occasion || (gateCandidates[0] ? scById.get(gateCandidates[0].scenarioId)?.name ?? '' : '') });
          return { emptyWhy: why, ...(closest ? { closest } : {}) };
        })() : {};
        // Dec 30 (his words): "We need a better experience for fell Short". Any run that made fewer than he asked for
        // names the rule that stopped the rest, the item it was about, and keeps the closest outfit to offer.
        const shortExtras = insertedIds.length < p.requested ? (() => {
          const shortItems = ctx.items.map((it) => ({ id: it.id, label: it.shortName || it.name, weatherMode: it.weatherMode }));
          const occLabel = (id?: string | null) => (id ? groups.find((g) => g.variants.some((v) => v.id === id))?.label : undefined) ?? '';
          const occasion = occLabel(scenarioId ?? gateCandidates[0]?.scenarioId);
          const shortWhy = explainShort({ made: insertedIds.length, asked: p.requested, rejectedReasons: gate.rejected.map((r) => r.reasons), items: shortItems, occasion });
          const closest = 'closest' in emptyExtras ? undefined : closestOutfit({ candidates: gateCandidates, rejected: gate.rejected, items: shortItems, occasion });
          return { ...(shortWhy ? { shortWhy } : {}), ...(closest ? { closest } : {}) };
        })() : {};

        const bar = insertedIds.length ? await scoreAgainstBar({
          householdId, userId, ids: insertedIds, photos, notes: extras.inspirations,
          outfitsById: new Map(reranked.map((e, i) => [insertedIds[i], e.candidate.outfit])),
          ctx, scById, trigger: ((event.data as { trigger?: AiTrigger }).trigger ?? 'user'),
        }) : null;
        await markRunStatus(runId, insertedIds.length > 0 ? 'succeeded' : 'partial', {
          body: bodyMsg,
          inputTokens: totalIn,
          outputTokens: totalOut,
          payload: {
            ...(bar && Object.keys(bar.scores).length ? { barScores: bar.scores, ...(bar.retired.length ? { barRetired: bar.retired } : {}) } : {}),
            createdOutfitIds: insertedIds,
            createdCount: insertedIds.length,
            requestedCount,
            rejectedCount: totalFiltered,
            ...(anchorItemId2 ? { anchorItemId: anchorItemId2 } : {}),
            ...(weather ? { weather } : {}),
            ...(count ? { count } : {}),
            ...emptyExtras,
            ...shortExtras,
            ...(sitOut.length ? { sitOut } : {}),
            ...(withoutIds?.length ? { withoutIds } : {}),
            ...(allowOnceId ? { allowOnceId } : {}),
          },
        });

        return { createdCount: insertedIds.length, rejectedCount: totalFiltered };
      });

      const events=await step.run('queue-auto-tryons',()=>autoTryonEvents(runId,householdId,userId));
      if(events.length)await step.sendEvent('dispatch-auto-tryons',events);
      return result;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 3. Watchlist: generate 2 best outfits (no AI verdict, no gaps)
// ───────────────────────────────────────────────────────────────────────────

export const judgeWatchlistJob = inngest.createFunction(
  { id: 'judge-watchlist-item', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('judge_watchlist') },
  { event: 'wardrobe/watchlist.judge' },
  async ({ event, step }) => {
    const { runId, householdId, userId, itemId, scenarioId = null } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      itemId: string;
      scenarioId?: string | null;
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'judge_watchlist', getModelName('style')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const outcome = await step.run('generate-watchlist-outfits', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const target = ctx.items.find((i) => i.id === itemId);
        if (!target) throw new Error('Watchlist item not found');

        const scById = new Map(ctx.scenarios.map((s) => [s.id, s]));
        const db = getDb();

        // Check active must policies first (e.g. pullover warm layer when layers must come off easily)
        const policyBlockReason = findMustPolicyConflict(target, ctx.policies);
        if (policyBlockReason) {
          await db
            .update(items)
            .set({
              reason: policyBlockReason,
              lastCheckedOn: new Date().toISOString().slice(0, 10),
              updatedAt: new Date(),
            })
            .where(eq(items.id, target.id));

          await markRunStatus(runId, 'succeeded', {
            body: policyBlockReason,
            itemId: target.id,
            payload: { createdOutfitIds: [], blockedByPolicy: policyBlockReason, ...(scenarioId ? { scenarioId } : {}) },
          });
          return { createdCount: 0, blockedByPolicy: policyBlockReason };
        }

        const ownedItems = ctx.items
          .filter((i) => i.stage === 'owned' && !i.isRejected && i.status === 'Kept')
          .map((i) => ({
            id: i.id,
            name: i.shortName || i.name,
            category: i.category,
            layer: i.layer,
            color: i.color,
            weather: i.weatherMode,
            scenarios: ctx.scByItem.get(i.id) ?? [],
          }));

        const targetGuard = ctx.guardItems.find((i) => i.id === itemId);
        const rollout = await resolveJobRollout({
          householdId,
          userId,
          job: 'judge_watchlist',
          defaultPromptVersion: PROMPT_VERSIONS.judge_watchlist,
          defaultModel: getModelName('style'),
          seedKey: runId,
        });
        const watchlistInput = {
          target: {
            id: target.id,
            brandName: target.brandName,
            name: target.name,
            category: target.category,
            layer: target.layer,
            color: target.color,
            priceCents: target.priceCents,
            currency: target.currency,
            weatherMode: target.weatherMode,
            scenarioIds: targetGuard?.scenarioIds ?? [],
          },
          owned: ownedItems,
          policies: [
            ...ctx.policies,
            ...(Array.isArray(ctx.user.budgetRules) ? (ctx.user.budgetRules as unknown[]).map((b) => ({ kind: 'budget', statement: typeof b === 'string' ? b : JSON.stringify(b) })) : []),
          ],
          scenarios: ctx.scenarios.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
          scenarioId,
        };
        const p = buildWatchlistPromptByVersion(rollout.promptVersion, watchlistInput);
        const t0 = Date.now();
        const judged = await generateJson({ model: rollout.model, temperature: 0, schema: WatchlistJudgmentSchemaV2, system: p.system, prompt: p.prompt });
        const latencyMs = Date.now() - t0;
        const aiRunId = await recordAiRun({
          job: 'judge_watchlist',
          householdId,
          userId,
          trigger: ((event.data as { trigger?: AiTrigger }).trigger ?? 'auto'),
          model: rollout.model,
          promptVersion: rollout.promptVersion,
          usage: judged.usage,
          costUsd: judged.costUsd,
          latencyMs,
          status: 'ok',
          inputSnapshot: {
            target: watchlistInput.target,
            scenarioId,
            owned: watchlistInput.owned.slice(0, 120),
            scenarios: watchlistInput.scenarios,
            policies: watchlistInput.policies.slice(0, 30),
          },
        });
        const tentative = judged.object.looks.slice(0, 2).map((l) => {
          const d = decodeWatchlistLook(l, p);
          return { scenarioId: d.scenarioId, name: d.name, items: d.items as { itemId: string; role: Role }[] };
        });
        const usageTokens = logTokens(judged.usage);

        const caps = {
          overall: ctx.user.repeatCapOverall,
          perScenario: Object.fromEntries(ctx.scenarios.map((s) => [s.id, s.repeatCap])),
          exemptCategories: ctx.user.repeatExemptCats,
        };
        // Watchlist looks do NOT count repeat caps and should allow explicit scenario overrides cleanly
        const guardItemsForWatchlist = ctx.guardItems.map((g) =>
          g.id === target.id && scenarioId
            ? { ...g, scenarioIds: [...new Set([...g.scenarioIds, scenarioId])] }
            : g,
        );
        const gate = preflightCandidates(
          guardItemsForWatchlist,
          ctx.guardOutfits,
          tentative.map((o) => {
            const band = scById.get(o.scenarioId)?.weatherBand;
            return {
              scenarioId: o.scenarioId,
              scenarioSlug: scById.get(o.scenarioId)?.slug,
              weatherMode: band === 'Hot' || band === 'Cold' ? band : 'All',
              items: o.items,
            };
          }),
          caps,
          new Set([target.id]),
        );

        // Leave recommendation null (no AI verdict). If 0 looks survived validation, save a concise
        // one-line reason the Shop UI can show in place of outfits; otherwise clear reason.
        const zeroOutfitsReason =
          gate.accepted.length === 0
            ? "Can't style this within your rules: no compatible wardrobe outfits matched its weather and occasions."
            : '';
        await db
          .update(items)
          .set({
            reason: zeroOutfitsReason,
            lastCheckedOn: new Date().toISOString().slice(0, 10),
            updatedAt: new Date(),
          })
          .where(eq(items.id, target.id));

        const pBand = priceBand(target.priceCents);
        const createdIds: string[] = [];
        if (gate.accepted.length) {
          const startNum = await allocateOutfitNumbers(userId, gate.accepted.length);
          let offset = 0;
          for (const acc of gate.accepted) {
            const meta = tentative[acc.index];
            const outfitNum = startNum + offset++;
            const [created] = await db
              .insert(outfits)
              .values({
                householdId,
                userId,
                scenarioId: acc.outfit.scenarioId,
                outfitNumber: outfitNum,
                name: clampOutfitName(meta?.name?.trim() || `Watchlist Look #${outfitNum}`),
                lastUpdatedBy: 'AI',
              })
              .returning();

            const uniqueEdges = new Map<string, { itemId: string; role: Role }>();
            for (const e of acc.outfit.items) uniqueEdges.set(`${e.role}:${e.itemId}`, e);
            await db.insert(outfitItems).values(
              [...uniqueEdges.values()].map((e) => ({
                outfitId: created.id,
                itemId: e.itemId,
                role: e.role,
              })),
            );
            createdIds.push(created.id);

            await recordAiOutput({
              runId: aiRunId,
              householdId,
              userId,
              job: 'judge_watchlist',
              kind: 'look',
              outfitId: created.id,
              anchorItemId: target.id,
              source: 'watchlist_judge',
              aiValue: { name: created.name, items: [...uniqueEdges.values()] },
              occasion: scById.get(acc.outfit.scenarioId)?.name ?? null,
              weather: target.weatherMode,
              category: target.category,
              layer: target.layer,
              brand: target.brandName || null,
              priceBand: pBand,
              recommendation: null,
            });
          }
        }

        await markRunStatus(runId, 'succeeded', {
          body: `Generated ${createdIds.length} outfit(s) for "${target.name}".`,
          itemId: target.id,
          inputTokens: usageTokens.inputTokens,
          outputTokens: usageTokens.outputTokens,
          payload: { createdOutfitIds: createdIds, ...(scenarioId ? { scenarioId } : {}) },
        });
        return { createdCount: createdIds.length };
      });

      const events=await step.run('queue-auto-tryons',()=>autoTryonEvents(runId,householdId,userId));
      if(events.length)await step.sendEvent('dispatch-auto-tryons',events);
      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 4. Find items (was Discover) with Google Search Grounding (Job 3)
// ───────────────────────────────────────────────────────────────────────────

export const discoverShoppingJob = inngest.createFunction(
  { id: 'discover-shopping-picks', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('discover_shopping') },
  { event: 'wardrobe/shopping.discover' },
  async ({ event, step }) => {
    const {
      runId,
      householdId,
      userId,
      scenarioId = null,
      category = null,
      weatherMode = null,
      maxPriceCents = null,
      brands: requestedBrands = [],
      note = '',
      batchId = null,
    } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      scenarioId?: string | null;
      category?: string | null;
      weatherMode?: 'Hot' | 'Cold' | 'All' | null;
      maxPriceCents?: number | null;
      brands?: string[];
      note?: string;
      batchId?: string | null;
    };

    try {
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'discover_shopping', getModelName('search')));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const result = await step.run('search-and-save-picks', async () => {
        const ctx = await loadWardrobeContext(householdId, userId);
        const rules = brandRules(ctx.user.brands);
        const brandSet = brandsFor(rules, category);
        const savedBrands = brandSet.favourite;
        const effectiveBrands = Array.isArray(requestedBrands) && requestedBrands.length
          ? requestedBrands.map((b) => b.trim()).filter(Boolean)
          : savedBrands;
        const budget = Array.isArray(ctx.user.budgetRules) ? ctx.user.budgetRules : [];
        const targetScenario = scenarioId ? ctx.scenarios.find((s) => s.id === scenarioId && s.isActive) ?? null : null;
        const hasExplicitFilters = Boolean(
          category ||
          (maxPriceCents !== null && maxPriceCents !== undefined) ||
          (Array.isArray(requestedBrands) && requestedBrands.length > 0) ||
          targetScenario ||
          weatherMode ||
          note?.trim(),
        );
        const thinCategories = hasExplicitFilters ? [] : computeThinCategories(ctx.guardItems);

        const rollout = await resolveJobRollout({
          householdId,
          userId,
          job: 'discover_shopping',
          defaultPromptVersion: PROMPT_VERSIONS.discover_shopping,
          defaultModel: getModelName('search'),
          seedKey: runId,
        });
        const audience = inferProfileAudience(ctx.user, ctx.items);
        const savedSizes = formatSavedSizes(ctx.user.sizes);
        const mustPolicies = ctx.policies
          .filter((pl) => pl.kind === 'must')
          .map((pl) => pl.statement)
          .slice(0, 15);
        const dp = buildDiscoveryPromptByVersion(rollout.promptVersion, {
          brands: effectiveBrands,
          budgetRules: (budget as unknown[]).map((b) => (typeof b === 'string' ? b : JSON.stringify(b))),
          scenarioSlugs: ctx.scenarios.filter((s) => s.isActive).map((s) => s.slug),
          audience: audience.label,
          sizes: savedSizes,
          mustPolicies,
          category,
          scenarioName: targetScenario?.name ?? null,
          weatherMode,
          maxPriceCents,
          note: note?.trim() || null,
          thinCategories,
          avoidBrands: brandSet.avoid,
          favouriteByType: brandSet.favouriteByType,
          avoidByType: brandSet.avoidByType,
        });
        const prompt = dp.prompt;
        const t0 = Date.now();
        let usage = emptyUsage();
        let rawPicks: { brandName: string; name: string; category: (typeof DiscoveryPicksSchemaV2)['_output']['picks'][number]['category']; layer: (typeof DiscoveryPicksSchemaV2)['_output']['picks'][number]['layer']; color: string; weatherMode: 'Hot' | 'Cold' | 'All'; price: number | null; currency: string; productUrl: string | null; whyItFits: string }[];
        try {
          // One grounded call that returns JSON directly (Gemini 3+).
          const r = await generateJson({ model: rollout.model, search: true, schema: DiscoveryPicksSchemaV2, prompt });
          usage = addUsage(usage, r.usage);
          rawPicks = r.object.picks;
        } catch (err) {
          // Fallback for models that can't combine search with JSON output: search, then structure.
          const g = await generateGroundedText({ model: rollout.model, prompt });
          usage = addUsage(usage, g.usage);
          const st = await generateJson({
            model: getModelName('intake'),
            schema: DiscoveryPicksSchemaV2,
            system: dp.structureSystem,
            prompt: g.text + (g.sources.length ? `\n\nSources:\n${g.sources.map((x) => `${x.title}: ${x.uri}`).join('\n')}` : ''),
          });
          usage = addUsage(usage, st.usage);
          rawPicks = st.object.picks;
          void err;
        }
        const latencyMs = Date.now() - t0;
        const aiRunId = await recordAiRun({
          job: 'discover_shopping',
          householdId,
          userId,
          trigger: ((event.data as { trigger?: AiTrigger }).trigger ?? 'user'),
          model: rollout.model,
          promptVersion: dp.version,
          usage,
          costUsd: costUsd(rollout.model, usage, true),
          latencyMs,
          status: rawPicks.length > 0 ? 'ok' : 'no_output',
          inputSnapshot: {
            category,
            scenarioId,
            weatherMode,
            maxPriceCents,
            brands: effectiveBrands,
            note: note?.trim() || null,
            thinCategories,
            budgetRules: budget,
            prompt,
          },
        });
        // D.4 + Brief D: Filter wrong-audience & must-policy-breaking picks, verify every link,
        // overwrite price/was-price from the live page (or grounded fallback if blocked), drop
        // out-of-stock / dead / over-budget picks, and save the product image into private R2.
        const checked: (typeof rawPicks[number] & {
          productUrl: string | null;
          linkCheck: string;
          pickOutputId: string | null;
          verifiedPriceCents: number | null;
          verifiedOriginalPriceCents: number | null;
          verifiedCurrency: string;
          imageUrl: string | null;
          availableSizes: string[];
        })[] = [];

        for (const pk of rawPicks.slice(0, 4)) {
          if (isWrongAudiencePick(pk, audience.gender)) continue;
          if (findMustPolicyConflict(pk, ctx.policies)) continue;
          if (avoidedPick(rules, pk.brandName, pk.category)) continue;

          const resolved = pk.productUrl ? await resolveRedirect(pk.productUrl) : null;
          const link = await verifyProductLink(resolved, pk.brandName, pk.name);
          const expectedCents = pk.price === null ? null : Math.round(pk.price * 100);
          const classified = classifyLinkCheck(link.verdict, expectedCents, link.snapshot?.facts);

          let verifiedPriceCents = link.snapshot?.factsData?.priceCents ?? classified.observedPriceCents;
          let verifiedOriginalPriceCents = link.snapshot?.factsData?.originalPriceCents ?? null;
          let verifiedCurrency =
            link.snapshot?.factsData?.currency ??
            (/^[A-Za-z]{3}$/.test(pk.currency) ? pk.currency.toUpperCase() : 'USD');
          let availability: StockAvailability = link.snapshot?.factsData?.availability ?? 'unknown';
          let imageUrl = link.snapshot?.factsData?.imageUrl ?? null;
          let availableSizes = link.snapshot?.factsData?.sizes ?? [];

          // When the retailer blocked direct fetch or didn't expose price/image/stock, use grounded fallback
          if (
            link.url &&
            (link.verdict === 'unverifiable' ||
              (link.verdict === 'ok' && (verifiedPriceCents === null || !imageUrl || availability === 'unknown')))
          ) {
            const fallback = await lookupProductMetadataViaGemini(link.url, `${pk.brandName} ${pk.name}`);
            if (fallback) {
              usage = addUsage(usage, fallback.usage);
              if (verifiedPriceCents === null && fallback.priceCents !== null) {
                verifiedPriceCents = fallback.priceCents;
              }
              if (verifiedOriginalPriceCents === null && fallback.originalPriceCents !== null) {
                verifiedOriginalPriceCents = fallback.originalPriceCents;
              }
              if (fallback.currency) verifiedCurrency = fallback.currency;
              if (availability === 'unknown' && fallback.availability !== 'unknown') {
                availability = fallback.availability;
              }
              if (!imageUrl && fallback.imageUrl) imageUrl = fallback.imageUrl;
              if (!availableSizes.length && fallback.availableSizes.length) {
                availableSizes = fallback.availableSizes;
              }
            }
          }

          const finalPriceCents = verifiedPriceCents ?? expectedCents;
          const pickOutputId = await recordAiOutput({
            runId: aiRunId,
            householdId,
            userId,
            job: 'discover_shopping',
            kind: 'pick',
            source: 'discover',
            aiValue: {
              brandName: pk.brandName,
              name: pk.name,
              price: finalPriceCents !== null ? finalPriceCents / 100 : pk.price,
              originalPrice: verifiedOriginalPriceCents !== null ? verifiedOriginalPriceCents / 100 : null,
              availability,
              url: link.url,
              linkResult: classified.result,
            },
            weather: pk.weatherMode,
            category: pk.category,
            layer: pk.layer,
            brand: pk.brandName || null,
            priceBand: priceBand(finalPriceCents),
            patternType: inferPatternType(`${pk.name} ${pk.color}`),
          });
          if (pickOutputId) {
            await recordFeedbackEvent({
              outputId: pickOutputId,
              householdId,
              userId,
              event: 'link_checked',
              newValue: {
                result: classified.result,
                observedPriceCents: verifiedPriceCents,
                observedOriginalPriceCents: verifiedOriginalPriceCents,
                availability,
                expectedPriceCents: expectedCents,
                usedStructuredData: classified.usedStructuredData,
              },
              surface: 'discover',
            });
          }
          if (link.verdict !== 'ok' && link.verdict !== 'unverifiable') continue;
          if (availability === 'out_of_stock') continue;
          if (maxPriceCents !== null && maxPriceCents !== undefined && finalPriceCents !== null && finalPriceCents > maxPriceCents) {
            continue;
          }
          checked.push({
            ...pk,
            productUrl: link.url,
            linkCheck: link.verdict,
            pickOutputId,
            verifiedPriceCents: finalPriceCents,
            verifiedOriginalPriceCents,
            verifiedCurrency,
            imageUrl,
            availableSizes,
          });
          if (checked.length >= 3) break;
        }
        const structured = {
          object: {
            picks: checked.map((pk) => ({
              brandName: pk.brandName,
              name: pk.name,
              shortName: '',
              category: pk.category,
              layer: pk.layer,
              color: pk.color,
              weatherMode: pk.weatherMode,
              priceCents: pk.verifiedPriceCents,
              originalPriceCents:
                pk.verifiedOriginalPriceCents !== null &&
                (pk.verifiedPriceCents === null || pk.verifiedOriginalPriceCents > pk.verifiedPriceCents)
                  ? pk.verifiedOriginalPriceCents
                  : null,
              currency: /^[A-Za-z]{3}$/.test(pk.verifiedCurrency) ? pk.verifiedCurrency : 'USD',
              productUrl: pk.productUrl,
              imageUrl: pk.imageUrl,
              availableSizes: pk.availableSizes,
              whyItFits: pk.whyItFits,
              scenarioSlugs: [] as string[],
              pickOutputId: pk.pickOutputId,
            })),
          },
        };

        const db = getDb();
        const createdIds: string[] = [];
        for (const pick of structured.object.picks) {
          const dedupe = dedupeItem(ctx.guardItems, {
            brandName: pick.brandName,
            name: pick.name,
            color: pick.color,
            productUrl: pick.productUrl,
          });
          if (dedupe.action !== 'create_new') continue;

          const prefilledSize =
            resolveSavedSizeForCategory(ctx.user.sizes, pick.category, pick.availableSizes) ?? '';

          const [created] = await db
            .insert(items)
            .values({
              householdId,
              userId,
              stage: 'watchlist',
              // Dec 29 (his pick "Ask first"): a find started from Outfits (it carries a Generate's batch) waits out of
              // Shop as Unconfirmed until he keeps an outfit with it; a find started in Shop lands in Shop as before.
              status: batchId ? 'Unconfirmed' : 'Kept',
              wasWatchlisted: true,
              brandName: pick.brandName.trim(),
              name: pick.name.trim(),
              shortName: pick.shortName.trim() || pick.name.trim().slice(0, 40),
              category: pick.category,
              layer: pick.layer,
              color: pick.color.trim(),
              sizeLabel: prefilledSize,
              weatherMode: pick.weatherMode,
              priceCents: pick.priceCents,
              originalPriceCents: pick.originalPriceCents,
              currency: pick.currency.toUpperCase(),
              productUrl: pick.productUrl,
              reason: `Discovery (Job 3): ${pick.whyItFits}`,
              lastCheckedOn: new Date().toISOString().slice(0, 10),
            })
            .returning();

          if (pick.imageUrl) {
            await downloadProductImageToR2({
              imageUrl: pick.imageUrl,
              refererUrl: pick.productUrl,
              householdId,
              userId,
              itemId: created.id,
              isPrimary: true,
            });
          }
          await queueCleanPhoto(householdId, userId, created.id, []);

          const scMatches = ctx.scenarios.filter(
            (s) => s.isActive && (pick.scenarioSlugs.includes(s.slug) || (targetScenario && s.id === targetScenario.id)),
          );
          if (scMatches.length) {
            await db.insert(itemScenarios).values(
              scMatches.map((s) => ({ itemId: created.id, scenarioId: s.id })),
            );
          }
          createdIds.push(created.id);

          if (pick.pickOutputId) {
            await linkOutputToItem({ outputId: pick.pickOutputId, itemId: created.id, householdId, userId });
            await recordFeedbackEvent({
              outputId: pick.pickOutputId,
              householdId,
              userId,
              event: 'saved',
              newValue: { itemId: created.id },
              surface: 'discover',
            });
          }

          // Auto-generate 2 outfits when Find items saves a pick to the watchlist
          await enqueueWatchlistJudge({
            householdId,
            userId,
            itemId: created.id,
            itemName: created.name,
            scenarioId: targetScenario?.id ?? null,
            // Dec 27: a find started because a Generate fell short of the taste bar keeps that Generate's batch,
            // so the outfits it makes land in the same "Just made" group.
            ...(batchId ? { batchId } : {}),
            inputHash: watchlistInputHash({
              priceCents: created.priceCents,
              currency: created.currency,
              category: created.category,
              layer: created.layer,
              color: created.color,
              scenarioIds: scMatches.map((s) => s.id),
            }),
            trigger: 'auto',
          });
        }

        const { inputTokens: totalIn, outputTokens: totalOut } = logTokens(usage);
        await markRunStatus(runId, createdIds.length > 0 ? 'succeeded' : 'partial', {
          body:
            createdIds.length > 0
              ? `Added ${createdIds.length} grounded pick(s) to Watchlist.`
              : 'No new deduplicated shopping picks found for current filters.',
          inputTokens: totalIn,
          outputTokens: totalOut,
          payload: { createdItemIds: createdIds },
        });
        return { createdCount: createdIds.length };
      });

      return result;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 5. Generate AI Virtual Try-On via Gemini Nano Banana + Private R2 (Job 5)
// ───────────────────────────────────────────────────────────────────────────

export const generateTryonJob = inngest.createFunction(
  { id: 'generate-outfit-tryon', idempotency: 'event.data.runId', retries: 1, onFailure: failRunAfterRetries('generate_tryon') },
  { event: 'wardrobe/tryon.generate' },
  async ({ event, step }) => {
    const {
      runId,
      householdId,
      userId,
      outfitId,
      expectedDigest,
      trigger = 'user',
      parentOutputId = null,
      parentMediaAssetId = null,
      attemptNumber = 1,
      fixNote = '',
      fixTags = [],
      layers: requestedLayers = null,
      wear: requestedWear = null,
      // REMOVE WITH TRYON_BLIND_GRADING
      tryonMode: eventTryonMode,
    } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      outfitId: string;
      expectedDigest?: string;
      trigger?: AiTrigger;
      parentOutputId?: string | null;
      parentMediaAssetId?: string | null;
      attemptNumber?: number;
      fixNote?: string;
      fixTags?: string[];
      layers?: ('Base' | 'Warm')[] | null;
      wear?: WearChoice | null;
      // REMOVE WITH TRYON_BLIND_GRADING
      tryonMode?: TryonExecutionMode;
    };

    try {
      const tryonModel = getModelName('tryon');
      const claimed = await step.run('mark-running', () => claimQueuedRun(runId, householdId, userId, 'generate_tryon', tryonModel));
      if (!claimed) return { skipped: 'Task no longer queued' };

      const outcome = await step.run('render-tryon-image', async () => {
        const db = getDb();
        const [task]=await db.select({status:activityLog.status,payload:activityLog.payload}).from(activityLog).where(and(eq(activityLog.id,runId),eq(activityLog.householdId,householdId),eq(activityLog.userId,userId))).limit(1);
        if(task?.status!=='running')return {skipped:'Task no longer running'};
        // REMOVE WITH TRYON_BLIND_GRADING: honor snapshotted mode from queue time
        const taskMode = (task.payload as { tryonMode?: TryonExecutionMode } | null)?.tryonMode;
        const effectiveTryonMode: TryonExecutionMode =
          eventTryonMode === 'grading' || taskMode === 'grading' ? 'grading' : 'classic';
        const [outfit] = await db
          .select()
          .from(outfits)
          .where(and(eq(outfits.id, outfitId), eq(outfits.householdId, householdId), eq(outfits.userId, userId)))
          .limit(1);
        if (!outfit || outfit.isRetired || outfit.isRejected) throw new Error('Active outfit not found');

        const [refPhotos, edges] = await Promise.all([
          db
            .select()
            .from(mediaAssets)
            .where(
              and(
                eq(mediaAssets.householdId, householdId),
                eq(mediaAssets.entityType, 'user_reference'),
                eq(mediaAssets.entityId, userId),
              ),
            )
            .orderBy(asc(mediaAssets.sortOrder)),
          db.select().from(outfitItems).where(eq(outfitItems.outfitId, outfitId)),
        ]);

        if(expectedDigest && expectedDigest!==compositionDigest(edges,outfit.notes)){
          await markRunStatus(runId,'succeeded',{body:'Superseded by a newer outfit edit; no AI image generated.'});
          return {skipped:'Superseded by newer composition'};
        }

        const pieceIds = [...new Set(edges.map((e) => e.itemId))];
        const [pieceRows, pieceMedia] = await Promise.all([
          pieceIds.length ? db.select().from(items).where(inArray(items.id, pieceIds)) : Promise.resolve([]),
          pieceIds.length
            ? db
                .select()
                .from(mediaAssets)
                .where(
                  and(
                    eq(mediaAssets.householdId, householdId),
                    eq(mediaAssets.entityType, 'item'),
                    inArray(mediaAssets.entityId, pieceIds),
                  ),
                )
                .orderBy(desc(mediaAssets.isPrimary), asc(mediaAssets.sortOrder))
            : Promise.resolve([]),
        ]);

        // Load up to 3 reference photos + primary photo per garment from private R2
        const primaryByItem = new Map<string, typeof mediaAssets.$inferSelect>();
        for (const m of pieceMedia) {
          if (!primaryByItem.has(m.entityId)) primaryByItem.set(m.entityId, m);
        }

        const refInlineParts: { inline_data: { mime_type: string; data: string } }[] = [];
        for (const ref of refPhotos.slice(0, 3)) {
          if (ref.storageUrl.startsWith('http')) {
            throw new Error(
              'Reference photo is stored as an external URL and could not be loaded as a private R2 object. Re-upload the reference photo in Settings.',
            );
          }
          const obj = await modelObject(ref.storageUrl);
          refInlineParts.push({
            inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') },
          });
        }

        const warmEdges = edges.filter((e) => e.role === 'warm');
        const hasWarmLayer = warmEdges.length > 0;

        // Every fix regenerates both required variants. Previous-attempt images must
        // match the variant being rendered and belong to this exact outfit.
        const priorMedia = trigger==='fix' || requestedLayers?.length ? await db.select().from(mediaAssets).where(and(
          eq(mediaAssets.householdId,householdId),eq(mediaAssets.entityType,'outfit_tryon'),
          eq(mediaAssets.entityId,outfitId),
        )) : [];
        const currentMedia=currentTryonMedia(priorMedia,outfit.tryonSignature,hasWarmLayer);
        const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
        if (!apiKey) throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured');
        const layerSpecs=tryonLayerSpecs(edges);
        // Dec 22: redo only the photos asked for. The other current photo stays as it is; when a
        // kept photo is missing (first try-on or an old set), every photo is made.
        const {partial,renderSpecs,keptAssets}=planTryonRedo(layerSpecs,currentMedia,requestedLayers);
        // Dec 22: how each item is worn. Uses this request's choice, else the last one saved for
        // this outfit, and only values that exist in each item's options.
        let wearChoice:WearChoice|null=requestedWear;
        if(!wearChoice){
          const [lastWear]=await db.select({payload:activityLog.payload}).from(activityLog).where(and(
            eq(activityLog.householdId,householdId),eq(activityLog.userId,userId),eq(activityLog.kind,'agent_run'),
            eq(activityLog.jobName,'generate_tryon'),eq(activityLog.outfitId,outfitId),sql`${activityLog.payload} ? 'wear'`,
          )).orderBy(desc(activityLog.createdAt)).limit(1);
          wearChoice=((lastWear?.payload as {wear?:WearChoice}|null)?.wear)??null;
        }
        const wearItems:WearItem[]=pieceRows.map(p=>({id:p.id,name:p.name,shortName:p.shortName,category:p.category,layer:p.layer,wearTraits:(p.styleTags??null) as WearItem['wearTraits']}));
        const wear=sanitizeWear(wearChoice,wearItems);
        const chosenFront=hasWearChoice(wear)?layerFront(wearItems,wear):null;
        // Dec 23 (tryon-v2.4): the person's notes from the last 3 noted attempts on this outfit.
        const pastRuns=await db.select({createdAt:aiRuns.createdAt,inputSnapshot:aiRuns.inputSnapshot,runId:aiRuns.id}).from(aiRuns).where(and(
          eq(aiRuns.householdId,householdId),eq(aiRuns.userId,userId),eq(aiRuns.job,'generate_tryon'),
          sql`${aiRuns.inputSnapshot}->>'outfitId' = ${outfitId}`,
          sql`(coalesce(${aiRuns.inputSnapshot}->>'fixNote','') <> '' or jsonb_array_length(coalesce(${aiRuns.inputSnapshot}->'fixTags','[]'::jsonb)) > 0)`,
        )).orderBy(desc(aiRuns.createdAt)).limit(12);
        const pastAttempts=notedTryonAttempts(pastRuns,3);
        const tryonHistory=tryonHistoryBlock(pastAttempts);
        // Dec 23 (tryon-v2.5): the photos of the newest noted attempt, one or both, as he asked.
        const lastNoted=pastAttempts[pastAttempts.length-1];
        const lastNotedPhotos:{layer:string;mimeType:string;data:string}[]=[];
        if(lastNoted?.runIds.length){
          const outs=await db.select({aiValue:aiOutputs.aiValue,layer:aiOutputs.layer}).from(aiOutputs).where(and(
            eq(aiOutputs.householdId,householdId),eq(aiOutputs.kind,'tryon_image'),inArray(aiOutputs.runId,lastNoted.runIds),
          ));
          const ids=[...new Set(outs.map(o=>(o.aiValue as {mediaAssetId?:string}|null)?.mediaAssetId).filter((x):x is string=>Boolean(x)))];
          const assets=ids.length?await db.select({id:mediaAssets.id,storageUrl:mediaAssets.storageUrl,sortOrder:mediaAssets.sortOrder}).from(mediaAssets).where(and(eq(mediaAssets.householdId,householdId),inArray(mediaAssets.id,ids))):[];
          for(const a of assets.sort((x,y)=>x.sortOrder-y.sortOrder)){
            if(a.storageUrl.startsWith('http'))continue;
            const obj=await modelObject(a.storageUrl).catch(()=>null);
            if(obj)lastNotedPhotos.push({layer:a.sortOrder===1?'Warm':'Base',mimeType:obj.mimeType,data:obj.buffer.toString('base64')});
          }
        }

        const [scRow] = await db
          .select({ name: scenarios.name })
          .from(scenarios)
          .where(eq(scenarios.id, outfit.scenarioId))
          .limit(1);
        const baseWeatherModes = new Set(
          pieceRows
            .filter((p) => p.weatherMode === 'Hot' || p.weatherMode === 'Cold')
            .map((p) => p.weatherMode),
        );
        const outfitWeather = baseWeatherModes.size === 1 ? [...baseWeatherModes][0] : 'All';
        const maxTryonPriceCents = pieceRows.reduce<number | null>((acc, p) => {
          if (p.priceCents === null) return acc;
          return acc === null ? p.priceCents : Math.max(acc, p.priceCents);
        }, null);
        const rollout = await resolveJobRollout({
          householdId,
          userId,
          job: 'generate_tryon',
          defaultPromptVersion: PROMPT_VERSIONS.generate_tryon,
          defaultModel: tryonModel,
          seedKey: runId,
        });
        const effectiveTryonModel = rollout.model;

        // REMOVE WITH TRYON_BLIND_GRADING
        if (effectiveTryonMode === 'grading') {
          const prepared=await Promise.all(layerSpecs.map(async gradeSpec=>{
          const pieceById = new Map(pieceRows.map((p) => [p.id, p]));
          const seenPieceIds = new Set<string>();
          const specPieces: (typeof pieceRows)[number][] = [];
          for (const e of gradeSpec.layerEdges) {
            if (seenPieceIds.has(e.itemId)) continue;
            const found = pieceById.get(e.itemId);
            if (!found) continue;
            seenPieceIds.add(e.itemId);
            specPieces.push(found);
          }

          const garmentInputs: {
            category: string;
            brandName: string | null;
            name: string;
            image: { inline_data: { mime_type: string; data: string } } | null;
          }[] = [];
          for (const p of specPieces) {
            const media = primaryByItem.get(p.id);
            if (!media || media.storageUrl.startsWith('http')) {
              garmentInputs.push({ category: p.category, brandName: p.brandName, name: p.name, image: null });
              continue;
            }
            const obj = await modelObject(media.storageUrl);
            garmentInputs.push({
              category: p.category,
              brandName: p.brandName,
              name: p.name,
              image: { inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') } },
            });
          }

          const pieceDesc = gradeSpec.layerEdges
            .map((e) => {
              const p = pieceById.get(e.itemId);
              if (!p) throw new Error('Linked garment not found');
              return `- ${p.category} (${e.role}): ${[p.brandName, p.color, p.name].filter(Boolean).join(' ')}`;
            })
            .join('\n');

          const hasPattern = specPieces.some((p) =>
            /\b(stripe|striped|plaid|check|floral|print|printed|dot|polka|camo|tie[- ]?dye|graphic|logo|pattern|gingham|houndstooth|chevron)\b/i.test(
              `${p.name} ${p.color} ${p.notes}`,
            ),
          );
          const patternType = hasPattern ? 'print' : 'plain';
          const primaryCategory = specPieces[0]?.category ?? null;
          const warmNames = warmEdges
            .map((e) => {
              const p = pieceById.get(e.itemId);
              return p ? [p.brandName, p.color, p.name].filter(Boolean).join(' ') : '';
            })
            .filter(Boolean)
            .join(', ');
          const layerNote = hasWarmLayer
            ? gradeSpec.layerLabel==='Base'?'\nShow only the BASE LAYER garments listed below; do not add a cardigan, jacket, warm or outer layer. Ignore outerwear in any supplied reference photos.':`\nShow the FULL LAYERED outfit including the warm outer layer worn cleanly over the base pieces.\nThe warm layer (${warmNames || 'outer layer'}) must be clearly visible, worn open or buttoned over the top. An image without it is wrong.`
            : '';
          const fixInstruction =
            trigger === 'fix' && (fixTags.length > 0 || fixNote.trim())
              ? `\n\nFIX INSTRUCTIONS (Apply the feedback to this variant wherever relevant. Keep the required garments and layer for this variant unchanged):\n` +
                (fixTags.length ? `Issues flagged: ${fixTags.join(', ')}\n` : '') +
                (fixNote.trim() ? `User note: ${fixNote.trim()}\n` : '')
              : '';

          const builtTryon = buildTryonPartsByVersion(rollout.promptVersion, {
            pieceDesc,
            layerNote,
            stylingDirection: outfit.notes || null,
            fixInstruction,
            refImages: refInlineParts,
            garments: garmentInputs,
            prevImage: null,
          });
          const firstText = builtTryon.parts.find(
            (p): p is { text: string } => 'text' in p && typeof p.text === 'string',
          )?.text ?? '';
          const flatPrompt = [firstText, tryonFinalCheck(builtTryon.version, refInlineParts.length > 0)]
            .filter(Boolean)
            .join('\n\n');

          const orderedImages = [
            ...refInlineParts.map((r, idx) => ({
              role: 'reference' as const,
              label: `reference photo ${idx + 1}`,
              mimeType: r.inline_data.mime_type,
              data: r.inline_data.data,
            })),
            ...garmentInputs
              .filter((g): g is typeof g & { image: { inline_data: { mime_type: string; data: string } } } =>
                Boolean(g.image),
              )
              .map((g) => ({
                role: 'garment' as const,
                label: [g.category, g.brandName, g.name].filter(Boolean).join(' ').trim() || 'garment',
                mimeType: g.image.inline_data.mime_type,
                data: g.image.inline_data.data,
              })),
          ];

          const baseInputSnapshot = {
            outfitId,
            scenarioName: scRow?.name ?? null,
            layer: gradeSpec.layerLabel,
            hasWarmLayer,
            refPhotoIds: refPhotos.slice(0, 3).map((r) => r.id),
            tryonSubject: refInlineParts.length ? 'reference' : 'mannequin',
            garmentMediaIds: specPieces.map((p) => primaryByItem.get(p.id)?.id).filter(Boolean),
            pieces: specPieces.map((p) => ({
              id: p.id,
              category: p.category,
              layer: p.layer,
              color: p.color,
              name: p.shortName || p.name,
            })),
            fixNote: trigger === 'fix' ? fixNote : null,
            fixTags: trigger === 'fix' ? fixTags : [],
            tryonMode: 'grading' as const,
          };

          return {layerLabel:gradeSpec.layerLabel,sortOrder:gradeSpec.sortOrder,builtTryon,flatPrompt,orderedImages,baseInputSnapshot,primaryCategory,patternType};
          }));
          const gradeModels=getTryonGradeModels();
          const gradingSetId=crypto.randomUUID();
          const digest=compositionDigest(edges,outfit.notes);
          const slots=gradingSlots(prepared);

          const settled = await Promise.allSettled(
            slots.map(async (slot) => {
              const {layerLabel,builtTryon,flatPrompt,orderedImages,baseInputSnapshot,primaryCategory,patternType}=slot.spec;
              const model=gradeModels[slot.modelKey];
              const t0 = Date.now();
              try {
                const candidate = await generateTryonCandidate({
                  provider: slot.provider,
                  model: model,
                  prompt: flatPrompt,
                  parts: slot.provider === 'gemini' ? builtTryon.parts : undefined,
                  images: orderedImages,
                  apiKey: slot.provider === 'gemini' ? apiKey : undefined,
                  safetyIdentifier: slot.provider === 'openai' ? hashSafetyIdentifier(householdId) : undefined,
                });
                const ext = candidate.mimeType.includes('jpeg')
                  ? 'jpg'
                  : candidate.mimeType.includes('webp')
                    ? 'webp'
                    : 'png';
                const assetId = crypto.randomUUID();
                const objectKey = `households/${householdId}/outfit_tryon/${outfitId}/grade-${assetId}.${ext}`;
                await putObjectBuffer(objectKey, candidate.imageBuffer, candidate.mimeType);

                await withTenantContext(householdId, userId, async (tx) => {
                  await tx.insert(mediaAssets).values({
                    id: assetId,
                    householdId,
                    userId,
                    entityType: 'outfit_tryon',
                    entityId: outfitId,
                    storageUrl: objectKey,
                    mimeType: candidate.mimeType,
                    width: candidate.width,
                    height: candidate.height,
                    isPrimary: false,
                    sortOrder: 99,
                    isGenerated: true,
                  });
                });

                const candidateRunId = await recordAiRun({
                  householdId,
                  userId,
                  job: 'generate_tryon',
                  trigger,
                  promptVersion: builtTryon.version,
                  model: model,
                  usage: candidate.usage,
                  costUsd: candidate.costUsd,
                  latencyMs: candidate.latencyMs,
                  status: 'ok',
                  inputSnapshot: {
                    ...baseInputSnapshot,
                    gradingSetId,
                    modelKey: slot.modelKey,
                    droppedImages: candidate.droppedImages,
                  },
                });
                const outputId = await recordAiOutput({
                  runId: candidateRunId,
                  householdId,
                  userId,
                  job: 'generate_tryon',
                  kind: 'tryon_image',
                  source: 'tryon',
                  outfitId,
                  aiValue: {
                    mediaAssetId: assetId,
                    objectKey,
                    gradingSetId,
                    layer: layerLabel,
                  },
                  occasion: scRow?.name ?? null,
                  weather: outfitWeather,
                  category: primaryCategory,
                  layer: layerLabel,
                  patternType,
                  priceBand: priceBand(maxTryonPriceCents),
                  attemptNumber,
                  parentOutputId,
                });

                return {
                  outputId,
                  mediaAssetId: assetId,
                  runId: candidateRunId,
                  modelKey: slot.modelKey,
                  layer:layerLabel,
                  compositionDigest:digest,
                  failed: false,
                };
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                const candidateRunId = await recordAiRun({
                  householdId,
                  userId,
                  job: 'generate_tryon',
                  trigger,
                  promptVersion: builtTryon.version,
                  model: model,
                  usage: emptyUsage(),
                  costUsd: 0,
                  latencyMs: Date.now() - t0,
                  status: 'failed',
                  error: msg.slice(0, 500),
                  inputSnapshot: {
                    ...baseInputSnapshot,
                    gradingSetId,
                    modelKey: slot.modelKey,
                  },
                });
                return {
                  outputId: null,
                  mediaAssetId: null,
                  runId: candidateRunId,
                  modelKey: slot.modelKey,
                  layer:layerLabel,
                  compositionDigest:digest,
                  failed: true,
                  error: msg.slice(0, 240),
                };
              }
            }),
          );

          const rawCandidates = settled.map((res, idx) =>
            res.status === 'fulfilled'
              ? res.value
              : {
                  outputId: null,
                  mediaAssetId: null,
                  runId: null,
                  modelKey: slots[idx].modelKey,
                  layer:slots[idx].spec.layerLabel,
                  compositionDigest:digest,
                  failed: true,
                  error: res.reason instanceof Error ? res.reason.message.slice(0, 240) : 'Generation failed',
                },
          );
          const labeledCandidates = shuffleAndLabelCandidates(rawCandidates);
          const succeededCount = labeledCandidates.filter((c) => !c.failed && c.mediaAssetId).length;

          await withTenantContext(householdId, userId, async (tx) => {
            await tx.insert(tryonGradingSets).values({
              id: gradingSetId,
              householdId,
              userId,
              outfitId,
              runId,
              candidates: labeledCandidates,
              status: succeededCount > 0 ? 'open' : 'replaced',
            });
          });

          const existingPayload = (task.payload as Record<string, unknown> | null) ?? {};
          if (succeededCount === 0) {
            await markRunStatus(runId, 'failed', {
              body: `All ${slots.length} try-on candidates failed to generate. Check billing and API keys.`,
              payload: { ...existingPayload, gradingSetId, tryonMode: 'grading' },
            });
            return { failed: true, gradingSetId, succeededCount: 0 };
          }

          await markRunStatus(runId, 'succeeded', {
            body: `${succeededCount} of ${slots.length} try-on candidates ready to grade.`,
            payload: { ...existingPayload, gradingSetId, tryonMode: 'grading' },
          });
          return { gradingSetId, succeededCount };
        }

        const generatedAssets: { id:string; objectKey:string; layerLabel:'Base'|'Warm'; sortOrder:number; mimeType:string; width:number|null; height:number|null }[] = [];
        const outputs: Parameters<typeof recordAiOutput>[0][] = [];
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        for (const spec of renderSpecs) {
          const previous=currentMedia.find(m=>m.id===parentMediaAssetId&&m.sortOrder===spec.sortOrder)
            ??currentMedia.find(m=>m.sortOrder===spec.sortOrder);
          const previousOutput=previous?await tryonOutputForMedia({householdId,userId,outfitId,mediaAssetId:previous.id}):null;
          const variantParentId=previousOutput?.id??(previous?.id===parentMediaAssetId?parentOutputId:null);
          const prevInlinePart=refInlineParts.length>0&&previous&&!previous.storageUrl.startsWith('http')
            ?await modelObject(previous.storageUrl).then(obj=>({inline_data:{mime_type:obj.mimeType,data:obj.buffer.toString('base64')}}))
            :null;
          const pieceById = new Map(pieceRows.map((p) => [p.id, p]));
          const seenPieceIds = new Set<string>();
          const specPieces: (typeof pieceRows)[number][] = [];
          for (const e of spec.layerEdges) {
            if (seenPieceIds.has(e.itemId)) continue;
            const found = pieceById.get(e.itemId);
            if (!found) continue;
            seenPieceIds.add(e.itemId);
            specPieces.push(found);
          }
          const garmentInputs: {
            category: string;
            brandName: string | null;
            name: string;
            image: { inline_data: { mime_type: string; data: string } } | null;
          }[] = [];
          for (const p of specPieces) {
            const media = primaryByItem.get(p.id);
            if (!media || media.storageUrl.startsWith('http')) {
              garmentInputs.push({ category: p.category, brandName: p.brandName, name: p.name, image: null });
              continue;
            }
            const obj = await modelObject(media.storageUrl);
            garmentInputs.push({
              category: p.category,
              brandName: p.brandName,
              name: p.name,
              image: { inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') } },
            });
          }

          const pieceDesc = tryonPieceDesc(spec.layerEdges, pieceById);

          const hasPattern = specPieces.some((p) =>
            /\b(stripe|striped|plaid|check|floral|print|printed|dot|polka|camo|tie[- ]?dye|graphic|logo|pattern|gingham|houndstooth|chevron)\b/i.test(
              `${p.name} ${p.color} ${p.notes}`,
            ),
          );
          const patternType = hasPattern ? 'print' : 'plain';
          const primaryCategory = specPieces[0]?.category ?? null;
          const warmNames = warmEdges
            .map((e) => {
              const p = pieceById.get(e.itemId);
              return p ? [p.brandName, p.color, p.name].filter(Boolean).join(' ') : '';
            })
            .filter(Boolean)
            .join(', ');
          const layerNote = tryonLayerNote(hasWarmLayer, spec.layerLabel, warmNames, chosenFront);
          const fixInstruction =
            trigger === 'fix' && (fixTags.length > 0 || fixNote.trim())
              ? `\n\nFIX INSTRUCTIONS (Apply the feedback to this variant wherever relevant. Keep the required garments and layer for this variant unchanged):\n` +
                (fixTags.length ? `Issues flagged: ${fixTags.join(', ')}\n` : '') +
                (fixNote.trim() ? `User note: ${fixNote.trim()}\n` : '')
              : '';
          const specWear=wearLines(wearItems.filter(w=>specPieces.some(p=>p.id===w.id)),wear,true); // pieces are already this photo's
          const specWearFacets=wearFacets(wearItems.filter(w=>specPieces.some(p=>p.id===w.id)),wear,true);

          const builtTryon = buildTryonPartsByVersion(rollout.promptVersion, {
            pieceDesc,
            layerNote,
            stylingDirection: outfit.notes || null,
            wearDirection: specWear.length?specWear.join('\n'):null,
            history: tryonHistory||null,
            fixInstruction,
            refImages: refInlineParts,
            garments: garmentInputs,
            prevImage: prevInlinePart,
          });

          const tryonInputSnapshot = {
            outfitId,
            scenarioName: scRow?.name ?? null,
            layer: spec.layerLabel,
            refPhotoIds: refPhotos.slice(0, 3).map((r) => r.id),
            tryonSubject: refInlineParts.length ? 'reference' : 'mannequin',
            garmentMediaIds: specPieces.map((p) => primaryByItem.get(p.id)?.id).filter(Boolean),
            pieces: specPieces.map((p) => ({ id: p.id, category: p.category, layer: p.layer, color: p.color, name: p.shortName || p.name })),
            fixNote: trigger === 'fix' ? fixNote : null,
            fixTags: trigger === 'fix' ? fixTags : [],
            parentMediaAssetId: previous?.id??null,
            wear: specWear,
            redoLayers: partial?renderSpecs.map(r=>r.layerLabel):null,
            historyNotes: pastAttempts.map(a=>({at:a.at.toISOString(),note:a.note,tags:a.tags})),
            previousPhotos: 0,
          };

          // Dec 21: try-on runs on Muse Image 2 (Meta) by default after Sravan's blind tests.
          // Gemini image models stay available through TRYON_MODEL for rollback.
          const useMetaTryon = isMetaImageModel(effectiveTryonModel);
          let imgBuffer: Buffer | null = null;
          let outMime = 'image/png';
          let dims: ReturnType<typeof readImageDimensions> = null;
          let usage: GeminiUsage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0, thoughtTokens: 0, toolTokens: 0, searchQueries: 0 };
          let latencyMs = 0;
          let runCost = 0;

          if (useMetaTryon) {
            // Muse takes one prompt plus an ordered image list. Redo applies the fix note to a
            // fresh render from the references, as in the blind test, without the previous image.
            // Dec 27: the same builder makes an assistant's try-on kit (lib/ai/tryon-request), so both get the same words and photos.
            const museReq = museTryonRequest({
              version: rollout.promptVersion, pieceDesc, layerNote, stylingDirection: outfit.notes || null, wearLines: specWear,
              history: tryonHistory || '', fixInstruction,
              refs: refInlineParts.map((r) => ({ mimeType: r.inline_data.mime_type, data: r.inline_data.data })),
              garments: garmentInputs.map((g) => ({ category: g.category, brandName: g.brandName, name: g.name, src: g.image ? { mimeType: g.image.inline_data.mime_type, data: g.image.inline_data.data } : null })),
              previous: lastNotedPhotos.map((p) => ({ layer: p.layer, src: { mimeType: p.mimeType, data: p.data } })),
            });
            const orderedImages = museReq.images.map((i) => ({ role: i.role, label: i.label, mimeType: i.src.mimeType, data: i.src.data }));
            const keptPrev = museReq.kept.filter((i) => i.role === 'previous');
            const flatPrompt = museReq.prompt;
            if (keptPrev.length) {
              builtTryon.version = 'tryon-v2.5';
              tryonInputSnapshot.previousPhotos = keptPrev.length;
            }
            // Muse needs at least one picture. With no item photos and no reference photos, say how
            // to fix it instead of passing the provider's error on (nothing is charged).
            if (!orderedImages.length) throw new NonRetriableError('Add a photo of at least one item in this outfit, or a reference photo in Settings, to try it on.');
            const t0 = Date.now();
            try {
              const candidate = await generateTryonCandidate({
                provider: 'meta',
                model: effectiveTryonModel,
                prompt: flatPrompt,
                images: orderedImages,
              });
              imgBuffer = candidate.imageBuffer;
              outMime = candidate.mimeType || 'image/png';
              dims = candidate.width && candidate.height ? { width: candidate.width, height: candidate.height } : readImageDimensions(imgBuffer);
              usage = candidate.usage;
              latencyMs = candidate.latencyMs;
              runCost = candidate.costUsd;
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              await recordAiRun({
                job: 'generate_tryon',
                householdId,
                userId,
                trigger,
                model: effectiveTryonModel,
                promptVersion: builtTryon.version,
                latencyMs: Date.now() - t0,
                status: 'failed',
                error: summarizeProviderError(message),
                parentOutputId:variantParentId,
                inputSnapshot: tryonInputSnapshot,
              });
              throw new Error(`Try-on image request failed: ${summarizeProviderError(message)}`);
            }
          } else {
            const callTryon = async (extraParts: { text: string }[] = []) => {
              const t0 = Date.now();
              const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(effectiveTryonModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    contents: [{ parts: [...builtTryon.parts, ...extraParts] }],
                    generationConfig: {
                      responseModalities: ['IMAGE', 'TEXT'],
                      imageConfig: { aspectRatio: '3:4' },
                    },
                  }),
                },
              );
              return { res, latencyMs: Date.now() - t0 };
            };

            const first = await callTryon();
            const apiRes = first.res;
            latencyMs = first.latencyMs;

            if (!apiRes.ok) {
              const errText = await apiRes.text();
              await recordAiRun({
                job: 'generate_tryon',
                householdId,
                userId,
                trigger,
                model: effectiveTryonModel,
                promptVersion: builtTryon.version,
                latencyMs,
                status: 'failed',
                error: `HTTP ${apiRes.status}: ${errText.slice(0, 240)}`,
                parentOutputId:variantParentId,
                inputSnapshot: tryonInputSnapshot,
              });
              throw new Error(`Gemini try-on API (${apiRes.status}): ${errText.slice(0, 240)}`);
            }

            let json = (await apiRes.json()) as {
              candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
              usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
            };

            usage = {
              inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
              cachedTokens: 0,
              outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
              thoughtTokens: json.usageMetadata?.thoughtsTokenCount ?? 0,
              toolTokens: 0,
              searchQueries: 0,
            };

            let imgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
            imgBuffer = imgPart?.inlineData?.data ? Buffer.from(imgPart.inlineData.data, 'base64') : null;
            dims = imgBuffer ? readImageDimensions(imgBuffer) : null;

            // Guard against wide/landscape try-on output (e.g. 16:9 on fixes): retry once with strict 3:4 portrait instruction
            if (imgBuffer && !isPortraitDimensions(dims)) {
              const retryCall = await callTryon([
                {
                  text: 'IMPORTANT FRAMING CORRECTION: Output a vertical 3:4 portrait image (height strictly greater than width), never landscape or 16:9. Fill the vertical frame with the full-body subject.',
                },
              ]);
              latencyMs += retryCall.latencyMs;
              if (retryCall.res.ok) {
                json = (await retryCall.res.json()) as typeof json;
                usage = addUsage(usage, {
                  inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
                  cachedTokens: 0,
                  outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
                  thoughtTokens: json.usageMetadata?.thoughtsTokenCount ?? 0,
                  toolTokens: 0,
                  searchQueries: 0,
                });
                const retryImgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
                if (retryImgPart?.inlineData?.data) {
                  imgPart = retryImgPart;
                  imgBuffer = Buffer.from(retryImgPart.inlineData.data, 'base64');
                  dims = readImageDimensions(imgBuffer);
                }
              }
            }

            outMime = imgPart?.inlineData?.mimeType || 'image/png';
            runCost = costUsd(effectiveTryonModel, usage, false);
          }

          totalInputTokens += usage.inputTokens;
          totalOutputTokens += usage.outputTokens;

          if (!imgBuffer) {
            await recordAiRun({
              job: 'generate_tryon',
              householdId,
              userId,
              trigger,
              model: effectiveTryonModel,
              promptVersion: builtTryon.version,
              usage,
              costUsd: runCost,
              latencyMs,
              status: 'no_output',
              error: `No image returned by model for ${spec.layerLabel} layer`,
              parentOutputId:variantParentId,
              inputSnapshot: tryonInputSnapshot,
            });
            throw new Error(`The model did not return an image for the ${spec.layerLabel} layer try-on request.`);
          }

          if (!isPortraitDimensions(dims)) {
            await recordAiRun({
              job: 'generate_tryon',
              householdId,
              userId,
              trigger,
              model: effectiveTryonModel,
              promptVersion: builtTryon.version,
              usage,
              costUsd: runCost,
              latencyMs,
              status: 'failed',
              error: `Returned non-portrait try-on (${dims?.width}x${dims?.height})`,
              parentOutputId:variantParentId,
              inputSnapshot: tryonInputSnapshot,
            });
            throw new Error(`Generated try-on image came back landscape (${dims?.width}x${dims?.height}). Please try again.`);
          }

          const aiRunId = await recordAiRun({
            job: 'generate_tryon',
            householdId,
            userId,
            trigger,
            model: effectiveTryonModel,
            promptVersion: builtTryon.version,
            usage,
            costUsd: runCost,
            latencyMs,
            status: 'ok',
            parentOutputId:variantParentId,
            inputSnapshot: tryonInputSnapshot,
          });

          const mimeType = outMime;
          const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
          const assetId=crypto.randomUUID();
          const objectKey = `households/${householdId}/outfit_tryon/${outfitId}/${spec.layerLabel.toLowerCase()}-${assetId}.${ext}`;
          await putObjectBuffer(objectKey, imgBuffer, mimeType);

          // Stage the asset off-gallery until every required variant is ready.
          generatedAssets.push({id:assetId,objectKey,layerLabel:spec.layerLabel,sortOrder:spec.sortOrder,mimeType,width:dims?.width??null,height:dims?.height??null});
          outputs.push({
            runId: aiRunId,
            householdId,
            userId,
            job: 'generate_tryon',
            kind: 'tryon_image',
            outfitId,
            parentOutputId:variantParentId,
            attemptNumber:previousOutput?(previousOutput.attemptNumber??1)+1:attemptNumber,
            occasion: scRow?.name ?? null,
            weather: outfitWeather,
            category: primaryCategory,
            layer: spec.layerLabel,
            priceBand: priceBand(maxTryonPriceCents),
            patternType,
            source: 'tryon',
            aiValue: {
              mediaAssetId: assetId,
              objectKey,
              layer: spec.layerLabel,
              sortOrder: spec.sortOrder,
              fixNote: trigger === 'fix' ? fixNote : null,
              fixTags: trigger === 'fix' ? fixTags : [],
              wear: specWear,
              wearFacets: specWearFacets,
            },
          });

        }

        // Publish one complete set in a single transaction. Keep prior assets for
        // feedback/history, but the new signature is the only active gallery manifest.
        const kept=keptAssets.map(m=>({id:m.id,objectKey:m.storageUrl,layerLabel:(m.sortOrder===1?'Warm':'Base') as 'Base'|'Warm',sortOrder:m.sortOrder,mimeType:m.mimeType,width:m.width,height:m.height,kept:true}));
        const ordered=[...generatedAssets.map(a=>({...a,kept:false})),...kept].sort((a,b)=>b.sortOrder-a.sortOrder);
        const primaryAsset=ordered[0];
        const signature=signedTryonSet(edges,outfit.notes,ordered.map(a=>a.id));
        const published=await withTenantContext(householdId,userId,async tx=>{
          const [task]=await tx.select({status:activityLog.status}).from(activityLog).where(and(
            eq(activityLog.id,runId),eq(activityLog.householdId,householdId),eq(activityLog.userId,userId),
          )).for('update');
          if(task?.status!=='running')return false;
          const [latest]=await tx.select().from(outfits).where(and(eq(outfits.id,outfitId),eq(outfits.householdId,householdId),eq(outfits.userId,userId))).for('update');
          const latestEdges=await tx.select().from(outfitItems).where(eq(outfitItems.outfitId,outfitId));
          if(!latest||latest.isRetired||latest.isRejected||compositionDigest(latestEdges,latest.notes)!==compositionDigest(edges,outfit.notes)||latest.tryonSignature!==outfit.tryonSignature){
            await tx.update(activityLog).set({status:'succeeded',body:'Superseded by a newer outfit edit or try-on; previous images unchanged.',finishedAt:new Date()}).where(eq(activityLog.id,runId));
            return false;
          }
          await tx.update(mediaAssets).set({isPrimary:false}).where(and(eq(mediaAssets.householdId,householdId),eq(mediaAssets.entityType,'outfit_tryon'),eq(mediaAssets.entityId,outfitId)));
          await tx.insert(mediaAssets).values(ordered.filter(a=>!a.kept).map(a=>({id:a.id,householdId,userId,entityType:'outfit_tryon' as const,entityId:outfitId,storageUrl:a.objectKey,mimeType:a.mimeType,width:a.width,height:a.height,isPrimary:a.id===primaryAsset.id,isGenerated:true,sortOrder:a.sortOrder})));
          if(primaryAsset.kept)await tx.update(mediaAssets).set({isPrimary:true}).where(and(eq(mediaAssets.id,primaryAsset.id),eq(mediaAssets.householdId,householdId)));
          await tx.update(outfits).set({tryonSignature:signature,tryonGeneratedBy:effectiveTryonModel,updatedAt:new Date()}).where(eq(outfits.id,outfitId));
          await tx.update(activityLog).set({status:'succeeded',body:partial?`Redid the ${generatedAssets.map(a=>a.layerLabel==='Warm'?'photo with the layer':'photo without the layer').join(' and ')} for outfit #${outfit.outfitNumber}; kept the other photo.`:`Generated ${ordered.length} AI try-on(s) (${ordered.map(a=>a.layerLabel).join(' + ')}) for outfit #${outfit.outfitNumber}.`,outfitId,inputTokens:totalInputTokens,outputTokens:totalOutputTokens,payload:sql`${activityLog.payload} || ${JSON.stringify({mediaAssetId:primaryAsset.id,objectKey:primaryAsset.objectKey,assets:ordered.filter(a=>!a.kept)})}::jsonb`,finishedAt:new Date()}).where(eq(activityLog.id,runId));
          return true;
        });
        if(!published)return {skipped:'Task cancelled or superseded'};
        const recorded:{outputId:string;outfitId:string;aiValue:unknown;layer:string|null;wear:string[]}[]=[];
        for(const output of outputs){
          const id=await recordAiOutput(output);
          if(id)recorded.push({outputId:id,outfitId,aiValue:output.aiValue,layer:output.layer??null,wear:((output.aiValue as {wear?:string[]}|undefined)?.wear)??[]});
        }
        // Dec 23 (capture): the "How it's worn" picks he made for these photos become eval cases now.
        if(requestedWear&&hasWearChoice(requestedWear)){
          for(const r of recorded)await captureWearPicks(householdId,userId,[r],r.wear);
        }
        return { mediaAssetId: primaryAsset.id, layers: generatedAssets.map((a) => a.layerLabel) };
      });

      return outcome;
    } catch (err) {
      // Inngest owns retries; onFailure records only a terminal error.
      throw err;
    }
  },
);

/** No model, shopping request, or data mutation outside the diagnostic activity row. */
export const checkWorkerConnection = inngest.createFunction(
  { id: 'check-worker-connection', retries: 0, idempotency: 'event.data.runId', onFailure: failRunAfterRetries('check_connection') },
  { event: 'wardrobe/connection.check' },
  async ({ event, step }) => {
    const { runId, householdId, userId } = event.data as {
      runId: string; householdId: string; userId: string;
    };
    return step.run('record-worker-connection', async () => {
      await expireQueuedRuns(householdId,userId);
      const db = getDb();
      const [updated] = await db.update(activityLog).set({
        status: 'succeeded', body: 'Background worker connected successfully. No AI model was called.',
        finishedAt: new Date(),
      }).where(and(
        eq(activityLog.id, runId), eq(activityLog.householdId, householdId),
        eq(activityLog.userId, userId), eq(activityLog.jobName, 'check_connection'),
        eq(activityLog.kind, 'agent_run'), eq(activityLog.status, 'queued'),
      )).returning({ id: activityLog.id });
      return { completed: Boolean(updated) };
    });
  },
);

export const rebuildTasteJob = inngest.createFunction(
  {
    id: 'rebuild-taste',
    debounce: { key: 'event.data.userId', period: '10m' },
    retries: 1,
  },
  { event: 'wardrobe/taste.rebuild' },
  async ({ event, step }) => {
    const { householdId, userId } = event.data as { householdId: string; userId: string };
    return step.run('rebuild-user-taste', () => rebuildUserTasteInDb(householdId, userId));
  },
);

export const rebuildTasteNightlyJob = inngest.createFunction(
  {
    id: 'rebuild-taste-nightly',
    retries: 1,
  },
  { cron: 'TZ=America/Los_Angeles 0 3 * * *' },
  async ({ step }) => {
    const activeUsers = await step.run('list-active-users', async () => {
      const db = getDb();
      return db
        .select({ id: users.id, householdId: users.householdId })
        .from(users)
        .where(eq(users.isActive, true));
    });
    const results: { userId: string; linesCount: number; activeCount: number }[] = [];
    for (const u of activeUsers) {
      const r = await step.run(`rebuild-${u.id}`, () => rebuildUserTasteInDb(u.householdId, u.id));
      results.push({ userId: u.id, linesCount: r.linesCount, activeCount: r.activeCount });
    }
    return { usersProcessed: results.length, results };
  },
);

export const functions = [
  easyIntakeJob,
  buildOutfitsJob,
  judgeWatchlistJob,
  discoverShoppingJob,
  generateTryonJob,
  checkWorkerConnection,
  rebuildTasteJob,
  rebuildTasteNightlyJob,
  cleanItemPhotoJob,
  priceWatchJob,
  ...evalLoopFunctions,
];

