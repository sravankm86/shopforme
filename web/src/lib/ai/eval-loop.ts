// Pure mathematical & policy helpers for the closed eval-production loop:
// - Distribution gap detection (harvest targets: >=5% prod share, <5 eval cases)
// - Wilson 95% confidence intervals & correlation sufficiency (<10 events = insufficient)
// - Deterministic 20% frozen holdout assignment
// - Canary rollout traffic splitting
// - Ship gate check (no slice down >2 points, cost within budget)
// - Repeated rejection/pass reason detection for rule proposals
import { createHash } from 'crypto';

export interface DistributionRow {
  sliceKey: string;
  job: string;
  dimension: string;
  value: string;
  prodCount: number;
  prodTotalForJob: number;
  prodShare: number;
  evalCount: number;
  isHarvestTarget: boolean;
}

export function shouldFlagHarvestTarget(prodShare: number, evalCount: number): boolean {
  return prodShare >= 0.05 && evalCount < 5;
}

export function computeDistributionReport(
  prodCountsBySlice: Map<string, number>,
  prodTotalByJob: Map<string, number>,
  evalCountsBySlice: Map<string, number>,
): DistributionRow[] {
  const allKeys = new Set([...prodCountsBySlice.keys(), ...evalCountsBySlice.keys()]);
  const rows: DistributionRow[] = [];

  for (const sliceKey of allKeys) {
    const pipeIdx = sliceKey.indexOf('|');
    const eqIdx = sliceKey.indexOf('=', pipeIdx + 1);
    const job = pipeIdx >= 0 ? sliceKey.slice(0, pipeIdx) : sliceKey;
    const dimension = pipeIdx >= 0 && eqIdx > pipeIdx ? sliceKey.slice(pipeIdx + 1, eqIdx) : 'unknown';
    const value = eqIdx >= 0 ? sliceKey.slice(eqIdx + 1) : '';
    const prodCount = prodCountsBySlice.get(sliceKey) ?? 0;
    const prodTotalForJob = prodTotalByJob.get(job) ?? 0;
    const prodShare = prodTotalForJob > 0 ? prodCount / prodTotalForJob : 0;
    const evalCount = evalCountsBySlice.get(sliceKey) ?? 0;

    rows.push({
      sliceKey,
      job,
      dimension,
      value,
      prodCount,
      prodTotalForJob,
      prodShare: Math.round(prodShare * 10000) / 10000,
      evalCount,
      isHarvestTarget: shouldFlagHarvestTarget(prodShare, evalCount),
    });
  }

  return rows.sort((a, b) => {
    if (a.isHarvestTarget !== b.isHarvestTarget) return a.isHarvestTarget ? -1 : 1;
    if (b.prodShare !== a.prodShare) return b.prodShare - a.prodShare;
    return a.sliceKey.localeCompare(b.sliceKey);
  });
}

export interface ConfidenceInterval {
  low: number;
  high: number;
}

/** Wilson score 95% confidence interval for a binomial proportion (z = 1.959964). */
export function wilsonInterval95(successes: number, total: number): ConfidenceInterval | null {
  if (total <= 0) return null;
  const clamped = Math.max(0, Math.min(total, successes));
  const z = 1.959963984540054;
  const z2 = z * z;
  const p = clamped / total;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return {
    low: Math.round(Math.max(0, center - half) * 10000) / 10000,
    high: Math.round(Math.min(1, center + half) * 10000) / 10000,
  };
}

export interface CorrelationEntry {
  job: string;
  sliceKey: string;
  promptVersion: string;
  evalPassed: number;
  evalTotal: number;
  evalPassRate: number | null;
  evalCi95: ConfidenceInterval | null;
  prodSuccesses: number;
  prodTotal: number;
  prodRate: number | null;
  prodCi95: ConfidenceInterval | null;
  gap: number | null;
  status: 'ok' | 'insufficient';
}

