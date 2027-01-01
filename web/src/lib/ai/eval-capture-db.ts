// Dec 23: saves the eval cases that lib/ai/eval-capture.ts maps from feedback. Captured cases are
// approved on the spot (his feedback is the label) and 1 in 5 goes to the frozen holdout, by case id.
// Every call is best effort: a failed capture never blocks the feedback that made it.

import { randomUUID } from 'crypto';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { withTenantContext } from '@/db';
import { aiOutputs, aiRuns, evalCases, feedbackEvents, outfits } from '@/db/schema';
import { assignHoldoutDeterministic } from './eval-capture';
import { buildSliceTags } from './slices';
import {
  CAPTURE_EVENTS,
  evalCaseFromFeedback,
  judgeNewCase,
  tryonKeptCase,
  wearPickCase,
  type CapturedCase,
  type ExistingCase,
  type FeedbackForCapture,
} from './eval-capture';

type Tx = Parameters<Parameters<typeof withTenantContext>[2]>[0];

function tryonSlices(o: { layer: string | null; occasion?: string | null; weather?: string | null; category?: string | null }) {
  return buildSliceTags({ job: 'generate_tryon', occasion: o.occasion ?? null, weather: o.weather ?? null, category: o.category ?? null, layer: o.layer ?? 'Base' }) as unknown as Record<string, unknown>;
}

/** Approved cases a new case of this kind is compared with (its own kind, and the opposite look kind). */
async function comparableCases(tx: Tx, householdId: string, userId: string, sourceKind: string): Promise<ExistingCase[]> {
  const kinds = sourceKind === 'look_kept' ? ['look_kept', 'look_rejected'] : sourceKind === 'look_rejected' ? ['look_rejected', 'look_kept'] : [sourceKind];
  const rows = await tx
    .select({ id: evalCases.id, sourceKind: evalCases.sourceKind, sliceTags: evalCases.sliceTags, goldLabel: evalCases.goldLabel, inputSnapshot: evalCases.inputSnapshot })
    .from(evalCases)
    .where(and(
      eq(evalCases.householdId, householdId),
      eq(evalCases.userId, userId),
      eq(evalCases.status, 'approved'),
      inArray(evalCases.sourceKind, kinds),
    ));
  return rows as ExistingCase[];
}

/**
 * Saves one approved case when it adds something new (judgeNewCase), and retires the older cases it
 * contradicts. Returns false when the case was redundant or the output already has one of that kind.
 */
export async function insertCapturedCase(tx: Tx, householdId: string, userId: string, c: CapturedCase): Promise<boolean> {
  const decision = judgeNewCase(c, await comparableCases(tx, householdId, userId, c.sourceKind));
  if (!decision.keep) return false;
  const id = randomUUID();
  const now = new Date();
  const rows = await tx
    .insert(evalCases)
    .values({
      id,
      householdId,
      userId,
      job: c.job,
      sourceOutputId: c.outputId,
      sourceEventId: c.eventId,
      sourceKind: c.sourceKind,
      status: 'approved',
      isHoldout: assignHoldoutDeterministic(id),
      priority: c.priority,
      sliceTags: c.sliceTags,
      inputSnapshot: c.inputSnapshot,
      goldLabel: c.goldLabel,
      notes: `${c.notes} (${decision.why})`,
      approvedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: evalCases.id });
  if (rows.length && decision.retireIds.length) {
    await tx
      .update(evalCases)
      .set({ status: 'retired', notes: sql`${evalCases.notes} || ' Retired: he changed his mind.'`, updatedAt: now })
      .where(and(eq(evalCases.householdId, householdId), inArray(evalCases.id, decision.retireIds)));
  }
  return rows.length > 0;
}

const feedbackSelect = {
  eventId: feedbackEvents.id,
  outputId: feedbackEvents.outputId,
  event: feedbackEvents.event,
  reasons: feedbackEvents.reasons,
  newValue: feedbackEvents.newValue,
  learnable: feedbackEvents.learnable,
  job: aiOutputs.job,
  kind: aiOutputs.kind,
  aiValue: aiOutputs.aiValue,
  fieldName: aiOutputs.fieldName,
  occasion: aiOutputs.occasion,
  weather: aiOutputs.weather,
  category: aiOutputs.category,
  layer: aiOutputs.layer,
  priceBand: aiOutputs.priceBand,
  patternType: aiOutputs.patternType,
  recommendation: aiOutputs.recommendation,
  runInputSnapshot: aiRuns.inputSnapshot,
  runModel: aiRuns.model,
};

