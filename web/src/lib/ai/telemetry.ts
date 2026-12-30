import { createHash } from 'crypto';
import { inAssistantCall } from '@/lib/mcp/context';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb, withTenantContext } from '@/db';
import { activityLog, aiOutputs, aiRuns, feedbackEvents, items, itemScenarios, jobRolloutConfigs, scenarios } from '@/db/schema';
import { inngest } from '@/inngest/client';
import type { GeminiUsage } from './gemini';
import type { LinkVerdict } from './links';
import { buildSliceTags } from './slices';
import { pickRolloutVariant } from './eval-loop';
import { CAPTURE_EVENTS } from './eval-capture';
import { captureFeedbackEvent } from './eval-capture-db';
import { autoOccasion } from '../auto-occasion';

export interface TelemetryFailureStats {
  recordAiRunFailures: number;
  recordAiOutputFailures: number;
  recordFeedbackEventFailures: number;
  totalFailures: number;
  lastFailureAt: string | null;
  lastFailureOp: string | null;
}

const telemetryFailures = {
  recordAiRun: 0,
  recordAiOutput: 0,
  recordFeedbackEvent: 0,
  lastFailureAt: null as string | null,
  lastFailureOp: null as string | null,
};

function countTelemetryFailure(op: 'recordAiRun' | 'recordAiOutput' | 'recordFeedbackEvent', err: unknown) {
  telemetryFailures[op] += 1;
  telemetryFailures.lastFailureAt = new Date().toISOString();
  telemetryFailures.lastFailureOp = op;
  console.warn(`[telemetry] ${op} failed (count=${telemetryFailures[op]}):`, err);
}

export function getTelemetryFailureStats(): TelemetryFailureStats {
  return {
    recordAiRunFailures: telemetryFailures.recordAiRun,
    recordAiOutputFailures: telemetryFailures.recordAiOutput,
    recordFeedbackEventFailures: telemetryFailures.recordFeedbackEvent,
    totalFailures:
      telemetryFailures.recordAiRun +
      telemetryFailures.recordAiOutput +
      telemetryFailures.recordFeedbackEvent,
    lastFailureAt: telemetryFailures.lastFailureAt,
    lastFailureOp: telemetryFailures.lastFailureOp,
  };
}

/**
 * Look up per-job rollout config (DB-backed canary/stable) and choose promptVersion + model.
 * Falls back cleanly to defaults when no config row exists or the DB lookup fails.
 */
export async function resolveJobRollout(input: {
  householdId: string;
  userId?: string;
  job: string;
  defaultPromptVersion: string;
  defaultModel: string;
  seedKey: string;
}): Promise<{ promptVersion: string; model: string; isCandidate: boolean }> {
  try {
    const cfg = await withTenantContext(input.householdId, input.userId ?? '', async (tx) => {
      const [row] = await tx
        .select()
        .from(jobRolloutConfigs)
        .where(
          and(
            eq(jobRolloutConfigs.householdId, input.householdId),
            eq(jobRolloutConfigs.job, input.job),
          ),
        )
        .limit(1);
      return row ?? null;
    });
    const picked = pickRolloutVariant(cfg, input.seedKey);
    if (picked) return picked;
  } catch {
    // Non-fatal: always fall back to default prompt & model.
  }
  return {
    promptVersion: input.defaultPromptVersion,
    model: input.defaultModel,
    isCandidate: false,
  };
}

export type AiTrigger = 'auto' | 'user' | 'retry' | 'fix';
export type AiRunStatus = 'ok' | 'failed' | 'no_output';
export type AiOutputKind = 'intake_field' | 'look' | 'judgment' | 'pick' | 'tryon_image';
export type AiOutputSource = 'build_outfits' | 'watchlist_judge' | 'discover' | 'intake' | 'tryon' | 'human';
export type FeedbackEventType =
  | 'seen'
  | 'edited'
  | 'rejected'
  | 'redo'
  | 'saved'
  | 'liked'
  | 'passed'
  | 'bought'
  | 'cleared'
  | 'link_checked'
  | 'fix_requested'
  // Dec 30: blind grading is removed; older 'graded' events stay readable.
  | 'graded';

