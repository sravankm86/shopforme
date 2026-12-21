import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { inngest } from './client';
import { getDb } from '@/db';
import {
  aiOutputs,
  evalCases,
  evalResults,
  evalSyncReports,
  feedbackEvents,
  households,
  policies,
  users,
} from '@/db/schema';
import {
  computeCorrelationEntry,
  computeDistributionReport,
  detectRepeatedReasons,
} from '@/lib/ai/eval-loop';
import { buildSliceTags, explodeSliceKeys } from '@/lib/ai/slices';
import { PROMPT_VERSIONS } from '@/lib/ai/telemetry-core';
import { generateJson } from '@/lib/ai/gemini';
import { EasyIntakeSchemaV2, intakePromptV2, normalizeIntake } from '@/lib/ai/prompts';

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

// ───────────────────────────────────────────────────────────────────────────
// 5. Weekly Distribution Report (prod share last 4w vs synthetic + approved evals)
// ───────────────────────────────────────────────────────────────────────────

export const evalDistributionReportJob = inngest.createFunction(
  { id: 'eval-distribution-report', retries: 1 },
  [{ cron: '0 6 * * 1' }, { event: 'eval/distribution.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string };
    return step.run('compute-distribution-report', async () => {
      const db = getDb();
      const targets = await getTargetHouseholds(data.householdId);
      const manifestCounts = loadSyntheticManifestCounts();
      const periodEnd = new Date();
      const periodStart = new Date(periodEnd.getTime() - 28 * 24 * 60 * 60 * 1000);
      const created: string[] = [];

      for (const { householdId } of targets) {
        const [prodRows, privateApproved] = await Promise.all([
          db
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
          db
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

        const [report] = await db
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
      }

      return { reportsCreated: created.length };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 6. Weekly Harvest (proposes up to 20 hard cases/week -> eval_cases 'proposed')
// ───────────────────────────────────────────────────────────────────────────

const MAX_HARVEST_PER_WEEK = 20;

export const evalHarvestJob = inngest.createFunction(
  { id: 'eval-harvest-cases', retries: 1 },
  [{ cron: '15 6 * * 1' }, { event: 'eval/harvest.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string; userId?: string };
    return step.run('harvest-hard-cases', async () => {
      const db = getDb();
      const targets = await getTargetHouseholds(data.householdId);
      const since = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);
      let totalProposed = 0;

      for (const { householdId, userId } of targets) {
        const events = await db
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
          })
          .from(feedbackEvents)
          .innerJoin(aiOutputs, eq(aiOutputs.id, feedbackEvents.outputId))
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

          // Hard cases prioritized lowest number first:
          if (ev.kind === 'judgment' && ev.recommendation === 'Buy' && ev.event === 'passed') {
            candidates.push({
              priority: 10,
              sourceKind: 'watchlist_wrong_buy',
              job: ev.job,
              outputId: ev.outputId,
              eventId: ev.eventId,
              sliceTags,
              inputSnapshot: { aiValue: ev.aiValue },
              goldLabel: { recommendation: 'No buy', reasons: ev.reasons },
              notes: 'Wrong Buy: model recommended Buy, user passed.',
            });
          } else if (ev.kind === 'judgment' && ev.recommendation === 'No buy' && (ev.event === 'bought' || ev.event === 'liked')) {
            candidates.push({
              priority: 20,
              sourceKind: 'watchlist_missed_buy',
              job: ev.job,
              outputId: ev.outputId,
              eventId: ev.eventId,
              sliceTags,
              inputSnapshot: { aiValue: ev.aiValue },
              goldLabel: { recommendation: 'Buy', outcome: ev.event },
              notes: `Missed Buy: model recommended No buy, user ${ev.event}.`,
            });
          } else if (ev.kind === 'tryon_image' && ev.event === 'fix_requested') {
            const nv = (ev.newValue ?? {}) as { note?: string };
            candidates.push({
              priority: 25,
              sourceKind: 'tryon_fix_fail',
              job: ev.job,
              outputId: ev.outputId,
              eventId: ev.eventId,
              sliceTags,
              inputSnapshot: { aiValue: ev.aiValue },
              goldLabel: { grade: 'fail', tags: ev.reasons, note: nv.note ?? '' },
              notes: 'Try-on image required user fix.',
            });
          } else if (ev.kind === 'intake_field' && ev.event === 'edited') {
            candidates.push({
              priority: 30,
              sourceKind: 'intake_correction',
              job: ev.job,
              outputId: ev.outputId,
              eventId: ev.eventId,
              sliceTags,
              inputSnapshot: { fieldName: ev.fieldName, aiValue: ev.aiValue },
              goldLabel: { correctedValue: ev.newValue },
              notes: `Easy Add correction on ${ev.fieldName ?? 'field'}.`,
            });
          } else if (ev.kind === 'look' && (ev.event === 'rejected' || ev.event === 'edited')) {
            candidates.push({
              priority: 40,
              sourceKind: ev.event === 'rejected' ? 'look_rejected' : 'look_edited',
              job: ev.job,
              outputId: ev.outputId,
              eventId: ev.eventId,
              sliceTags,
              inputSnapshot: { aiValue: ev.aiValue },
              goldLabel: { outcome: ev.event, reasons: ev.reasons, editedTo: ev.newValue },
              notes: `Look ${ev.event} by user.`,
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
                inputSnapshot: { aiValue: ev.aiValue },
                goldLabel: { linkResult: nv.result, details: nv },
                notes: `Discover pick failed link check (${nv.result}).`,
              });
            }
          }
        }

        candidates.sort((a, b) => a.priority - b.priority);
        const batch = candidates.slice(0, MAX_HARVEST_PER_WEEK);
        for (const c of batch) {
          const inserted = await db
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
      }

      return { proposed: totalProposed };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 7. Private In-App Eval Runner (eval_run) — reads eval_cases, writes eval_results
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
      const db = getDb();
      const conds = [
        eq(evalCases.householdId, data.householdId),
        eq(evalCases.status, 'approved'),
      ];
      if (data.job) conds.push(eq(evalCases.job, data.job));
      if (data.includeHoldout === false) conds.push(eq(evalCases.isHoldout, false));

      const cases = await db.select().from(evalCases).where(and(...conds)).limit(50);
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

          if (c.job === 'easy_intake') {
            const snap = c.inputSnapshot as { rawInput?: string; pageSnippet?: string; stage?: 'owned' | 'watchlist' };
            if (snap.rawInput) {
              const p = intakePromptV2({
                stage: snap.stage ?? 'watchlist',
                rawInput: snap.rawInput,
                pageSnippet: snap.pageSnippet ?? '',
                scenarios: [],
              });
              const r = await generateJson({ model, temperature: 0, schema: EasyIntakeSchemaV2, ...p });
              const norm = normalizeIntake(r.object);
              inputTokens = r.usage.inputTokens;
              outputTokens = r.usage.outputTokens;
              thinkingTokens = r.usage.thoughtTokens;
              cost = r.costUsd;
              outputSnapshot = norm as unknown as Record<string, unknown>;
              const gold = (c.goldLabel ?? {}) as Record<string, unknown>;
              const expected = gold.correctedValue as Record<string, unknown> | undefined;
              passed = !expected || Object.entries(expected).every(([k, v]) => String((norm as Record<string, unknown>)[k] ?? '').toLowerCase() === String(v ?? '').toLowerCase());
              score = passed ? 1 : 0;
            } else {
              outputSnapshot = { note: 'snapshot_missing_rawInput' };
            }
          } else {
            // For non-intake harvested cases (watchlist/looks/tryon), record structural replay status
            // so the pipeline stays non-destructive until full fixture replay inputs are attached.
            outputSnapshot = { replayedFromCaseId: c.id, sourceKind: c.sourceKind };
            passed = false;
            score = 0;
          }

          if (passed) passedCount += 1;
          await db.insert(evalResults).values({
            householdId: data.householdId,
            userId: data.userId,
            caseId: c.id,
            runGroupId,
            job: c.job,
            promptVersion,
            model,
            passed,
            score: score.toFixed(4),
            outputSnapshot,
            inputTokens,
            outputTokens,
            thinkingTokens,
            costUsd: cost.toFixed(6),
            latencyMs: Date.now() - t0,
          });
        } catch (err) {
          await db.insert(evalResults).values({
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
          });
        }
      }

      return { runGroupId, casesRun: cases.length, passed: passedCount };
    });
  },
);

// ───────────────────────────────────────────────────────────────────────────
// 8. Weekly Correlation (eval pass rate vs matching production metric, 95% Wilson CI)
// ───────────────────────────────────────────────────────────────────────────

export const evalCorrelationJob = inngest.createFunction(
  { id: 'eval-correlation-report', retries: 1 },
  [{ cron: '30 6 * * 1' }, { event: 'eval/correlation.run' }],
  async ({ event, step }) => {
    const data = (event.data ?? {}) as { householdId?: string };
    return step.run('compute-correlation', async () => {
      const db = getDb();
      const targets = await getTargetHouseholds(data.householdId);
      const periodEnd = new Date();
      const periodStart = new Date(periodEnd.getTime() - 28 * 24 * 60 * 60 * 1000);
      let created = 0;

      for (const { householdId } of targets) {
        const evalAgg = await db
          .select({
            job: evalResults.job,
            promptVersion: evalResults.promptVersion,
            total: sql<number>`COUNT(*)::int`,
            passed: sql<number>`COUNT(*) FILTER (WHERE ${evalResults.passed})::int`,
          })
          .from(evalResults)
          .where(and(eq(evalResults.householdId, householdId), gte(evalResults.createdAt, periodStart)))
          .groupBy(evalResults.job, evalResults.promptVersion);

        const [intakeProd, outfitProd, watchProd, tryonProd] = await Promise.all([
          db.execute(sql`
            SELECT prompt_version, SUM(filled_count)::int AS total,
                   (SUM(filled_count) - SUM(corrected_count))::int AS ok
              FROM v_metric_intake_field_correction
             WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
             GROUP BY prompt_version
          `),
          db.execute(sql`
            SELECT prompt_version, SUM(seen_looks)::int AS total,
                   (SUM(seen_looks) - SUM(rejected_looks))::int AS ok
              FROM v_metric_build_outfits
             WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
             GROUP BY prompt_version
          `),
          db.execute(sql`
            SELECT prompt_version, SUM(decided_judgments)::int AS total,
                   SUM(agreed_count)::int AS ok
              FROM v_metric_watchlist_judge
             WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
             GROUP BY prompt_version
          `),
          db.execute(sql`
            SELECT prompt_version, SUM(first_try_seen)::int AS total,
                   SUM(first_try_accepted)::int AS ok
              FROM v_metric_tryon
             WHERE week >= (date_trunc('week', NOW()) - INTERVAL '4 weeks')::date
             GROUP BY prompt_version
          `),
        ]);

        const prodLookup = new Map<string, { total: number; ok: number }>();
        for (const [job, rows] of [
          ['easy_intake', intakeProd.rows],
          ['build_outfits', outfitProd.rows],
          ['judge_watchlist', watchProd.rows],
          ['generate_tryon', tryonProd.rows],
        ] as const) {
          for (const r of rows as { prompt_version: string; total: number; ok: number }[]) {
            prodLookup.set(`${job}|${r.prompt_version}`, { total: Number(r.total) || 0, ok: Number(r.ok) || 0 });
          }
        }

        const keys = new Set<string>([
          ...evalAgg.map((e) => `${e.job}|${e.promptVersion}`),
          ...prodLookup.keys(),
        ]);
        const entries = [...keys].map((k) => {
          const [job, promptVersion] = k.split('|');
          const ev = evalAgg.find((e) => e.job === job && e.promptVersion === promptVersion);
          const pr = prodLookup.get(k);
          return computeCorrelationEntry({
            job,
            sliceKey: `${job}|all`,
            promptVersion,
            evalPassed: ev?.passed ?? 0,
            evalTotal: ev?.total ?? 0,
            prodSuccesses: pr?.ok ?? 0,
            prodTotal: pr?.total ?? 0,
          });
        });

        await db.insert(evalSyncReports).values({
          householdId,
          reportType: 'correlation',
          periodStart,
          periodEnd,
          payload: { entries },
        });
        created += 1;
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
      const db = getDb();
      const targets = await getTargetHouseholds(data.householdId);
      const since = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);
      let proposed = 0;

      for (const { householdId, userId } of targets) {
        const rows = await db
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
          const [existing] = await db
            .select({ id: policies.id })
            .from(policies)
            .where(and(eq(policies.householdId, householdId), eq(policies.sourceKey, sourceKey)))
            .limit(1);
          if (existing) continue;

          await db.insert(policies).values({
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