/** Live capture for one feedback event, inside the transaction that saved it. */
export async function captureFeedbackEvent(tx: Tx, householdId: string, userId: string, eventId: string): Promise<boolean> {
  const [row] = await tx
    .select(feedbackSelect)
    .from(feedbackEvents)
    .innerJoin(aiOutputs, eq(aiOutputs.id, feedbackEvents.outputId))
    .leftJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
    .where(and(eq(feedbackEvents.householdId, householdId), eq(feedbackEvents.id, eventId)))
    .limit(1);
  if (!row) return false;
  const c = evalCaseFromFeedback(row as FeedbackForCapture);
  return c ? insertCapturedCase(tx, householdId, userId, c) : false;
}

/** The current try-on photos of an outfit the person just kept. */
export async function captureTryonKept(householdId: string, userId: string, outfitId: string): Promise<number> {
  try {
    return await withTenantContext(householdId, userId, async (tx) => {
      const rows = await tx
        .select({ id: aiOutputs.id, layer: aiOutputs.layer, aiValue: aiOutputs.aiValue, runInputSnapshot: aiRuns.inputSnapshot, occasion: aiOutputs.occasion, weather: aiOutputs.weather, category: aiOutputs.category })
        .from(aiOutputs)
        .leftJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
        .where(and(eq(aiOutputs.householdId, householdId), eq(aiOutputs.outfitId, outfitId), eq(aiOutputs.kind, 'tryon_image')))
        .orderBy(desc(aiOutputs.createdAt))
        .limit(6);
      const seenLayers = new Set<string>();
      let saved = 0;
      for (const r of rows) {
        const layer = r.layer ?? 'Base';
        if (seenLayers.has(layer)) continue;
        seenLayers.add(layer);
        const c = tryonKeptCase({ outputId: r.id, outfitId, aiValue: r.aiValue, runInputSnapshot: r.runInputSnapshot, sliceTags: tryonSlices(r) });
        if (await insertCapturedCase(tx, householdId, userId, c)) saved += 1;
      }
      return saved;
    });
  } catch {
    return 0;
  }
}

/** "How it's worn" picks for the try-on photos just made. */
export async function captureWearPicks(
  householdId: string,
  userId: string,
  outputs: { outputId: string; outfitId: string; aiValue: unknown; layer: string | null }[],
  wearLines: string[],
): Promise<number> {
  if (!wearLines.length || !outputs.length) return 0;
  try {
    return await withTenantContext(householdId, userId, async (tx) => {
      let saved = 0;
      for (const o of outputs) {
        const c = wearPickCase({ ...o, sliceTags: { job: 'generate_tryon', layer: o.layer ?? 'Base' } }, wearLines);
        if (c && (await insertCapturedCase(tx, householdId, userId, c))) saved += 1;
      }
      return saved;
    });
  } catch {
    return 0;
  }
}

export interface BackfillCounts {
  byKind: Record<string, number>;
  skippedNoReason: number;
  alreadyCases: number;
  /** Left out as repeats of a scenario already covered. */
  redundant: number;
  saved: number;
}

/**
 * Turns past feedback into cases the same way the live capture does. With dryRun it only counts.
 * Used by the eval-capture-backfill job, which runs only when asked.
 */