export type LinkCheckResult = 'valid' | 'dead' | 'wrong_product' | 'price_mismatch' | 'blocked';

export const PROMPT_VERSIONS = {
  easy_intake: 'intake-v2',
  build_outfits: 'outfits-v4',
  judge_watchlist: 'watchlist-v4',
  discover_shopping: 'discovery-v3',
  generate_tryon: 'tryon-v2.1',
} as const;

export function priceBand(priceCents: number | null | undefined): string {
  if (priceCents === null || priceCents === undefined || !Number.isFinite(priceCents)) return 'unknown';
  const dollars = priceCents / 100;
  if (dollars < 25) return '<$25';
  if (dollars < 50) return '$25-$50';
  if (dollars < 100) return '$50-$100';
  if (dollars < 200) return '$100-$200';
  return '$200+';
}

export interface WatchlistJudgeInput {
  priceCents: number | null | undefined;
  currency: string | null | undefined;
  category: string;
  layer: string;
  color: string;
  scenarioIds: string[];
}

/**
 * Deterministic hash of the judged fields only (price, category, layer, color, scenarios).
 * Editing notes/name/shortName intentionally does NOT change this hash.
 */
export function watchlistInputHash(input: WatchlistJudgeInput): string {
  const canonical = JSON.stringify({
    priceCents: input.priceCents ?? null,
    currency: (input.currency ?? 'USD').trim().toUpperCase(),
    category: input.category,
    layer: input.layer,
    color: input.color.trim().toLowerCase(),
    scenarioIds: [...new Set(input.scenarioIds)].sort(),
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

/**
 * Extract structured product price (cents) from productFactsFromHtml() text without a model call.
 */
export function extractStructuredPriceCents(factsText: string | undefined): number | null {
  if (!factsText) return null;
  const match = factsText.match(/price:\s*\$?\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

/**
 * Maps verifyProductLink output + expected price to the 5 metric buckets:
 * valid | dead | wrong_product | price_mismatch | blocked
 */
export function classifyLinkCheck(
  verdict: LinkVerdict,
  expectedPriceCents: number | null,
  factsText: string | undefined,
): { result: LinkCheckResult; observedPriceCents: number | null; usedStructuredData: boolean } {
  if (verdict === 'dead' || verdict === 'missing' || verdict === 'invalid') {
    return { result: 'dead', observedPriceCents: null, usedStructuredData: false };
  }
  if (verdict === 'unverifiable' || verdict === 'redirect_link') {
    return { result: 'blocked', observedPriceCents: null, usedStructuredData: false };
  }
  if (verdict === 'off_brand' || verdict === 'not_product') {
    return { result: 'wrong_product', observedPriceCents: null, usedStructuredData: false };
  }
  const observed = extractStructuredPriceCents(factsText);
  if (expectedPriceCents !== null && expectedPriceCents > 0 && observed !== null) {
    const delta = Math.abs(observed - expectedPriceCents);
    // Allow minor rounding / promo variance up to max($2, 10%)
    const tolerance = Math.max(200, Math.round(expectedPriceCents * 0.1));
    if (delta > tolerance) {
      return { result: 'price_mismatch', observedPriceCents: observed, usedStructuredData: true };
    }
  }
  return { result: 'valid', observedPriceCents: observed, usedStructuredData: observed !== null };
}

export async function recordAiRun(input: {
  job: string;
  householdId: string;
  userId: string;
  trigger: AiTrigger;
  model: string;
  promptVersion: string;
  usage?: Partial<GeminiUsage>;
  costUsd?: number;
  latencyMs: number;
  status: AiRunStatus;
  error?: string | null;
  parentOutputId?: string | null;
  inputSnapshot?: Record<string, unknown> | null;
}): Promise<string | null> {
  try {
    const u = input.usage ?? {};
    const row = await withTenantContext(input.householdId, input.userId, async (tx) => {
      const [inserted] = await tx
        .insert(aiRuns)
        .values({
          job: input.job,
          householdId: input.householdId,
          userId: input.userId,
          trigger: input.trigger,
          model: input.model,
          promptVersion: input.promptVersion,
          inputTokens: u.inputTokens ?? 0,
          outputTokens: u.outputTokens ?? 0,
          thinkingTokens: u.thoughtTokens ?? 0,
          cachedTokens: u.cachedTokens ?? 0,
          toolTokens: u.toolTokens ?? 0,
          searchQueries: u.searchQueries ?? 0,
          costUsd: (input.costUsd ?? 0).toFixed(6),
          latencyMs: Math.max(0, Math.round(input.latencyMs)),
          status: input.status,
          error: input.error ?? null,
          parentOutputId: input.parentOutputId ?? null,
          inputSnapshot: input.inputSnapshot ?? null,
        })
        .returning({ id: aiRuns.id });
      return inserted;
    });
    return row?.id ?? null;
  } catch (err) {
    countTelemetryFailure('recordAiRun', err);
    return null;
  }
}

export async function recordAiOutput(input: {
  runId: string | null;
  householdId: string;
  userId: string;
  job: string;
  kind: AiOutputKind;
  itemId?: string | null;
  outfitId?: string | null;
  anchorItemId?: string | null;
  parentOutputId?: string | null;
  attemptNumber?: number;
  patternType?: string | null;
  source: AiOutputSource;
  aiValue: Record<string, unknown>;
  inputHash?: string | null;
  fieldName?: string | null;
  sourceHadValue?: boolean | null;
  occasion?: string | null;
  weather?: string | null;
  category?: string | null;
  layer?: string | null;
  brand?: string | null;
  priceBand?: string | null;
  recommendation?: string | null;
  checkFlags?: string[];
  supersedePriorForItem?: boolean;
}): Promise<string | null> {
  try {
    const slice = buildSliceTags({
      job: input.job,
      occasion: input.occasion ?? null,
      weather: input.weather ?? null,
      category: input.category ?? null,
      layer: input.layer ?? null,
      priceBand: input.priceBand ?? null,
      patternType: input.patternType ?? null,
      recommendation: input.recommendation ?? null,
    });
    const row = await withTenantContext(input.householdId, input.userId, async (tx) => {
      const [inserted] = await tx
        .insert(aiOutputs)
        .values({
          runId: input.runId,
          householdId: input.householdId,
          userId: input.userId,
          job: input.job,
          kind: input.kind,
          itemId: input.itemId ?? null,
          outfitId: input.outfitId ?? null,
          anchorItemId: input.anchorItemId ?? null,
          parentOutputId: input.parentOutputId ?? null,
          attemptNumber: input.attemptNumber ?? 1,
          patternType: slice.pattern_type,
          source: input.source,
          aiValue: input.aiValue,
          inputHash: input.inputHash ?? null,
          fieldName: input.fieldName ?? null,
          sourceHadValue: input.sourceHadValue ?? null,
          occasion: slice.occasion,
          weather: slice.weather,
          category: slice.category,
          layer: slice.layer,
          brand: input.brand ?? null,
          priceBand: slice.price_band,
          recommendation: slice.recommendation,
          checkFlags: input.checkFlags ?? [],
        })
        .returning({ id: aiOutputs.id });

      if (inserted && input.supersedePriorForItem && input.itemId) {
        await tx
          .update(aiOutputs)
          .set({ supersededByOutputId: inserted.id })
          .where(
            and(
              eq(aiOutputs.householdId, input.householdId),
              eq(aiOutputs.itemId, input.itemId),
              eq(aiOutputs.kind, input.kind),
              isNull(aiOutputs.supersededByOutputId),
              sql`${aiOutputs.id} <> ${inserted.id}::uuid`,
            ),
          );
      }
      return inserted;
    });

    return row?.id ?? null;
  } catch (err) {
    countTelemetryFailure('recordAiOutput', err);
    return null;
  }
}

export async function recordFeedbackEvent(input: {
  outputId: string;
  householdId: string;
  userId: string;
  event: FeedbackEventType;
  reasons?: string[];
  newValue?: Record<string, unknown> | null;
  surface?: string;
  learnable?: 'full' | 'finicky' | null;
}): Promise<boolean> {
  try {
    const values = {
      outputId: input.outputId,
      householdId: input.householdId,
      userId: input.userId,
      event: input.event,
      reasons: input.reasons ?? [],
      newValue: input.newValue ?? null,
      surface: input.surface ?? 'pwa',
      ...(input.learnable !== undefined ? { learnable: input.learnable } : {}),
    };
    const eventId = await withTenantContext(input.householdId, input.userId, async (tx) => {
      if (input.event === 'seen') {
        await tx.insert(feedbackEvents).values(values).onConflictDoNothing();
        return null;
      }
      const [row] = await tx.insert(feedbackEvents).values(values).returning({ id: feedbackEvents.id });
      return row?.id ?? null;
    });
    // Dec 23 (capture): feedback that carries a label becomes an approved eval case right away.
    // Its own transaction, so a failed capture never loses the feedback.
    if (eventId && (CAPTURE_EVENTS as readonly string[]).includes(input.event)) {
      await withTenantContext(input.householdId, input.userId, (tx) =>
        captureFeedbackEvent(tx, input.householdId, input.userId, eventId),
      ).catch((err) => countTelemetryFailure('recordFeedbackEvent', err));
    }
    return true;
  } catch (err) {
    countTelemetryFailure('recordFeedbackEvent', err);
    return false;
  }
}

/**
 * Point an AI output at the item it became (Find items pick -> watchlist item), so Keep / Hide /
 * To wardrobe and "seen" on that item reach the pick's metrics. Never throws.
 */
export async function linkOutputToItem(input: {
  outputId: string;
  itemId: string;
  householdId: string;
  userId?: string;
}): Promise<boolean> {
  try {
    await withTenantContext(input.householdId, input.userId ?? '', async (tx) => {
      await tx
        .update(aiOutputs)
        .set({ itemId: input.itemId })
        .where(and(eq(aiOutputs.id, input.outputId), eq(aiOutputs.householdId, input.householdId)));
    });
    return true;
  } catch (err) {
    countTelemetryFailure('recordAiOutput', err);
    return false;
  }
}

export async function latestOutputForSubject(input: {
  householdId: string;
  userId?: string;
  kind: AiOutputKind;
  itemId?: string;
  outfitId?: string;
}): Promise<typeof aiOutputs.$inferSelect | null> {
  try {
    return await withTenantContext(input.householdId, input.userId ?? '', async (tx) => {
      const conds = [
        eq(aiOutputs.householdId, input.householdId),
        eq(aiOutputs.kind, input.kind),
      ];
      if (input.itemId) conds.push(eq(aiOutputs.itemId, input.itemId));
      if (input.outfitId) conds.push(eq(aiOutputs.outfitId, input.outfitId));
      const [row] = await tx
        .select()
        .from(aiOutputs)
        .where(and(...conds))
        .orderBy(desc(aiOutputs.createdAt))
        .limit(1);
      return row ?? null;
    });
  } catch {
    return null;
  }
}

/** Match feedback and lineage to the actual image, not the latest other-layer output. */
export async function tryonOutputForMedia(input:{householdId:string;userId:string;outfitId:string;mediaAssetId:string}){
  try{
    return await withTenantContext(input.householdId,input.userId,async tx=>{
      const [row]=await tx.select().from(aiOutputs).where(and(
        eq(aiOutputs.householdId,input.householdId),eq(aiOutputs.userId,input.userId),
        eq(aiOutputs.kind,'tryon_image'),eq(aiOutputs.outfitId,input.outfitId),
        sql`${aiOutputs.aiValue}->>'mediaAssetId' = ${input.mediaAssetId}`,
      )).orderBy(desc(aiOutputs.createdAt)).limit(1);
      return row??null;
    });
  }catch{return null}
}

/**
 * Dec 30 (his pick, from the simplicity audit): one way to make outfits. A new Shop item gets its 2 outfits from the
 * same Generate as everything else, with the item on the board, so the same checks apply. It runs for the item's own
 * occasion (its first tag, else the first active occasion that isn't Home), in the item's weather, without try-ons.
 * Skips when outfits were already made for the same item details (unless force = true).
 */
export async function enqueueWatchlistJudge(input: {
  householdId: string;
  userId: string;
  itemId: string;
  itemName: string;
  inputHash: string;
  trigger: AiTrigger;
  force?: boolean;
  scenarioId?: string | null;
  batchId?: string;
}): Promise<{ enqueued: boolean; runId?: string; reason?: string }> {
  // Dec 27: an assistant's call never starts the stylist's own AI (his rule); the assistant styles on its own budget.
  if (inAssistantCall()) return { enqueued: false, reason: 'assistant_call' };
  try {
    const db = getDb();
    if (!input.force && !input.scenarioId) {
      const [existing] = await db
        .select({ id: activityLog.id })
        .from(activityLog)
        .where(
          and(
            eq(activityLog.householdId, input.householdId),
            eq(activityLog.itemId, input.itemId),
            inArray(activityLog.jobName, ['judge_watchlist', 'build_outfits']),
            sql`${activityLog.payload}->>'inputHash' = ${input.inputHash}`,
          ),
        )
        .limit(1);
      if (existing) return { enqueued: false, reason: 'already_generated_same_hash' };
    }
    const [item] = await db.select({ weatherMode: items.weatherMode }).from(items).where(and(eq(items.id, input.itemId), eq(items.householdId, input.householdId))).limit(1);
    const tags = await db.select({ scenarioId: itemScenarios.scenarioId }).from(itemScenarios).where(eq(itemScenarios.itemId, input.itemId));
    const active = await db
      .select({ id: scenarios.id, slug: scenarios.slug })
      .from(scenarios)
      .where(and(eq(scenarios.householdId, input.householdId), eq(scenarios.isActive, true), or(eq(scenarios.userId, input.userId), isNull(scenarios.userId))))
      .orderBy(asc(scenarios.sortOrder), asc(scenarios.name));
    const scenarioId = autoOccasion({ wanted: input.scenarioId ?? null, tags: tags.map((t) => t.scenarioId), active });
    if (!scenarioId) return { enqueued: false, reason: 'no_occasion' };
    const weather = item?.weatherMode === 'Hot' || item?.weatherMode === 'Cold' ? item.weatherMode : null;

    const [run] = await db
      .insert(activityLog)
      .values({
        householdId: input.householdId,
        userId: input.userId,
        kind: 'agent_run',
        status: 'queued',
        title: `Generating outfits: ${input.itemName}`,
        jobName: 'build_outfits',
        triggerSource: input.trigger === 'auto' ? 'auto' : 'pwa',
        itemId: input.itemId,
        payload: {
          trigger: input.trigger,
          inputHash: input.inputHash,
          scenarioId,
          anchorItemId: input.itemId,
          count: 2,
          autoTryon: false,
          ...(weather ? { weather } : {}),
          ...(input.batchId ? { batchId: input.batchId } : {}),
        },
      })
      .returning({ id: activityLog.id });

    await inngest.send({
      name: 'wardrobe/outfits.build',
      data: {
        runId: run.id,
        householdId: input.householdId,
        userId: input.userId,
        scenarioId,
        weather,
        anchorItemId: input.itemId,
        keepItemIds: [],
        skipKinds: [],
        count: 2,
        note: '',
        trigger: input.trigger,
      },
    });
    return { enqueued: true, runId: run.id };
  } catch (err) {
    console.warn('[telemetry] enqueueWatchlistJudge failed:', err);
    return { enqueued: false, reason: err instanceof Error ? err.message : 'dispatch_failed' };
  }
}