export function computeCorrelationEntry(input: {
  job: string;
  sliceKey: string;
  promptVersion: string;
  evalPassed: number;
  evalTotal: number;
  prodSuccesses: number;
  prodTotal: number;
}): CorrelationEntry {
  const evalPassRate = input.evalTotal > 0 ? Math.round((input.evalPassed / input.evalTotal) * 10000) / 10000 : null;
  const prodRate = input.prodTotal > 0 ? Math.round((input.prodSuccesses / input.prodTotal) * 10000) / 10000 : null;
  const status = input.prodTotal < 10 ? 'insufficient' : 'ok';
  const gap =
    evalPassRate !== null && prodRate !== null
      ? Math.round((evalPassRate - prodRate) * 10000) / 10000
      : null;

  return {
    job: input.job,
    sliceKey: input.sliceKey,
    promptVersion: input.promptVersion,
    evalPassed: input.evalPassed,
    evalTotal: input.evalTotal,
    evalPassRate,
    evalCi95: wilsonInterval95(input.evalPassed, input.evalTotal),
    prodSuccesses: input.prodSuccesses,
    prodTotal: input.prodTotal,
    prodRate,
    prodCi95: wilsonInterval95(input.prodSuccesses, input.prodTotal),
    gap,
    status,
  };
}

/** Deterministic 20% frozen holdout assignment (never used for tuning). */
export function assignHoldoutDeterministic(caseId: string): boolean {
  const digest = createHash('sha256').update(caseId).digest();
  return digest[0] % 5 === 0;
}

export interface RolloutConfigLike {
  activePromptVersion: string;
  activeModel: string;
  candidatePromptVersion: string | null;
  candidateModel: string | null;
  candidateSharePct: number;
  status: string;
}

export function pickRolloutVariant(
  config: RolloutConfigLike | null | undefined,
  seedKey: string,
): { promptVersion: string; model: string; isCandidate: boolean } | null {
  if (!config) return null;
  const share = Math.max(0, Math.min(100, Math.round(config.candidateSharePct ?? 0)));
  if (
    config.status === 'canary' &&
    config.candidatePromptVersion &&
    config.candidateModel &&
    share > 0
  ) {
    const bucket = createHash('sha256').update(seedKey).digest()[0] % 100;
    if (bucket < share) {
      return {
        promptVersion: config.candidatePromptVersion,
        model: config.candidateModel,
        isCandidate: true,
      };
    }
  }
  return {
    promptVersion: config.activePromptVersion,
    model: config.activeModel,
    isCandidate: false,
  };
}

export interface GateSliceResult {
  sliceKey: string;
  baselineRate: number;
  candidateRate: number;
}

export interface ShipGateResult {
  passed: boolean;
  reasons: string[];
  regressedSlices: string[];
  costWithinBudget: boolean;
}

/**
 * Ship gate: candidate must pass synthetic + private evals (holdout included),
 * with NO slice down more than 2 percentage points (-0.02) and cost within budget.
 */
export function evaluateShipGate(input: {
  syntheticPassed: boolean;
  privatePassed: boolean;
  holdoutIncluded: boolean;
  slices: GateSliceResult[];
  candidateCostUsdPerRun: number;
  maxCostUsdPerRun: number | null;
}): ShipGateResult {
  const reasons: string[] = [];
  if (!input.syntheticPassed) reasons.push('synthetic_eval_failed');
  if (!input.privatePassed) reasons.push('private_eval_failed');
  if (!input.holdoutIncluded) reasons.push('holdout_missing');

  const regressedSlices: string[] = [];
  for (const s of input.slices) {
    if (s.candidateRate - s.baselineRate < -0.02 - 1e-9) {
      regressedSlices.push(s.sliceKey);
    }
  }
  if (regressedSlices.length > 0) {
    reasons.push(`slice_regression:${regressedSlices.join(',')}`);
  }

  const costWithinBudget =
    input.maxCostUsdPerRun === null ||
    input.maxCostUsdPerRun <= 0 ||
    input.candidateCostUsdPerRun <= input.maxCostUsdPerRun;
  if (!costWithinBudget) reasons.push('cost_over_budget');

  return {
    passed: reasons.length === 0,
    reasons,
    regressedSlices,
    costWithinBudget,
  };
}

export function detectRepeatedReasons(
  reasonEvents: { reason: string; kind: 'rejection' | 'pass' }[],
  threshold = 3,
): { reason: string; kind: 'rejection' | 'pass'; count: number }[] {
  const counts = new Map<string, { reason: string; kind: 'rejection' | 'pass'; count: number }>();
  for (const ev of reasonEvents) {
    const clean = ev.reason.trim();
    if (!clean) continue;
    const key = `${ev.kind}:${clean.toLowerCase()}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { reason: clean, kind: ev.kind, count: 1 });
  }
  return [...counts.values()]
    .filter((x) => x.count >= threshold)
    .sort((a, b) => b.count - a.count);
}
