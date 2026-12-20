// Eval runner. Usage: node evals/run.ts evals/plan.json
// Writes evals/results/<stamp>-<label>.json and appends a line per run to evals/results/SUMMARY.md.
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Thinking } from '../src/lib/ai/gemini.ts';
import { modelExists } from '../src/lib/ai/gemini.ts';
import * as W from './fixtures/wardrobe.ts';
import { intakeCases } from './fixtures/intake-cases.ts';
import { watchCases, watchTargetId } from './fixtures/watchlist-cases.ts';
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

// ── Judge watchlist ────────────────────────────────────────────────────────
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
          openGaps: W.openGaps,
          policies: [...W.policies, { kind: 'limit', statement: W.budgetRules[0] }],
          scenarios: W.scenarios.map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
        },
        { guardItems: [...(W.items as GuardItem[]), targetGuard], guardOutfits: W.outfits, caps: { overall: 5, perScenario: Object.fromEntries(W.scenarios.map((s) => [s.id, s.repeatCap])), exemptCategories: ['Shoes'] }, slugById },
        cfg,
      );
      const o = r.object;
      return {
        id: c.id, ok: true as const, gold: c.gold, got: o.recommendation, correct: o.recommendation === c.gold,
        summaryFormatOk: o.valueSummary.startsWith('Value:'),
        looksProposed: o.tentativeOutfits.length, looksValid: r.gate.accepted.length,
        looksIncludeTarget: o.tentativeOutfits.filter((l) => l.items.some((e) => e.itemId === tid)).length,
        rejectReasons: r.gate.rejected.flatMap((x) => x.reasons.map((s) => s.split(':')[0])),
        valueSummary: o.valueSummary,
        rawLooks: (r as { rawLooks?: unknown }).rawLooks,
        ms: Date.now() - t0, costUsd: r.meter.costUsd, usage: r.meter.usage,
      };
    } catch (e) {
      return { id: c.id, ok: false as const, ms: Date.now() - t0, ...errInfo(e) };
    }
  });
  const good = rows.filter((r) => r.ok) as Extract<(typeof rows)[number], { ok: true }>[];
  const dupIds = new Set(['exact-dup-tee', 'dup-shorts', 'dup-overall', 'synthetic-polo']);
  const summary = {
    runs: rows.length,
    successRate: pct(good.length, rows.length),
    agreement: pct(good.filter((r) => r.correct).length, good.length),
    duplicateNoBuy: pct(good.filter((r) => dupIds.has(r.id) && r.got === 'No buy').length, good.filter((r) => dupIds.has(r.id)).length),
    misses: good.filter((r) => !r.correct).map((r) => `${r.id}:${r.got}`),
    summaryFormatOk: pct(good.filter((r) => r.summaryFormatOk).length, good.length),
    looksValidRate: pct(good.reduce((n, r) => n + r.looksValid, 0), good.reduce((n, r) => n + r.looksProposed, 0)),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
    avgThoughtTokens: Math.round(good.reduce((n, r) => n + r.usage.thoughtTokens, 0) / (good.length || 1)),
    avgInputTokens: Math.round(good.reduce((n, r) => n + r.usage.inputTokens, 0) / (good.length || 1)),
  };
  return { summary, rows };
}

// ── Discover shopping ──────────────────────────────────────────────────────
const BRAND_HOSTS: Record<string, string[]> = {
  'janie and jack': ['janieandjack'], zara: ['zara'], gap: ['gap'], primary: ['primary'], 'hanna andersson': ['hannaandersson'],
  'h m': ['hm'], 'old navy': ['oldnavy'], 'stride rite': ['striderite'], patagonia: ['patagonia'], "carter s": ['carters'], hunter: ['hunterboots', 'hunter'],
};

async function checkUrl(url: string | null, brand: string, name: string) {
  if (!url) return { verdict: 'missing' };
  let host = '';
  try { host = new URL(url).hostname; } catch { return { verdict: 'invalid' }; }
  if (/vertexaisearch|googleusercontent|google\.com/.test(host)) return { verdict: 'redirect_link', host };
  const want = BRAND_HOSTS[norm(brand)] ?? [norm(brand).replace(/ /g, '')];
  const brandHost = want.some((w) => host.replace(/[^a-z0-9]/g, '').includes(w));
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
    const finalHost = new URL(res.url).hostname;
    if (res.status === 404 || res.status === 410) return { verdict: 'dead', status: res.status, host };
    if (!res.ok) return { verdict: brandHost ? 'unverifiable' : 'off_brand', status: res.status, host };
    const html = (await res.text()).slice(0, 200000);
    const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '';
    const words = norm(name).split(' ').filter((w) => w.length > 3);
    const hit = words.filter((w) => norm(html).includes(w)).length;
    const looksLikeProduct = words.length ? hit / words.length >= 0.5 : false;
    const redirectedHome = new URL(res.url).pathname.length <= 4;
    if (!brandHost) return { verdict: 'off_brand', status: res.status, host: finalHost, title };
    if (redirectedHome || !looksLikeProduct) return { verdict: 'not_product', status: res.status, host: finalHost, title: title.slice(0, 120) };
    return { verdict: 'ok', status: res.status, host: finalHost, title: title.slice(0, 120) };
  } catch (e) {
    return { verdict: brandHost ? 'unverifiable' : 'off_brand', error: String(e).slice(0, 120), host };
  }
}

async function evalDiscovery(run: PlanRun) {
  const variant = (run.variant === 'v2' ? discoveryVariantsV2.v2 : discoveryVariants[run.variant as keyof typeof discoveryVariants]) as typeof discoveryVariants.v1;
  const cfg: RunCfg = { model: run.model, thinking: run.thinking, model2: run.model2 };
  const reps = run.repeats ?? 3;
  const input = {
    gaps: W.openGaps.map((g) => ({ problem: g })),
    brands: W.brands, budgetRules: W.budgetRules,
    scenarioSlugs: W.scenarios.map((s) => s.slug),
  };
  const rows = await pool(Array.from({ length: reps }, (_, i) => i), 2, async () => {
    const t0 = Date.now();
    try {
      const r = await variant(input, cfg);
      const picks = await Promise.all(r.picks.map(async (p) => {
        const url = await checkUrl(p.productUrl, p.brandName, p.name);
        const cap = ['Outerwear', 'Shoes'].includes(p.category) ? 9000 : 4500;
        return {
          brand: p.brandName, name: p.name, category: p.category, priceCents: p.priceCents, url: p.productUrl,
          urlVerdict: url, inBudget: p.priceCents !== null && p.priceCents <= cap,
          preferredBrand: W.brands.some((b) => norm(b) === norm(p.brandName)),
          fitsGap: p.category === 'Outerwear' || p.category === 'Shoes' || /jean|denim/i.test(p.name),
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
    fitsGapRate: pct(picks.filter((p) => p.fitsGap).length, picks.length),
    avgCostUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0) / rows.length,
    avgMs: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length),
  };
  return { summary, rows };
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
        : run.feature === 'watchlist' ? await evalWatchlist(run)
        : run.feature === 'discovery' ? await evalDiscovery(run)
        : run.feature === 'models' ? await evalModels()
        : run.feature === 'probe' ? await evalProbe(run)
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
