import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inngest } from './client';
import { getDb, withTenantContext } from '@/db';
import {
  aiOutputs,
  aiRuns,
  evalCases,
  evalResults,
  evalSyncReports,
  feedbackEvents,
  households,
  mediaAssets,
  policies,
  users,
} from '@/db/schema';
import {
  computeCorrelationEntry,
  computeDistributionReport,
  detectRepeatedReasons,
} from '@/lib/ai/eval-loop';
import { buildSliceTags, explodeSliceKeys, sliceDimensionKey } from '@/lib/ai/slices';
import { PROMPT_VERSIONS, classifyLinkCheck } from '@/lib/ai/telemetry-core';
import { generateJson, toGeminiSchema } from '@/lib/ai/gemini';
import { resolveRedirect, verifyProductLink } from '@/lib/ai/links';
import {
  buildDiscoveryPromptByVersion,
  buildIntakePromptByVersion,
  buildOutfitPromptByVersion,
  buildWatchlistPromptByVersion,
} from '@/lib/ai/prompt-registry';
import { DiscoveryPicksSchemaV2, decodeWatchlistLook } from '@/lib/ai/prompts';
import { preflightCandidates, structureIssues, type GuardItem, type GuardOutfit } from '@/lib/validation';
import { getObjectBuffer } from '@/lib/r2';

async function getTargetHouseholds(householdId?: string): Promise<{ householdId: string; userId: string }[]> {
  const db = getDb();
  const hRows = householdId
    ? await db.select({ id: households.id }).from(households).where(eq(households.id, householdId))
    : await db.select({ id: households.id }).from(households);
  const targets: { householdId: string; userId: string }[] = [];
  for (const h of hRows) {
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.householdId, h.id), eq(users.isActive, true)))
      .limit(1);
    if (u) targets.push({ householdId: h.id, userId: u.id });
  }
  return targets;
}

function loadSyntheticManifestCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const candidates = [
    join(process.cwd(), 'evals', 'results', 'manifest.json'),
    join(process.cwd(), 'web', 'evals', 'results', 'manifest.json'),
  ];
  const file = candidates.find((p) => existsSync(p));
  if (!file) return counts;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { countsBySlice?: Record<string, number> };
    for (const [k, v] of Object.entries(parsed.countsBySlice ?? {})) {
      counts.set(k, Number(v) || 0);
    }
  } catch {
    // Non-fatal fallback
  }
  return counts;
}

const INTAKE_FIELD_TO_KEY: Record<string, string> = {
  brand: 'brandName',
  category: 'category',
  layer: 'layer',
  color: 'color',
  size: 'sizeLabel',
  price: 'priceCents',
  weather: 'weatherMode',
};