export async function backfillEvalCases(
  householdId: string,
  userId: string,
  opts: { since: Date; dryRun: boolean },
): Promise<BackfillCounts> {
  return withTenantContext(householdId, userId, async (tx) => {
    const counts: BackfillCounts = { byKind: {}, skippedNoReason: 0, alreadyCases: 0, redundant: 0, saved: 0 };
    const existing = await tx
      .select({ id: evalCases.id, outputId: evalCases.sourceOutputId, sourceKind: evalCases.sourceKind, status: evalCases.status, sliceTags: evalCases.sliceTags, goldLabel: evalCases.goldLabel, inputSnapshot: evalCases.inputSnapshot, userId: evalCases.userId })
      .from(evalCases)
      .where(eq(evalCases.householdId, householdId));
    const have = new Set(existing.map((e) => `${e.outputId}|${e.sourceKind}`));
    // Oldest first, so a later change of mind retires the earlier case, as it would have live.
    let sim: ExistingCase[] = existing.filter((e) => e.status === 'approved' && e.userId === userId) as ExistingCase[];
    const pending: CapturedCase[] = [];
    const add = (c: CapturedCase) => {
      const key = `${c.outputId}|${c.sourceKind}`;
      if (have.has(key)) {
        counts.alreadyCases += 1;
        return;
      }
      have.add(key);
      pending.push(c);
    };
    const events = await tx
      .select(feedbackSelect)
      .from(feedbackEvents)
      .innerJoin(aiOutputs, eq(aiOutputs.id, feedbackEvents.outputId))
      .leftJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
      .where(and(
        eq(feedbackEvents.householdId, householdId),
        eq(feedbackEvents.userId, userId),
        gte(feedbackEvents.createdAt, opts.since),
        inArray(feedbackEvents.event, [...CAPTURE_EVENTS]),
      ))
      .orderBy(feedbackEvents.createdAt);
    for (const ev of events) {
      const c = evalCaseFromFeedback(ev as FeedbackForCapture);
      if (c) add(c);
      else if ((ev.event === 'rejected' && ev.kind === 'look') || (ev.event === 'passed' && ev.kind === 'pick')) counts.skippedNoReason += 1;
    }

    // Try-on photos with "How it's worn" picks.
    const worn = await tx
      .select({ id: aiOutputs.id, outfitId: aiOutputs.outfitId, layer: aiOutputs.layer, aiValue: aiOutputs.aiValue, snap: aiRuns.inputSnapshot })
      .from(aiOutputs)
      .innerJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
      .where(and(
        eq(aiOutputs.householdId, householdId),
        eq(aiOutputs.userId, userId),
        eq(aiOutputs.kind, 'tryon_image'),
        gte(aiOutputs.createdAt, opts.since),
        sql`jsonb_array_length(coalesce(${aiRuns.inputSnapshot}->'wear','[]'::jsonb)) > 0`,
      ))
      .orderBy(aiOutputs.createdAt);
    for (const w of worn) {
      const wear = ((w.snap as { wear?: unknown } | null)?.wear ?? []) as string[];
      const c = wearPickCase({ outputId: w.id, outfitId: w.outfitId ?? '', aiValue: w.aiValue, runInputSnapshot: w.snap, sliceTags: { job: 'generate_tryon', layer: w.layer ?? 'Base' } }, wear);
      if (c) add(c);
    }

    // The current try-on of each kept outfit.
    const kept = await tx
      .select({ id: aiOutputs.id, outfitId: aiOutputs.outfitId, layer: aiOutputs.layer, aiValue: aiOutputs.aiValue, snap: aiRuns.inputSnapshot, occasion: aiOutputs.occasion, weather: aiOutputs.weather, category: aiOutputs.category })
      .from(aiOutputs)
      .innerJoin(outfits, and(eq(outfits.id, aiOutputs.outfitId), eq(outfits.isLocked, true)))
      .leftJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
      .where(and(eq(aiOutputs.householdId, householdId), eq(aiOutputs.userId, userId), eq(aiOutputs.kind, 'tryon_image')))
      .orderBy(desc(aiOutputs.createdAt));
    const keptSeen = new Set<string>();
    const newestKept = kept.filter((k) => {
      const key = `${k.outfitId}|${k.layer ?? 'Base'}`;
      if (!k.outfitId || keptSeen.has(key)) return false;
      keptSeen.add(key);
      return true;
    });
    for (const k0 of newestKept.reverse()) {
      const k = { ...k0, outfitId: k0.outfitId!, sliceTags: tryonSlices(k0) };
      add(tryonKeptCase({ outputId: k.id, outfitId: k.outfitId, aiValue: k.aiValue, runInputSnapshot: k.snap, sliceTags: k.sliceTags }));
    }

    for (const c of pending) {
      const d = judgeNewCase(c, sim);
      if (!d.keep) {
        counts.redundant += 1;
        continue;
      }
      counts.byKind[c.sourceKind] = (counts.byKind[c.sourceKind] ?? 0) + 1;
      sim = sim.filter((e) => !d.retireIds.includes(e.id));
      sim.push({ ...c, id: `${c.outputId}|${c.sourceKind}` });
      if (!opts.dryRun && (await insertCapturedCase(tx, householdId, userId, c))) counts.saved += 1;
    }
    return counts;
  });
}
