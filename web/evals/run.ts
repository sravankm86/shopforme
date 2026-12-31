// Eval runner. Usage: node evals/run.ts evals/plan.json
// Writes evals/results/<stamp>-<label>.json and appends a line per run to evals/results/SUMMARY.md.
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Thinking } from '../src/lib/ai/gemini.ts';
import { modelExists } from '../src/lib/ai/gemini.ts';
import { verifyProductLink } from '../src/lib/ai/links.ts';
import * as W from './fixtures/wardrobe.ts';
import { intakeCases } from './fixtures/intake-cases.ts';
import { watchCases, watchTargetId } from './fixtures/watchlist-cases.ts';
import { outfitInputCases, anchorIdOf } from './fixtures/outfit-input-cases.ts';
import { discoveryCases } from './fixtures/discovery-cases.ts';
import { similarCases } from './fixtures/similar-cases.ts';
import { similarNote } from '../src/lib/similar-find.ts';
import { buildDiscoveryPromptByVersion } from '../src/lib/ai/prompt-registry.ts';
import { PROMPT_VERSIONS } from '../src/lib/ai/telemetry-core.ts';
import { generateJson, costUsd } from '../src/lib/ai/gemini.ts';
import { resolveRedirect } from '../src/lib/ai/links.ts';
import { z } from 'zod';
import { DiscoveryPicksSchemaV2, DISCOVERY_THINKING } from '../src/lib/ai/prompts.ts';
import { checkLook } from './checks.ts';
import { intakeVariants, outfitVariants, watchlistVariants, discoveryVariants, discoveryVariantsV2, type RunCfg } from './variants.ts';
import type { GuardItem } from '../src/lib/validation.ts';

const here = dirname(fileURLToPath(import.meta.url));
const resultsDir = join(here, 'results');

interface PlanRun { feature: string; variant: string; model: string; model2?: string; thinking?: Thinking; repeats?: number; label?: string; mode?: string }

const MAX_CONC = Number(process.env.EVAL_CONCURRENCY ?? 1);
const DELAY_MS = Number(process.env.EVAL_DELAY_MS ?? 6000);
async function pool<T, R>(xs: T[], n0: number, f0: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const n = Math.min(n0, MAX_CONC);
  const f = async (x: T, i: number) => { const r = await f0(x, i); if (DELAY_MS) await new Promise((res) => setTimeout(res, DELAY_MS)); return r; };
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => {
    while (next < xs.length) { const i = next++; out[i] = await f(xs[i], i); }
  }));
  return out;
}

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);
const errInfo = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e), costUsd: (e as { costUsd?: number })?.costUsd ?? 0 });