function valuesMatch(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

const TryonFixJudgeSchema = z.object({
  issueFixed: z.boolean().describe('true if the specific issue mentioned in the note/tags is clearly fixed'),
  nothingElseBroke: z.boolean().describe('true if identity, other garments, and realism stayed intact'),
  reason: z.string(),
});

// ───────────────────────────────────────────────────────────────────────────
// 5. Weekly Distribution Report (prod share last 4w vs synthetic + approved evals)
// ───────────────────────────────────────────────────────────────────────────

export const evalDistributionReportJob = inngest.createFunction(
  { id: 'eval-distribution-report', retries: 1 },
  [{ cron: '0 6 * * 1' }, { event: 'eval/distribution.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string };
    return step.run('compute-distribution-report', async () => {
      const targets = await getTargetHouseholds(data.householdId);
      const manifestCounts = loadSyntheticManifestCounts();
      const periodEnd = new Date();
      const periodStart = new Date(periodEnd.getTime() - 28 * 24 * 60 * 60 * 1000);
      const created: string[] = [];

      for (const { householdId, userId } of targets) {
        await withTenantContext(householdId, userId, async (tx) => {
          const [prodRows, privateApproved] = await Promise.all([
            tx
              .select({
                job: aiOutputs.job,
                occasion: aiOutputs.occasion,
                weather: aiOutputs.weather,
                category: aiOutputs.category,
                layer: aiOutputs.layer,
                priceBand: aiOutputs.priceBand,
                patternType: aiOutputs.patternType,
                recommendation: aiOutputs.recommendation,
              })
              .from(aiOutputs)
              .where(and(eq(aiOutputs.householdId, householdId), gte(aiOutputs.createdAt, periodStart))),
            tx
              .select({ job: evalCases.job, sliceTags: evalCases.sliceTags })
              .from(evalCases)
              .where(and(eq(evalCases.householdId, householdId), eq(evalCases.status, 'approved'))),
          ]);

          const prodCounts = new Map<string, number>();
          const prodTotals = new Map<string, number>();
          for (const r of prodRows) {
            prodTotals.set(r.job, (prodTotals.get(r.job) ?? 0) + 1);
            const tags = buildSliceTags(r);
            for (const { key } of explodeSliceKeys(tags)) {
              prodCounts.set(key, (prodCounts.get(key) ?? 0) + 1);
            }
          }

          const evalCounts = new Map(manifestCounts);
          for (const c of privateApproved) {
            const t = (c.sliceTags ?? {}) as Record<string, string | null>;
            const tags = buildSliceTags({
              job: c.job,
              occasion: t.occasion ?? null,
              weather: t.weather ?? null,
              category: t.category ?? null,
              layer: t.layer ?? null,
              priceBand: t.price_band ?? null,
              patternType: t.pattern_type ?? null,
              recommendation: t.recommendation ?? null,
            });
            for (const { key } of explodeSliceKeys(tags)) {
              evalCounts.set(key, (evalCounts.get(key) ?? 0) + 1);
            }
          }

          const rows = computeDistributionReport(prodCounts, prodTotals, evalCounts);
          const flaggedSlices = rows.filter((r) => r.isHarvestTarget);

          const [report] = await tx
            .insert(evalSyncReports)
            .values({
              householdId,
              reportType: 'distribution',
              periodStart,
              periodEnd,
              payload: {
                totalProdOutputs: prodRows.length,
                totalPrivateApprovedCases: privateApproved.length,
                flaggedCount: flaggedSlices.length,
                flaggedSlices,
                slices: rows.slice(0, 200),
              },
            })
            .returning({ id: evalSyncReports.id });
          if (report) created.push(report.id);
        });
      }

      return { reportsCreated: created.length };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 6. Weekly Harvest (copies ai_runs.input_snapshot -> eval_cases, max 20/wk)
// ───────────────────────────────────────────────────────────────────────────

const MAX_HARVEST_PER_WEEK = 20;

export const evalHarvestJob = inngest.createFunction(
  { id: 'eval-harvest-cases', retries: 1 },
  [{ cron: '15 6 * * 1' }, { event: 'eval/harvest.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string; userId?: string };
    return step.run('harvest-hard-cases', async () => {
      const targets = await getTargetHouseholds(data.householdId);
      const since = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);
      let totalProposed = 0;

      for (const { householdId, userId } of targets) {
        await withTenantContext(householdId, userId, async (tx) => {
          const events = await tx
            .select({
              eventId: feedbackEvents.id,
              outputId: feedbackEvents.outputId,
              event: feedbackEvents.event,
              reasons: feedbackEvents.reasons,
              newValue: feedbackEvents.newValue,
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
              // REMOVE WITH OUTFIT_COMPARE_MODELS
              runModel: aiRuns.model,
            })
            .from(feedbackEvents)
            .innerJoin(aiOutputs, eq(aiOutputs.id, feedbackEvents.outputId))
            .leftJoin(aiRuns, eq(aiRuns.id, aiOutputs.runId))
            .where(
              and(
                eq(feedbackEvents.householdId, householdId),
                gte(feedbackEvents.createdAt, since),
                inArray(feedbackEvents.event, [
                  'edited',
                  'rejected',
                  'passed',
                  'bought',
                  'liked',
                  'link_checked',
                  'fix_requested',
                ]),
              ),
            )
            .orderBy(desc(feedbackEvents.createdAt))
            .limit(200);

          const candidates: {
            priority: number;
            sourceKind: string;
            job: string;
            outputId: string;
            eventId: string;
            sliceTags: Record<string, unknown>;
            inputSnapshot: Record<string, unknown>;
            goldLabel: Record<string, unknown>;
            notes: string;
          }[] = [];

          for (const ev of events) {
            const sliceTags = buildSliceTags({
              job: ev.job,
              occasion: ev.occasion,
              weather: ev.weather,
              category: ev.category,
              layer: ev.layer,
              priceBand: ev.priceBand,
              patternType: ev.patternType,
              recommendation: ev.recommendation,
            }) as unknown as Record<string, unknown>;
            // REMOVE WITH OUTFIT_COMPARE_MODELS
            const avSlot =
              ev.aiValue && typeof ev.aiValue === 'object'
                ? (ev.aiValue as { modelSlot?: string }).modelSlot
                : undefined;
            if (ev.job === 'build_outfits' && avSlot) {
              sliceTags.modelSlot = avSlot;
              if (ev.runModel) sliceTags.model = ev.runModel;
            }

            const baseInput =
              ev.runInputSnapshot && typeof ev.runInputSnapshot === 'object'
                ? { ...(ev.runInputSnapshot as Record<string, unknown>) }
                : {};

            // Watchlist Buy / No buy verdicts are retired (Dec 21): the human decides Keep or Hide.
            if (ev.kind === 'tryon_image' && ev.event === 'fix_requested') {
              const nv = (ev.newValue ?? {}) as { note?: string };
              candidates.push({
                priority: 25,
                sourceKind: 'tryon_fix_fail',
                job: ev.job,
                outputId: ev.outputId,
                eventId: ev.eventId,
                sliceTags,
                inputSnapshot: { ...baseInput, aiValue: ev.aiValue, fixTags: ev.reasons, fixNote: nv.note ?? '' },
                goldLabel: { grade: 'fail', tags: ev.reasons, note: nv.note ?? '' },
                notes: 'Try-on image required user fix.',
              });
            } else if (ev.kind === 'intake_field' && ev.event === 'edited') {
              const nv = (ev.newValue ?? {}) as { before?: unknown; after?: unknown };
              candidates.push({
                priority: 30,
                sourceKind: 'intake_correction',
                job: ev.job,
                outputId: ev.outputId,
                eventId: ev.eventId,
                sliceTags,
                inputSnapshot: { ...baseInput, fieldName: ev.fieldName, aiValue: ev.aiValue },
                goldLabel: { fieldName: ev.fieldName, correctedValue: nv.after ?? ev.newValue },
                notes: `Easy Add correction on ${ev.fieldName ?? 'field'}.`,
              });
            } else if (ev.kind === 'look' && (ev.event === 'rejected' || ev.event === 'edited') && !avSlot) {
              // Blind-compare looks (avSlot set) are saved as approved cases at grade time instead.
              candidates.push({
                priority: 40,
                sourceKind: ev.event === 'rejected' ? 'look_rejected' : 'look_edited',
                job: ev.job,
                outputId: ev.outputId,
                eventId: ev.eventId,
                sliceTags,
                inputSnapshot: { ...baseInput, aiValue: ev.aiValue },
                goldLabel: { outcome: ev.event, reasons: ev.reasons, editedTo: ev.newValue },
                notes: `Look ${ev.event} by user.`,
              });
            } else if (ev.kind === 'pick' && ev.event === 'passed') {
              // Find items pick the user hid: replay the same search and check it isn't suggested again.
              const av = (ev.aiValue ?? {}) as { brandName?: string; name?: string };
              candidates.push({
                priority: 45,
                sourceKind: 'discover_pick_hidden',
                job: ev.job,
                outputId: ev.outputId,
                eventId: ev.eventId,
                sliceTags,
                inputSnapshot: { ...baseInput, aiValue: ev.aiValue },
                goldLabel: { avoid: { brandName: av.brandName ?? '', name: av.name ?? '' }, reasons: ev.reasons },
                notes: 'Find items pick hidden by the user.',
              });
            } else if (ev.kind === 'pick' && ev.event === 'link_checked') {
              const nv = (ev.newValue ?? {}) as { result?: string };
              if (nv.result === 'dead' || nv.result === 'price_mismatch' || nv.result === 'wrong_product') {
                candidates.push({
                  priority: 50,
                  sourceKind: `discover_${nv.result}`,
                  job: ev.job,
                  outputId: ev.outputId,
                  eventId: ev.eventId,
                  sliceTags,
                  inputSnapshot: { ...baseInput, aiValue: ev.aiValue },
                  goldLabel: { linkResult: nv.result, details: nv },
                  notes: `Discover pick failed link check (${nv.result}).`,
                });
              }
            }
          }

          candidates.sort((a, b) => a.priority - b.priority);
          const batch = candidates.slice(0, MAX_HARVEST_PER_WEEK);
          for (const c of batch) {
            const inserted = await tx
              .insert(evalCases)
              .values({
                householdId,
                userId: data.userId ?? userId,
                job: c.job,
                sourceOutputId: c.outputId,
                sourceEventId: c.eventId,
                sourceKind: c.sourceKind,
                status: 'proposed',
                isHoldout: false,
                priority: c.priority,
                sliceTags: c.sliceTags,
                inputSnapshot: c.inputSnapshot,
                goldLabel: c.goldLabel,
                notes: c.notes,
              })
              .onConflictDoNothing()
              .returning({ id: evalCases.id });
            if (inserted.length) totalProposed += 1;
          }
        });
      }

      return { proposed: totalProposed };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 7. Private In-App Eval Runner (per-job replay + grading)
// ───────────────────────────────────────────────────────────────────────────

export const evalRunJob = inngest.createFunction(
  { id: 'eval-private-runner', retries: 1 },
  { event: 'eval/private.run' },
  async ({ event, step }) => {
    const data = event.data as {
      householdId: string;
      userId: string;
      job?: string;
      promptVersion?: string;
      model?: string;
      includeHoldout?: boolean;
    };
    return step.run('run-private-evals', async () => {
      const cases = await withTenantContext(data.householdId, data.userId, async (tx) => {
        const conds = [
          eq(evalCases.householdId, data.householdId),
          eq(evalCases.status, 'approved'),
        ];
        if (data.job) conds.push(eq(evalCases.job, data.job));
        if (data.includeHoldout === false) conds.push(eq(evalCases.isHoldout, false));
        return tx.select().from(evalCases).where(and(...conds)).limit(50);
      });

      const runGroupId = randomUUID();
      let passedCount = 0;

      for (const c of cases) {
        const promptVersion =
          data.promptVersion ??
          PROMPT_VERSIONS[c.job as keyof typeof PROMPT_VERSIONS] ??
          'unknown';
        const model = data.model ?? process.env.GEMINI_STYLE_MODEL ?? 'gemini-3.1-flash-lite';
        const t0 = Date.now();
        try {
          let passed = false;
          let score = 0;
          let inputTokens = 0;
          let outputTokens = 0;
          let thinkingTokens = 0;
          let cost = 0;
          let outputSnapshot: Record<string, unknown> = {};
          let dimensionScores: Record<string, unknown> = {};

          const snap = (c.inputSnapshot ?? {}) as Record<string, unknown>;
          const gold = (c.goldLabel ?? {}) as Record<string, unknown>;

          if (c.job === 'easy_intake') {
            // Compare ONLY the single corrected fieldName against gold.correctedValue
            const rawInput = typeof snap.rawInput === 'string' ? snap.rawInput : '';
            const photoMediaId = typeof snap.photoMediaId === 'string' ? snap.photoMediaId : null;
            if (!rawInput && !photoMediaId) {
              throw new Error('Missing rawInput and photo in harvested intake snapshot');
            }
            // Easy Add from a photo (redesign): send the same photo again.
            let inlineImages: { mimeType: string; data: string }[] | undefined;
            if (photoMediaId) {
              const [asset] = await withTenantContext(data.householdId, data.userId, (tx) =>
                tx.select().from(mediaAssets).where(eq(mediaAssets.id, photoMediaId)).limit(1),
              );
              if (!asset || asset.storageUrl.startsWith('http')) throw new Error('Easy Add photo not found in R2');
              const img = await getObjectBuffer(asset.storageUrl);
              inlineImages = [{ mimeType: img.mimeType, data: img.buffer.toString('base64') }];
            }
            const p = buildIntakePromptByVersion(promptVersion, {
              stage: (snap.stage === 'owned' ? 'owned' : 'watchlist'),
              rawInput,
              pageSnippet: typeof snap.pageSnippet === 'string' ? snap.pageSnippet : '',
              scenarios: Array.isArray(snap.scenarios) ? (snap.scenarios as { slug: string; name: string }[]) : [],
              knownBrands: Array.isArray(snap.knownBrands) ? (snap.knownBrands as string[]) : [],
            });
            const r = await generateJson({ model, temperature: 0, schema: p.schema, system: p.system, prompt: p.prompt, inlineImages });
            const norm = p.normalize(r.object) as unknown as Record<string, unknown>;
            inputTokens = r.usage.inputTokens;
            outputTokens = r.usage.outputTokens;
            thinkingTokens = r.usage.thoughtTokens;
            cost = r.costUsd;
            const fieldName = String(gold.fieldName ?? snap.fieldName ?? '');
            const key = INTAKE_FIELD_TO_KEY[fieldName] ?? fieldName;
            const predictedVal = norm[key];
            const expectedVal = gold.correctedValue;
            passed = valuesMatch(predictedVal, expectedVal);
            score = passed ? 1 : 0;
            dimensionScores = { fieldName, key, predictedVal, expectedVal };
            outputSnapshot = norm;
          } else if (c.job === 'judge_watchlist') {
            // Replay generates 2 valid outfits featuring the candidate (no AI verdict / no gaps).
            const target = snap.target as Parameters<typeof buildWatchlistPromptByVersion>[1]['target'] | undefined;
            if (!target) throw new Error('Missing target in harvested watchlist snapshot');
            const owned = (Array.isArray(snap.owned) ? snap.owned : []) as Parameters<typeof buildWatchlistPromptByVersion>[1]['owned'];
            const scenarios = (Array.isArray(snap.scenarios) ? snap.scenarios : []) as Parameters<typeof buildWatchlistPromptByVersion>[1]['scenarios'];
            const policiesList = (Array.isArray(snap.policies) ? snap.policies : []) as { kind: string; statement: string }[];
            const scenarioId = typeof snap.scenarioId === 'string' ? snap.scenarioId : null;

            const p = buildWatchlistPromptByVersion(promptVersion, { target, owned, policies: policiesList, scenarios, scenarioId });
            const r = await generateJson({ model, temperature: 0, schema: p.schema, system: p.system, prompt: p.prompt });
            inputTokens = r.usage.inputTokens;
            outputTokens = r.usage.outputTokens;
            thinkingTokens = r.usage.thoughtTokens;
            cost = r.costUsd;
            const obj = r.object as { looks?: { scenario: string; name: string; top: string | null; bottom: string | null; setOrOnePiece: string | null; shoes: string | null; warmLayer: string | null }[]; tentativeOutfits?: unknown[] };
            const lookCount = Array.isArray(obj.looks) ? obj.looks.length : Array.isArray(obj.tentativeOutfits) ? obj.tentativeOutfits.length : 0;
            const decodedLooks = Array.isArray(obj.looks)
              ? obj.looks.slice(0, 2).map((l) => decodeWatchlistLook(l, p))
              : [];
            const validLooks = decodedLooks.filter((l) => l.items.length >= 2 && !l.items.some((e) => e.itemId.startsWith('unknown:'))).length;
            const rejectedSig = [...new Set(((snap.aiValue as { items?: { itemId: string }[] } | undefined)?.items ?? []).map((e) => e.itemId))].sort().join('|');
            const reproducedRejected = rejectedSig.length > 0 && decodedLooks.some(
              (l) => [...new Set(l.items.map((e) => e.itemId))].sort().join('|') === rejectedSig,
            );
            const occasionOk = !scenarioId || decodedLooks.every((l) => l.scenarioId === scenarioId);
            const targetOk = decodedLooks.every((l) => l.items.some((e) => e.itemId === target.id));
            passed = lookCount >= 2 && validLooks >= 2 && !reproducedRejected && occasionOk && targetOk;
            score = (Math.min(2, validLooks) / 2) * (reproducedRejected || !occasionOk || !targetOk ? 0.5 : 1);
            dimensionScores = { lookCount, validLooks, reproducedRejected, occasionOk, targetOk };
            outputSnapshot = { lookCount, validLooks, reproducedRejected, occasionOk, targetOk };
          } else if (c.job === 'build_outfits') {
            // No structureIssues AND the rejected composition is not reproduced
            const guardItems = (Array.isArray(snap.guardItems) ? snap.guardItems : []) as GuardItem[];
            const scenarios = (Array.isArray(snap.scenarios) ? snap.scenarios : []) as { id: string; name: string; slug: string; weatherBand: string; brief?: string; targetOutfits: number; repeatCap: number; isActive?: boolean }[];
            const policiesList = (Array.isArray(snap.policies) ? snap.policies : []) as { kind: string; statement: string }[];
            if (!guardItems.length || !scenarios.length) {
              throw new Error('Missing guardItems/scenarios in harvested outfits snapshot');
            }
            const rejectedIds = new Set(
              ((snap.aiValue as { items?: { itemId: string }[] } | undefined)?.items ?? []).map((e) => e.itemId),
            );
            const rejectedSig = [...rejectedIds].sort().join('|');
            const p = buildOutfitPromptByVersion(promptVersion, {
              guardItems,
              shortNameById: new Map(guardItems.map((i) => [i.id, i.name ?? i.id])),
              guardOutfits: [] as GuardOutfit[],
              scenarios: scenarios.map((s) => ({ ...s, brief: s.brief ?? '', isActive: s.isActive ?? true })),
              targetScenarioId: typeof snap.targetScenarioId === 'string' ? snap.targetScenarioId : null,
              repeatCapOverall: 5,
              repeatExemptCats: ['Shoes'],
              policies: policiesList,
            }, {
              // Replay the user's Generate outfits inputs (redesign): weather, item that must be in every look, count, note.
              weather: snap.weather === 'Hot' || snap.weather === 'Cold' ? snap.weather : null,
              anchorItemId: typeof snap.anchorItemId === 'string' ? snap.anchorItemId : null,
              count: typeof snap.count === 'number' ? snap.count : undefined,
              note: typeof snap.note === 'string' ? snap.note : null,
              perScenario: 3,
            });
            const r = await generateJson({ model, schema: p.schema, system: p.system, prompt: p.prompt });
            inputTokens = r.usage.inputTokens;
            outputTokens = r.usage.outputTokens;
            thinkingTokens = r.usage.thoughtTokens;
            cost = r.costUsd;
            const decoded = p.decode(r.object as never);
            const itemById = new Map(guardItems.map((i) => [i.id, i]));
            const scenarioSlugById = new Map(scenarios.map((s) => [s.id, s.slug]));
            const badStructure = decoded.filter((o) => {
              const pieces = o.items
                .map((e) => itemById.get(e.itemId))
                .filter((x): x is GuardItem => Boolean(x));
              const isHome = (scenarioSlugById.get(o.scenarioId) ?? '').toLowerCase() === 'home';
              return structureIssues(pieces, isHome).length > 0;
            }).length;
            const reproducedRejected = rejectedSig.length > 0 && decoded.some(
              (o) => [...new Set(o.items.map((e) => e.itemId))].sort().join('|') === rejectedSig,
            );
            const gate = preflightCandidates(guardItems, [], decoded, { overall: 5, perScenario: {}, exemptCategories: ['Shoes'] });
            const anchorId = typeof snap.anchorItemId === 'string' ? snap.anchorItemId : null;
            const wantWeather = snap.weather === 'Hot' || snap.weather === 'Cold' ? (snap.weather as 'Hot' | 'Cold') : null;
            const anchorOk = !anchorId || decoded.every((o) => o.items.some((e) => e.itemId === anchorId));
            const weatherOk = !wantWeather || decoded.every((o) =>
              o.items.every((e) => {
                const w = itemById.get(e.itemId)?.weatherMode;
                return !w || w === 'All' || w === wantWeather;
              }),
            );
            passed = decoded.length > 0 && badStructure === 0 && !reproducedRejected && anchorOk && weatherOk;
            score = passed ? 1 : 0;
            dimensionScores = { generated: decoded.length, badStructure, reproducedRejected, anchorOk, weatherOk, accepted: gate.accepted.length };
            outputSnapshot = { decodedCount: decoded.length, badStructure, reproducedRejected, anchorOk, weatherOk };
          } else if (c.job === 'generate_tryon') {
            // Vision judge checks whether the fix note / tags issue is fixed
            const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
            const assetId = (snap.aiValue as { mediaAssetId?: string } | undefined)?.mediaAssetId;
            if (!apiKey || !assetId) throw new Error('Missing API key or mediaAssetId for try-on eval');
            const [asset] = await withTenantContext(data.householdId, data.userId, (tx) =>
              tx.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)).limit(1),
            );
            if (!asset || asset.storageUrl.startsWith('http')) throw new Error('Try-on asset not found in R2');
            const obj = await getObjectBuffer(asset.storageUrl);
            const tags = (Array.isArray(gold.tags) ? gold.tags : []) as string[];
            const note = String(gold.note ?? '');
            const jRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [
                    {
                      parts: [
                        {
                          text: `Evaluate this virtual try-on render against the user's reported issue.\nTags: ${tags.join(', ') || 'none'}\nNote: ${note || 'none'}\nReply JSON strictly matching the schema.`,
                        },
                        { inline_data: { mime_type: obj.mimeType, data: obj.buffer.toString('base64') } },
                      ],
                    },
                  ],
                  generationConfig: {
                    responseMimeType: 'application/json',
                    responseJsonSchema: toGeminiSchema(TryonFixJudgeSchema),
                  },
                }),
              },
            );
            if (!jRes.ok) throw new Error(`Vision judge HTTP ${jRes.status}`);
            const jJson = (await jRes.json()) as {
              candidates?: { content?: { parts?: { text?: string }[] } }[];
              usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
            };
            inputTokens = jJson.usageMetadata?.promptTokenCount ?? 0;
            outputTokens = jJson.usageMetadata?.candidatesTokenCount ?? 0;
            thinkingTokens = jJson.usageMetadata?.thoughtsTokenCount ?? 0;
            const parsed = TryonFixJudgeSchema.parse(
              JSON.parse(jJson.candidates?.[0]?.content?.parts?.map((pt) => pt.text ?? '').join('') || '{}'),
            );
            passed = parsed.issueFixed && parsed.nothingElseBroke;
            score = passed ? 1 : parsed.issueFixed ? 0.5 : 0;
            dimensionScores = parsed;
            outputSnapshot = parsed;
          } else if (c.job === 'discover_shopping') {
            // Replay the search with the same Find inputs, then check every pick deterministically:
            // working product link, hard filters (category, max price, brands) and no repeat of a hidden pick.
            const searchModel = data.model ?? process.env.GEMINI_SEARCH_MODEL ?? 'gemini-3-flash-preview';
            const brands = (Array.isArray(snap.brands) ? snap.brands : []) as string[];
            const category = typeof snap.category === 'string' ? snap.category : null;
            const maxPriceCents = typeof snap.maxPriceCents === 'number' ? snap.maxPriceCents : null;
            const prompt = !data.promptVersion && typeof snap.prompt === 'string' && snap.prompt
              ? snap.prompt
              : buildDiscoveryPromptByVersion(promptVersion, {
                  brands,
                  budgetRules: (Array.isArray(snap.budgetRules) ? snap.budgetRules : []) as unknown[],
                  scenarioSlugs: [],
                  category,
                  weatherMode: snap.weatherMode === 'Hot' || snap.weatherMode === 'Cold' || snap.weatherMode === 'All' ? snap.weatherMode : null,
                  maxPriceCents,
                  note: typeof snap.note === 'string' ? snap.note : null,
                  thinCategories: (Array.isArray(snap.thinCategories) ? snap.thinCategories : []) as { category: string; count: number }[],
                }).prompt;
            const r = await generateJson({ model: searchModel, search: true, schema: DiscoveryPicksSchemaV2, prompt });
            inputTokens = r.usage.inputTokens;
            outputTokens = r.usage.outputTokens;
            thinkingTokens = r.usage.thoughtTokens;
            cost = r.costUsd;
            const avoid = (gold.avoid ?? null) as { brandName?: string; name?: string } | null;
            const low = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            const checkedPicks = [];
            for (const pk of r.object.picks.slice(0, 3)) {
              const resolved = pk.productUrl ? await resolveRedirect(pk.productUrl) : null;
              const link = await verifyProductLink(resolved, pk.brandName, pk.name);
              const cents = pk.price === null ? null : Math.round(pk.price * 100);
              const classified = classifyLinkCheck(link.verdict, cents, link.snapshot?.facts);
              checkedPicks.push({
                brand: pk.brandName,
                name: pk.name,
                link: classified.result,
                categoryOk: !category || pk.category === category,
                priceOk: maxPriceCents === null || (cents !== null && cents <= maxPriceCents),
                brandOk: !brands.length || brands.some((b) => low(b) === low(pk.brandName)),
                repeatsHidden: !!avoid?.name && low(pk.brandName) === low(avoid.brandName) && (low(pk.name).includes(low(avoid.name)) || low(avoid.name).includes(low(pk.name))),
              });
            }
            const linksOk = checkedPicks.filter((x) => x.link === 'valid' || x.link === 'blocked').length;
            const filtersOk = checkedPicks.every((x) => x.categoryOk && x.priceOk && x.brandOk);
            const repeatsHidden = checkedPicks.some((x) => x.repeatsHidden);
            passed = checkedPicks.length > 0 && linksOk === checkedPicks.length && filtersOk && !repeatsHidden;
            score = checkedPicks.length ? (linksOk / checkedPicks.length) * (filtersOk ? 1 : 0.5) * (repeatsHidden ? 0 : 1) : 0;
            dimensionScores = { picks: checkedPicks.length, linksOk, filtersOk, repeatsHidden };
            outputSnapshot = { picks: checkedPicks };
          }

          if (passed) passedCount += 1;
          await withTenantContext(data.householdId, data.userId, (tx) =>
            tx.insert(evalResults).values({
              householdId: data.householdId,
              userId: data.userId,
              caseId: c.id,
              runGroupId,
              job: c.job,
              promptVersion,
              model,
              passed,
              score: score.toFixed(4),
              dimensionScores,
              outputSnapshot,
              inputTokens,
              outputTokens,
              thinkingTokens,
              costUsd: cost.toFixed(6),
              latencyMs: Date.now() - t0,
            }),
          );
        } catch (err) {
          await withTenantContext(data.householdId, data.userId, (tx) =>
            tx.insert(evalResults).values({
              householdId: data.householdId,
              userId: data.userId,
              caseId: c.id,
              runGroupId,
              job: c.job,
              promptVersion,
              model,
              passed: false,
              score: '0.0000',
              latencyMs: Date.now() - t0,
              error: err instanceof Error ? err.message.slice(0, 300) : 'eval_error',
            }),
          );
        }
      }

      return { runGroupId, casesRun: cases.length, passed: passedCount };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 8. Weekly Correlation (per job + per slice: occasion, weather, category)
// ───────────────────────────────────────────────────────────────────────────

export const evalCorrelationJob = inngest.createFunction(
  { id: 'eval-correlation-report', retries: 1 },
  [{ cron: '30 6 * * 1' }, { event: 'eval/correlation.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string };
    return step.run('compute-correlation', async () => {
      const targets = await getTargetHouseholds(data.householdId);
      const periodEnd = new Date();
      const periodStart = new Date(periodEnd.getTime() - 28 * 24 * 60 * 60 * 1000);
      let created = 0;

      for (const { householdId, userId } of targets) {
        await withTenantContext(householdId, userId, async (tx) => {
          const evalRows = await tx
            .select({
              job: evalResults.job,
              promptVersion: evalResults.promptVersion,
              passed: evalResults.passed,
              sliceTags: evalCases.sliceTags,
            })
            .from(evalResults)
            .innerJoin(evalCases, eq(evalCases.id, evalResults.caseId))
            .where(and(eq(evalResults.householdId, householdId), gte(evalResults.createdAt, periodStart)));

          const evalBuckets = new Map<string, { passed: number; total: number }>();
          const addEval = (job: string, pv: string, sliceKey: string, passed: boolean) => {
            const k = `${job}||${pv}||${sliceKey}`;
            const cur = evalBuckets.get(k) ?? { passed: 0, total: 0 };
            cur.total += 1;
            if (passed) cur.passed += 1;
            evalBuckets.set(k, cur);
          };

          for (const er of evalRows) {
            addEval(er.job, er.promptVersion, `${er.job}|all`, er.passed);
            const t = (er.sliceTags ?? {}) as Record<string, string | null>;
            for (const dim of ['occasion', 'weather', 'category'] as const) {
              const val = t[dim];
              if (val) addEval(er.job, er.promptVersion, sliceDimensionKey(er.job, dim, val), er.passed);
            }
          }

          const [intakeProd, outfitProd, watchProd, tryonProd, discoverProd] = await Promise.all([
            tx.execute(sql`
              SELECT prompt_version, weather, category,
                     SUM(filled_count)::int AS total,
                     (SUM(filled_count) - SUM(corrected_count))::int AS ok
                FROM v_metric_intake_field_correction
               WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
               GROUP BY prompt_version, weather, category
            `),
            tx.execute(sql`
              SELECT prompt_version, occasion, weather,
                     SUM(seen_looks)::int AS total,
                     (SUM(seen_looks) - SUM(rejected_looks))::int AS ok
                FROM v_metric_build_outfits
               WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
                 AND job = 'build_outfits'
               GROUP BY prompt_version, occasion, weather
            `),
            // Watchlist (redesign): no AI verdict; the 2 looks per watched item are scored like any look (seen, not hidden).
            tx.execute(sql`
              SELECT prompt_version, occasion, weather, category,
                     SUM(seen_looks)::int AS total,
                     (SUM(seen_looks) - SUM(rejected_looks))::int AS ok
                FROM v_metric_build_outfits
               WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
                 AND job = 'judge_watchlist'
               GROUP BY prompt_version, occasion, weather, category
            `),
            tx.execute(sql`
              SELECT prompt_version, category,
                     SUM(first_try_seen)::int AS total,
                     SUM(first_try_accepted)::int AS ok
                FROM v_metric_tryon
               WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
               GROUP BY prompt_version, category
            `),
            // Find items: picks whose product link checked valid, out of picks checked.
            tx.execute(sql`
              SELECT prompt_version, weather, category,
                     SUM(checked_count)::int AS total,
                     SUM(valid_count)::int AS ok
                FROM v_metric_discover_shopping
               WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
               GROUP BY prompt_version, weather, category
            `),
          ]);

          const prodBuckets = new Map<string, { ok: number; total: number }>();
          const addProd = (job: string, pv: string, sliceKey: string, ok: number, total: number) => {
            const k = `${job}||${pv}||${sliceKey}`;
            const cur = prodBuckets.get(k) ?? { ok: 0, total: 0 };
            cur.ok += ok;
            cur.total += total;
            prodBuckets.set(k, cur);
          };

          for (const [job, rows] of [
            ['easy_intake', intakeProd.rows],
            ['build_outfits', outfitProd.rows],
            ['judge_watchlist', watchProd.rows],
            ['generate_tryon', tryonProd.rows],
            ['discover_shopping', discoverProd.rows],
          ] as const) {
            for (const r of rows as Record<string, unknown>[]) {
              const pv = String(r.prompt_version ?? 'unknown');
              const ok = Number(r.ok) || 0;
              const total = Number(r.total) || 0;
              addProd(job, pv, `${job}|all`, ok, total);
              for (const dim of ['occasion', 'weather', 'category'] as const) {
                const val = typeof r[dim] === 'string' && r[dim] ? String(r[dim]) : null;
                if (val) addProd(job, pv, sliceDimensionKey(job, dim, val), ok, total);
              }
            }
          }

          const allKeys = new Set([...evalBuckets.keys(), ...prodBuckets.keys()]);
          const entries = [...allKeys].map((k) => {
            const [job, promptVersion, sliceKey] = k.split('||');
            const ev = evalBuckets.get(k);
            const pr = prodBuckets.get(k);
            return computeCorrelationEntry({
              job,
              sliceKey,
              promptVersion,
              evalPassed: ev?.passed ?? 0,
              evalTotal: ev?.total ?? 0,
              prodSuccesses: pr?.ok ?? 0,
              prodTotal: pr?.total ?? 0,
            });
          });

          await tx.insert(evalSyncReports).values({
            householdId,
            reportType: 'correlation',
            periodStart,
            periodEnd,
            payload: { entries },
          });
          created += 1;
        });
      }

      return { reportsCreated: created };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 11. Weekly Rule Proposals (repeated reason >=3 in 4w -> policies status='proposed')
// ───────────────────────────────────────────────────────────────────────────

export const evalRuleProposalsJob = inngest.createFunction(
  { id: 'eval-rule-proposals', retries: 1 },
  [{ cron: '45 6 * * 1' }, { event: 'eval/rules.propose' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string };
    return step.run('propose-policies-from-reasons', async () => {
      const targets = await getTargetHouseholds(data.householdId);
      const since = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);
      let proposed = 0;

      for (const { householdId, userId } of targets) {
        await withTenantContext(householdId, userId, async (tx) => {
          const rows = await tx
            .select({ event: feedbackEvents.event, reasons: feedbackEvents.reasons })
            .from(feedbackEvents)
            .where(
              and(
                eq(feedbackEvents.householdId, householdId),
                gte(feedbackEvents.createdAt, since),
                inArray(feedbackEvents.event, ['rejected', 'passed', 'fix_requested']),
              ),
            );

          const flat: { reason: string; kind: 'rejection' | 'pass' }[] = [];
          for (const r of rows) {
            const kind = r.event === 'passed' ? 'pass' : 'rejection';
            for (const reason of r.reasons ?? []) {
              flat.push({ reason, kind });
            }
          }

          const repeated = detectRepeatedReasons(flat, 3);
          for (const rep of repeated) {
            const sourceKey = `eval-loop:${rep.kind}:${rep.reason.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 64)}`;
            const [existing] = await tx
              .select({ id: policies.id })
              .from(policies)
              .where(and(eq(policies.householdId, householdId), eq(policies.sourceKey, sourceKey)))
              .limit(1);
            if (existing) continue;

            await tx.insert(policies).values({
              householdId,
              userId,
              kind: 'preference',
              status: 'proposed',
              title: `Avoid repeated ${rep.kind}: ${rep.reason}`,
              statement: `Flagged ${rep.count} times in the last 4 weeks (${rep.kind} reason: "${rep.reason}").`,
              sourceKey,
              sourceQuote: rep.reason,
            });
            proposed += 1;
          }
        });
      }

      return { proposed };
    });
  },
);

export const evalLoopFunctions = [
  evalDistributionReportJob,
  evalHarvestJob,
  evalRunJob,
  evalCorrelationJob,
  evalRuleProposalsJob,
];