// ── Easy Add ───────────────────────────────────────────────────────────────
async function evalIntake(run: PlanRun) {
  const variant = intakeVariants[run.variant as keyof typeof intakeVariants];
  const cfg: RunCfg = { model: run.model, thinking: run.thinking };
  const reps = run.repeats ?? 1;
  const jobs = intakeCases.flatMap((c) => Array.from({ length: reps }, () => c));
  const rows = await pool(jobs, 4, async (c) => {
    const t0 = Date.now();
    try {
      const r = await variant({ stage: c.stage, rawInput: c.rawInput, pageSnippet: c.pageSnippet, scenarios: W.scenarios, knownBrands: [...new Set(W.items.map((i) => i.brandName ?? ''))].filter(Boolean) }, cfg);
      const o = r.object;
      const g = c.gold;
      const fields: Record<string, boolean> = {
        brand: g.brand ? norm(o.brandName).replace(/ /g, '').includes(norm(g.brand).replace(/ /g, '')) || norm(g.brand).replace(/ /g, '').includes(norm(o.brandName).replace(/ /g, '') || '#') : true,
        category: g.category.includes(o.category),
        layer: g.layer.includes(o.layer),
        color: g.color ? norm(o.color).includes(norm(g.color)) : true,
        size: g.size ? norm(o.sizeLabel).includes(norm(g.size)) : true,
        price: o.priceCents === g.priceCents,
        weather: g.weather.includes(o.weatherMode),
        clarify: g.clarify ? !!o.needsClarification : true,
        scenarioSlugsValid: o.suggestedScenarioSlugs.every((s) => W.scenarios.some((x) => x.slug === s)),
      };
      const invented = {
        size: !g.size && !!o.sizeLabel.trim(),
        price: g.priceCents === null && o.priceCents !== null,
        color: !g.color && !!o.color.trim(),
      };
      return { id: c.id, ok: true as const, fields, invented, object: o, ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const fieldNames = ['brand', 'category', 'layer', 'color', 'size', 'price', 'weather', 'clarify'];
  const fieldAcc = Object.fromEntries(fieldNames.map((f) => [f, pct(good.filter((r) => r.fields[f]).length, good.length)]));
  const allFields = good.reduce((n, r) => n + fieldNames.filter((f) => r.fields[f]).length, 0);
  const inventions = good.reduce((n, r) => n + Object.values(r.invented).filter(Boolean).length, 0);
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    fieldAccuracy: pct(allFields, good.length * fieldNames.length),
    fieldAcc,
    inventedValues: inventions,
    casesWithInvention: good.filter((r) => Object.values(r.invented).some(Boolean)).map((r) => r.id),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
    avgThoughtTokens: Math.round(good.reduce((n, r) => n + r.usage.thoughtTokens, 0) / (good.length || 1)),
    avgInputTokens: Math.round(good.reduce((n, r) => n + r.usage.inputTokens, 0) / (good.length || 1)),
  };
  return { summary, rows };
}

// ── Build outfits ──────────────────────────────────────────────────────────
function outfitInput(targetScenarioId: string | null) {
  return {
    guardItems: W.items as GuardItem[],
    shortNameById: new Map(W.items.map((i) => [i.id, i.shortName])),
    guardOutfits: W.outfits,
    scenarios: W.scenarios,
    targetScenarioId,
    repeatCapOverall: W.user.repeatCapOverall,
    repeatExemptCats: W.user.repeatExemptCats,
    policies: W.policies,
  };
}

async function evalOutfits(run: PlanRun) {
  const variant = outfitVariants[run.variant as keyof typeof outfitVariants];
  const cfg: RunCfg = { model: run.model, thinking: run.thinking };
  const reps = run.repeats ?? 2;
  const targets: (string | null)[] = run.mode === 'all' ? [null] : run.mode === 'each' ? W.scenarios.map((s) => s.id) : [...W.scenarios.map((s) => s.id), null];
  const jobs = targets.flatMap((t) => Array.from({ length: reps }, () => t));
  const byId = new Map(W.items.map((i) => [i.id, i]));
  const scById = new Map(W.scenarios.map((s) => [s.id, s]));
  const rows = await pool(jobs, 3, async (target) => {
    const t0 = Date.now();
    try {
      const r = await variant(outfitInput(target), cfg);
      const looks = r.accepted.map((a) => {
        const sc = scById.get(a.scenarioId)!;
        const chk = checkLook(a.items, sc.slug, sc.weatherBand, byId);
        return { scenario: sc.slug, name: a.name, items: a.items.map((e) => `${e.role}:${byId.get(e.itemId)?.shortName}`), ...chk };
      });
      const reasons: Record<string, number> = {};
      for (const rej of r.firstGate.rejected) for (const why of rej.reasons) { const k = why.split(':')[0]; reasons[k] = (reasons[k] ?? 0) + 1; }
      return {
        target: target ? scById.get(target)!.slug : 'all', ok: true as const,
        proposed: r.firstPass.length, firstAccepted: r.firstGate.accepted.length, repaired: r.repaired,
        accepted: looks.length, rejectReasons: reasons, looks,
        rejectedLooks: r.firstGate.rejected.map((x) => ({ reasons: x.reasons.map((w) => w.split(':').slice(0, 2).join(':')), items: (r.firstPass[x.index]?.items ?? []).map((e) => `${e.role}:${byId.get(e.itemId)?.shortName ?? e.itemId}`) })),
        ms: Date.now() - t0, costUsd: r.meter.costUsd, calls: r.meter.calls, usage: r.meter.usage,
      };
    } catch (e) {
      return { target: target ? scById.get(target)!.slug : 'all', ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const looks = good.flatMap((r) => r.looks);
  const reasons: Record<string, number> = {};
  for (const r of good) for (const [k, v] of Object.entries(r.rejectReasons)) reasons[k] = (reasons[k] ?? 0) + v;
  const hardFails: Record<string, number> = {};
  for (const l of looks) for (const h of [...l.hard, ...l.soft]) hardFails[h] = (hardFails[h] ?? 0) + 1;
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    firstPassValidRate: pct(good.reduce((n, r) => n + r.firstAccepted, 0), good.reduce((n, r) => n + r.proposed, 0)),
    avgAcceptedPerRun: Math.round((10 * looks.length) / (good.length || 1)) / 10,
    runsWith3Plus: pct(good.filter((r) => r.accepted >= 3).length, good.length),
    repairRate: pct(good.filter((r) => r.repaired).length, good.length),
    tastePassRate: pct(looks.filter((l) => l.hard.length === 0).length, looks.length),
    tasteCleanRate: pct(looks.filter((l) => l.hard.length === 0 && l.soft.length === 0).length, looks.length),
    guardRejectReasons: reasons,
    tasteIssues: hardFails,
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
    avgThoughtTokens: Math.round(good.reduce((n, r) => n + r.usage.thoughtTokens, 0) / (good.length || 1)),
    avgInputTokens: Math.round(good.reduce((n, r) => n + r.usage.inputTokens, 0) / (good.length || 1)),
  };
  return { summary, rows };
}

// ── Generate outfits with explicit inputs (occasion, weather, item, count, note) ──
async function evalOutfitInputs(run: PlanRun) {
  const cfg: RunCfg = { model: run.model, thinking: run.thinking };
  const reps = run.repeats ?? 1;
  const jobs = outfitInputCases.flatMap((c) => Array.from({ length: reps }, () => c));
  const byId = new Map(W.items.map((i) => [i.id, i]));
  const scById = new Map(W.scenarios.map((s) => [s.id, s]));
  const nameOf = (id: string) => byId.get(id)?.shortName ?? id;
  const rows = await pool(jobs, 2, async (c) => {
    const t0 = Date.now();
    try {
      const anchorItemId = anchorIdOf(c);
      const r = await outfitVariants.v3(outfitInput(c.scenarioId), cfg, { weather: c.weather, anchorItemId, count: c.count, note: c.note ?? null });
      const sc = scById.get(c.scenarioId)!;
      const looks = r.accepted.map((a) => {
        const names = a.items.map((e) => nameOf(e.itemId));
        const pieces = a.items.map((e) => byId.get(e.itemId)).filter((x): x is NonNullable<typeof x> => !!x);
        const chk = checkLook(a.items, sc.slug, c.weather, byId);
        return {
          names,
          hasAnchor: !anchorItemId || a.items.some((e) => e.itemId === anchorItemId),
          weatherFit: pieces.every((p) => p.weatherMode === 'All' || p.weatherMode === c.weather),
          rightOccasion: a.scenarioId === c.scenarioId,
          excludedOk: !(c.mustExclude ?? []).some((n) => names.includes(n)) && !pieces.some((p) => (c.mustExcludeCategory ?? []).includes(p.category)),
          allOk: (c.mustIncludeInAll ?? []).every((n) => names.includes(n)),
          ...chk,
        };
      });
      const someOk = (c.mustIncludeInSome ?? []).every((n) => looks.some((l) => l.names.includes(n)));
      const noteFollowed = c.note ? someOk && looks.every((l) => l.excludedOk && l.allOk) && looks.length > 0 : null;
      const blockedOk = c.expectBlocked ? looks.length === 0 && !!r.anchorBlockedReason : null;
      // Repeat caps can legitimately cut a request short (production returns fewer and says so).
      const capped = r.firstGate.rejected.filter((x) => x.reasons.every((w) => /_cap\b|cap:/.test(w.split(':')[0]) || w.startsWith('scenario_cap') || w.startsWith('overall_cap'))).length;
      const countMet = c.expectBlocked ? null : looks.length + capped >= Math.min(c.count, 3);
      return {
        id: c.id, ok: true as const, looks, accepted: looks.length, requested: c.count,
        anchorBlockedReason: r.anchorBlockedReason, droppedForMissingAnchor: r.droppedForMissingAnchor,
        gateRejected: r.firstGate.rejected.map((x) => x.reasons.map((w) => w.split(':')[0]).join('+')),
        noteFollowed, blockedOk, countMet,
        ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage,
      };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const looks = good.flatMap((r) => r.looks);
  const rate = (xs: (boolean | null)[]) => { const v = xs.filter((x): x is boolean => x !== null); return pct(v.filter(Boolean).length, v.length); };
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    anchorInEveryLook: pct(looks.filter((l) => l.hasAnchor).length, looks.length),
    weatherFitRate: pct(looks.filter((l) => l.weatherFit).length, looks.length),
    rightOccasionRate: pct(looks.filter((l) => l.rightOccasion).length, looks.length),
    noteFollowedRate: rate(good.map((r) => r.noteFollowed)),
    blockedHandledRate: rate(good.map((r) => r.blockedOk)),
    countMetRate: rate(good.map((r) => r.countMet)),
    tastePassRate: pct(looks.filter((l) => l.hard.length === 0).length, looks.length),
    avgLooks: Math.round((10 * looks.length) / (good.length || 1)) / 10,
    misses: good.filter((r) => r.noteFollowed === false || r.blockedOk === false || r.countMet === false || r.looks.some((l) => !l.hasAnchor || !l.weatherFit)).map((r) => r.id),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
  };
  return { summary, rows };
}

// ── Watchlist outfits (no AI verdict, no gaps) ─────────────────────────────
async function evalWatchlist(run: PlanRun) {
  const variant = watchlistVariants[run.variant as keyof typeof watchlistVariants];
  const cfg: RunCfg = { model: run.model, thinking: run.thinking };
  const reps = run.repeats ?? 1;
  const jobs = watchCases.flatMap((c) => Array.from({ length: reps }, () => c));
  const slugById = new Map(W.scenarios.map((s) => [s.id, s.slug]));
  const owned = W.items.filter((i) => i.stage === 'owned' && !i.isRejected && i.status === 'Kept');
  const rows = await pool(jobs, 4, async (c) => {
    const t0 = Date.now();
    const tid = watchTargetId(c);
    const targetGuard: GuardItem = { id: tid, stage: 'watchlist', status: 'Kept', category: c.target.category, layer: c.target.layer, weatherMode: c.target.weatherMode, isRejected: false, scenarioIds: c.target.scenarioIds, brandName: c.target.brandName, name: c.target.name, color: c.target.color };
    try {
      const r = await variant(
        {
          target: { id: tid, ...c.target, currency: 'USD' },
          owned: owned.map((i) => ({ id: i.id, name: i.shortName, category: i.category, layer: i.layer, color: i.color ?? '', weather: i.weatherMode, scenarios: i.scenarioIds })),
          policies: [...W.policies, { kind: 'limit', statement: W.budgetRules[0] }],
          scenarios: W.scenarios.map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
        },
        { guardItems: [...(W.items as GuardItem[]), targetGuard], guardOutfits: W.outfits, caps: { overall: 5, perScenario: Object.fromEntries(W.scenarios.map((s) => [s.id, s.repeatCap])), exemptCategories: ['Shoes'] }, slugById },
        cfg,
      );
      const o = r.object;
      return {
        id: c.id, ok: true as const,
        looksProposed: o.tentativeOutfits.length, looksValid: r.gate.accepted.length,
        looksIncludeTarget: o.tentativeOutfits.filter((l) => l.items.some((e) => e.itemId === tid)).length,
        rejectReasons: r.gate.rejected.flatMap((x) => x.reasons.map((s) => s.split(':')[0])),
        rawLooks: (r as { rawLooks?: unknown }).rawLooks,
        ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage,
      };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    looksValidRate: pct(good.reduce((n, r) => n + r.looksValid, 0), good.reduce((n, r) => n + r.looksProposed, 0)),
    avgLooksProposed: Math.round((10 * good.reduce((n, r) => n + r.looksProposed, 0)) / (good.length || 1)) / 10,
    looksIncludeTargetRate: pct(good.reduce((n, r) => n + r.looksIncludeTarget, 0), good.reduce((n, r) => n + r.looksProposed, 0)),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
    avgThoughtTokens: Math.round(good.reduce((n, r) => n + r.usage.thoughtTokens, 0) / (good.length || 1)),
    avgInputTokens: Math.round(good.reduce((n, r) => n + r.usage.inputTokens, 0) / (good.length || 1)),
  };
  return { summary, rows };
}

// ── Discover shopping (no gaps) ────────────────────────────────────────────
async function evalDiscovery(run: PlanRun) {
  const variant = (run.variant === 'v2' ? discoveryVariantsV2.v2 : discoveryVariants[run.variant as keyof typeof discoveryVariants]) as typeof discoveryVariants.v1;
  const cfg: RunCfg = { model: run.model, thinking: run.thinking, model2: run.model2 };
  const reps = run.repeats ?? 3;
  const input = {
    brands: W.brands, budgetRules: W.budgetRules,
    scenarioSlugs: W.scenarios.map((s) => s.slug),
    thinCategories: [
      { category: 'Outerwear', count: 0 },
      { category: 'Shoes', count: 1 },
      { category: 'Pants', count: 1 },
    ],
  };
  const rows = await pool(Array.from({ length: reps }, (_, i) => i), 2, async () => {
    const t0 = Date.now();
    try {
      const r = await variant(input, cfg);
      const picks = await Promise.all(r.picks.map(async (p) => {
        const url = await verifyProductLink(p.productUrl, p.brandName, p.name);
        const cap = ['Outerwear', 'Shoes'].includes(p.category) ? 9000 : 4500;
        return {
          brand: p.brandName, name: p.name, category: p.category, priceCents: p.priceCents, url: p.productUrl,
          urlVerdict: url, inBudget: p.priceCents !== null && p.priceCents <= cap,
          preferredBrand: W.brands.some((b) => norm(b) === norm(p.brandName)),
          thinCategory: p.category === 'Outerwear' || p.category === 'Shoes' || p.category === 'Pants',
        };
      }));
      return { ok: true as const, picks, sources: r.sources.length, ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage, searchText: r.searchText.slice(0, 3000) };
    } catch (e) {
      return { ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const picks = good.flatMap((r) => r.picks);
  const verdicts: Record<string, number> = {};
  for (const p of picks) verdicts[p.urlVerdict.verdict] = (verdicts[p.urlVerdict.verdict] ?? 0) + 1;
  const checkable = picks.filter((p) => p.urlVerdict.verdict !== 'unverifiable');
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    avgPicks: Math.round((10 * picks.length) / (good.length || 1)) / 10,
    urlVerdicts: verdicts,
    workingLinkRate: pct(checkable.filter((p) => p.urlVerdict.verdict === 'ok').length, checkable.length),
    inBudgetRate: pct(picks.filter((p) => p.inBudget).length, picks.length),
    preferredBrandRate: pct(picks.filter((p) => p.preferredBrand).length, picks.length),
    thinCategoryRate: pct(picks.filter((p) => p.thinCategory).length, picks.length),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
  };
  return { summary, rows };
}

// ── Find items with explicit inputs (hard filters must hold on every pick) ──
async function evalDiscoveryInputs(run: PlanRun) {
  const cfg: RunCfg = { model: run.model, thinking: run.thinking };
  const reps = run.repeats ?? 1;
  const jobs = discoveryCases.flatMap((c) => Array.from({ length: reps }, () => c));
  const rows = await pool(jobs, 1, async (c) => {
    const t0 = Date.now();
    try {
      const brands = c.brands?.length ? c.brands : W.brands;
      const r = await discoveryVariantsV2.v2({
        brands, budgetRules: W.budgetRules, scenarioSlugs: W.scenarios.map((s) => s.slug),
        category: c.category ?? null, scenarioName: c.scenarioName ?? null, weatherMode: c.weatherMode ?? null,
        maxPriceCents: c.maxPriceCents ?? null, note: c.note ?? null,
        thinCategories: c.category ? undefined : [{ category: 'Outerwear', count: 0 }, { category: 'Shoes', count: 1 }],
      }, cfg);
      const picks = r.picks.map((p) => ({
        brand: p.brandName, name: p.name, category: p.category, priceCents: p.priceCents, url: p.productUrl,
        categoryOk: !c.category || p.category === c.category,
        priceOk: c.maxPriceCents == null || (p.priceCents !== null && p.priceCents <= c.maxPriceCents),
        brandOk: !c.brands?.length || c.brands.some((b) => norm(b) === norm(p.brandName)),
        weatherOk: !c.weatherMode || c.weatherMode === 'All' || p.weatherMode === 'All' || p.weatherMode === c.weatherMode,
      }));
      return { id: c.id, ok: true as const, rawPicks: r.rawPicks, picks, ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const picks = good.flatMap((r) => r.picks);
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    avgPicksAfterLinkCheck: Math.round((10 * picks.length) / (good.length || 1)) / 10,
    keptAfterLinkCheckRate: pct(picks.length, good.reduce((n, r) => n + Math.min(3, r.rawPicks), 0)),
    hardFilterPassRate: pct(picks.filter((p) => p.categoryOk && p.priceOk && p.brandOk).length, picks.length),
    categoryOkRate: pct(picks.filter((p) => p.categoryOk).length, picks.length),
    priceOkRate: pct(picks.filter((p) => p.priceOk).length, picks.length),
    brandOkRate: pct(picks.filter((p) => p.brandOk).length, picks.length),
    weatherOkRate: pct(picks.filter((p) => p.weatherOk).length, picks.length),
    emptyRuns: good.filter((r) => r.picks.length === 0).map((r) => r.id),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
  };
  return { summary, rows };
}

// ── Find similar (live Find since #108): same prompt and link checks as production ──
const SimilarJudge = z.object({
  picks: z.array(z.object({ index: z.number().int(), similar: z.boolean(), sameProduct: z.boolean(), why: z.string() })),
});
async function evalDiscoverySimilar(run: PlanRun) {
  const reps = run.repeats ?? 1;
  const jobs = similarCases.flatMap((c) => Array.from({ length: reps }, () => c));
  const rows = await pool(jobs, 1, async (c) => {
    const t0 = Date.now();
    try {
      const dp = buildDiscoveryPromptByVersion(PROMPT_VERSIONS.discover_shopping, {
        brands: [], budgetRules: [], scenarioSlugs: W.scenarios.map((s) => s.slug), audience: c.audience, sizes: c.sizes,
        category: c.item.category, scenarioName: null, weatherMode: c.item.weatherMode, maxPriceCents: null,
        note: similarNote(c.item), thinCategories: [],
      });
      // mode "force-search": Flash-Lite answered from memory on Dec 30, so ask it to search first.
      const force = run.mode === 'force-search'
        ? 'Before answering, use Google Search to find current product pages for every pick. Do not answer from memory: each pick must come from a search result you found now, with its live price.\n\n'
        : '';
      const r = await generateJson({ model: run.model, search: true, thinking: run.thinking ?? DISCOVERY_THINKING, schema: DiscoveryPicksSchemaV2, prompt: force + dp.prompt });
      const searchCost = costUsd(run.model, r.usage, true);
      const raw = r.object.picks.slice(0, 4);
      const checked = [];
      for (const p of raw) {
        const resolved = p.productUrl ? await resolveRedirect(p.productUrl) : null;
        const link = await verifyProductLink(resolved, p.brandName, p.name);
        checked.push({ brand: p.brandName, name: p.name, category: p.category, price: p.price, url: link.url, linkVerdict: link.verdict, categoryOk: p.category === c.item.category });
      }
      const target = `${c.item.brandName} ${c.item.name}, ${c.item.color} (${c.item.category}, for ${c.audience})`;
      const j = checked.length ? await generateJson({
        model: 'gemini-3.1-flash-lite', schema: SimilarJudge,
        prompt: `A shopper asked for options similar to: ${target}. Judge each pick. similar = same kind of item and look, for the same wearer, a real alternative they might buy. sameProduct = it is the very same product.\n` + checked.map((p, i) => `${i}: ${p.brand} ${p.name} (${p.category})`).join('\n'),
      }) : null;
      const judged = j?.object.picks ?? [];
      const picks = checked.map((p, i) => ({ ...p, similar: judged.find((x) => x.index === i)?.similar ?? false, sameProduct: judged.find((x) => x.index === i)?.sameProduct ?? false }));
      return { id: c.id, ok: true as const, picks, ms: Date.now() - t0, costUsd: searchCost, searchQueries: r.usage.searchQueries, usage: r.usage };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const picks = good.flatMap((r) => r.picks);
  const liveLink = (p: (typeof picks)[number]) => p.linkVerdict === 'ok' || p.linkVerdict === 'unverifiable';
  const usable = picks.filter((p) => liveLink(p) && p.similar && !p.sameProduct && p.categoryOk);
  return {
    summary: {
      runs: rows.length,
      successRate: pct(good.length, rows.length),
      picksPerRun: Math.round((10 * picks.length) / (good.length || 1)) / 10,
      liveLinkRate: pct(picks.filter(liveLink).length, picks.length),
      similarRate: pct(picks.filter((p) => p.similar && !p.sameProduct).length, picks.length),
      usablePicksPerRun: Math.round((10 * usable.length) / (good.length || 1)) / 10,
      avgTokenCostUsd: good.reduce((n, r) => n + (r.usage ? costUsd(run.model, r.usage, false) : 0), 0) / (good.length || 1),
      avgMeterCostUsd: good.reduce((n, r) => n + (r.costUsd ?? 0), 0) / (good.length || 1),
      avgSearchQueries: good.reduce((n, r) => n + (r.searchQueries ?? 0), 0) / (good.length || 1),
      avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
    },
    rows,
  };
}

// ── Try-on ─────────────────────────────────────────────────────────────────
async function evalModels() {
  const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '';
  const out: { name: string; methods: string[]; inLimit?: number; outLimit?: number }[] = [];
  let page = '';
  do {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${page ? `&pageToken=${page}` : ''}`, { headers: { 'x-goog-api-key': key } });
    const j = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number; outputTokenLimit?: number }[]; nextPageToken?: string };
    for (const m of j.models ?? []) out.push({ name: m.name.replace('models/', ''), methods: m.supportedGenerationMethods ?? [], inLimit: m.inputTokenLimit, outLimit: m.outputTokenLimit });
    page = j.nextPageToken ?? '';
  } while (page);
  return { summary: { generateContentModels: out.filter((m) => m.methods.includes('generateContent')).map((m) => m.name) }, rows: out };
}

async function evalProbe(run: PlanRun) {
  const c = intakeCases[0];
  const t0 = Date.now();
  try {
    const r = await intakeVariants.v1({ stage: c.stage, rawInput: c.rawInput, pageSnippet: c.pageSnippet, scenarios: W.scenarios }, { model: run.model });
    return { summary: { ok: true, ms: Date.now() - t0, usage: r.meter.usage, costUsd: r.meter.costUsd }, rows: [] };
  } catch (e) {
    return { summary: { ok: false, ms: Date.now() - t0, error: String(e).slice(0, 1500) }, rows: [] };
  }
}

async function evalTryonSetup(run: PlanRun) {
  const { setupTryonReferences } = await import('./tryon.ts');
  const out = await setupTryonReferences(run.model, (run as { size?: string }).size ?? '1K');
  return { summary: out, rows: [] };
}

async function evalTryonQuality(run: PlanRun) {
  const { spec, runTryonCase } = await import('./tryon.ts');
  const rows = [];
  for (const c of spec().cases) {
    try { rows.push(await runTryonCase(c.id, run.model, run.model2 ?? 'gemini-3-flash-preview', join(resultsDir, 'tryon'), (run as { size?: string }).size ?? '1K')); }
    catch (e) { rows.push({ id: c.id, ok: false as const, error: String(e).slice(0, 600) }); }
  }
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const avg = (f: (r: (typeof good)[number]) => number) => (good.length ? Math.round((100 * good.reduce((n, r) => n + f(r), 0)) / good.length) / 100 : 0);
  return {
    summary: {
      cases: rows.length,
      imageReturnedRate: pct(good.length, rows.length),
      passRate: pct(good.filter((r) => r.pass).length, good.length),
      avgGarmentFidelity: avg((r) => r.garmentFidelity),
      avgSameIdentity: avg((r) => r.judged.sameIdentity),
      missingOrExtraCases: good.filter((r) => r.judged.extraOrMissing.length).map((r) => r.id),
      costUsd: Math.round(good.reduce((n, r) => n + r.renderCostUsd + r.judgeCostUsd, 0) * 1000) / 1000,
    },
    rows,
  };
}

async function evalTryon() {
  const ids = ['gemini-2.5-flash-image-preview', 'gemini-2.5-flash-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image'];
  const exists: Record<string, boolean> = {};
  for (const id of ids) exists[id] = await modelExists(id);
  return { summary: { modelExists: exists }, rows: [] };
}

async function main() {
  const planPath = process.argv[2] ?? join(here, 'plan.json');
  const plan = JSON.parse(readFileSync(planPath, 'utf8')) as { runs: PlanRun[] };
  mkdirSync(resultsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    writeFileSync(join(resultsDir, 'status.json'), JSON.stringify({ at: stamp, status: 'missing GEMINI_API_KEY secret' }, null, 2));
    console.log('missing key');
    return;
  }
  const summaryPath = join(resultsDir, 'SUMMARY.md');
  if (!existsSync(summaryPath)) writeFileSync(summaryPath, '# Eval runs\n\n');
  for (const run of plan.runs) {
    const label = run.label ?? `${run.feature}-${run.variant}-${run.model}`;
    console.log(`running ${label}`);
    const t0 = Date.now();
    let out: { summary: unknown; rows: unknown[] };
    try {
      out = run.feature === 'intake' ? await evalIntake(run)
        : run.feature === 'outfits' ? await evalOutfits(run)
        : run.feature === 'outfit-inputs' ? await evalOutfitInputs(run)
        : run.feature === 'watchlist' ? await evalWatchlist(run)
        : run.feature === 'discovery' ? await evalDiscovery(run)
        : run.feature === 'discovery-inputs' ? await evalDiscoveryInputs(run)
        : run.feature === 'discovery-similar' ? await evalDiscoverySimilar(run)
        : run.feature === 'models' ? await evalModels()
        : run.feature === 'probe' ? await evalProbe(run)
        : run.feature === 'tryon-quality' ? await evalTryonQuality(run)
        : run.feature === 'tryon-setup' ? await evalTryonSetup(run)
        : await evalTryon();
    } catch (e) {
      out = { summary: { fatal: String(e) }, rows: [] };
    }
    const file = `${stamp}-${label.replace(/[^a-z0-9.-]+/gi, '_')}.json`;
    writeFileSync(join(resultsDir, file), JSON.stringify({ run, seconds: Math.round((Date.now() - t0) / 1000), ...out }, null, 2));
    appendFileSync(summaryPath, `- ${stamp} **${label}**: \`${JSON.stringify(out.summary)}\`\n`);
    console.log(JSON.stringify(out.summary));
  }
  writeFileSync(join(resultsDir, 'status.json'), JSON.stringify({ at: stamp, status: 'done', runs: plan.runs.length }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
