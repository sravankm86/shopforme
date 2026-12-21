import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignHoldoutDeterministic,
  computeCorrelationEntry,
  computeDistributionReport,
  detectRepeatedReasons,
  evaluateShipGate,
  pickRolloutVariant,
  shouldFlagHarvestTarget,
  wilsonInterval95,
} from './eval-loop.ts';

test('distribution report flags slices with >=5% production share and <5 eval cases', () => {
  assert.equal(shouldFlagHarvestTarget(0.05, 4), true);
  assert.equal(shouldFlagHarvestTarget(0.05, 5), false);
  assert.equal(shouldFlagHarvestTarget(0.049, 0), false);

  const prod = new Map([
    ['judge_watchlist|category=Shirts', 6],
    ['judge_watchlist|category=Shoes', 1],
  ]);
  const total = new Map([['judge_watchlist', 10]]);
  const evals = new Map([
    ['judge_watchlist|category=Shirts', 2],
    ['judge_watchlist|category=Shoes', 1],
  ]);
  const report = computeDistributionReport(prod, total, evals);
  const shirts = report.find((r) => r.value === 'Shirts')!;
  const shoes = report.find((r) => r.value === 'Shoes')!;
  assert.equal(shirts.isHarvestTarget, true);
  assert.equal(shirts.prodShare, 0.6);
  assert.equal(shoes.isHarvestTarget, true);
  assert.equal(shoes.prodShare, 0.1);
});

test('correlation marks <10 prod events insufficient and computes Wilson 95% CI', () => {
  const ci = wilsonInterval95(8, 10)!;
  assert.ok(ci.low > 0.4 && ci.low < 0.8);
  assert.ok(ci.high > 0.8 && ci.high <= 1);
  assert.equal(wilsonInterval95(0, 0), null);

  const small = computeCorrelationEntry({
    job: 'build_outfits',
    sliceKey: 'build_outfits|weather=Cold',
    promptVersion: 'outfits-v2',
    evalPassed: 9,
    evalTotal: 10,
    prodSuccesses: 7,
    prodTotal: 9,
  });
  assert.equal(small.status, 'insufficient');
  assert.equal(small.gap, 0.1222);

  const ok = computeCorrelationEntry({
    job: 'build_outfits',
    sliceKey: 'build_outfits|weather=Hot',
    promptVersion: 'outfits-v2',
    evalPassed: 9,
    evalTotal: 10,
    prodSuccesses: 8,
    prodTotal: 10,
  });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.gap, 0.1);
});

test('holdout assignment is deterministic at ~20%', () => {
  const first = assignHoldoutDeterministic('case-abc-123');
  assert.equal(first, assignHoldoutDeterministic('case-abc-123'));
  let holdouts = 0;
  for (let i = 0; i < 500; i++) {
    if (assignHoldoutDeterministic(`case-${i}`)) holdouts += 1;
  }
  assert.ok(holdouts > 70 && holdouts < 130, `expected ~100 holdouts out of 500, got ${holdouts}`);
});

test('pickRolloutVariant routes canary share deterministically', () => {
  const cfg = {
    activePromptVersion: 'watchlist-v3',
    activeModel: 'gemini-3.1-flash-lite',
    candidatePromptVersion: 'watchlist-v4',
    candidateModel: 'gemini-3.1-flash-lite',
    candidateSharePct: 20,
    status: 'canary',
  };
  let canaryCount = 0;
  for (let i = 0; i < 500; i++) {
    if (pickRolloutVariant(cfg, `seed-${i}`)?.isCandidate) canaryCount += 1;
  }
  assert.ok(canaryCount > 60 && canaryCount < 140, `expected ~100 canary runs, got ${canaryCount}`);
  assert.equal(pickRolloutVariant({ ...cfg, status: 'stable' }, 'seed-1')?.isCandidate, false);
});

test('evaluateShipGate rejects >2pt slice regression or cost overrun', () => {
  const pass = evaluateShipGate({
    syntheticPassed: true,
    privatePassed: true,
    holdoutIncluded: true,
    slices: [{ sliceKey: 'judge_watchlist|category=Shirts', baselineRate: 0.9, candidateRate: 0.88 }],
    candidateCostUsdPerRun: 0.004,
    maxCostUsdPerRun: 0.005,
  });
  assert.equal(pass.passed, true);

  const fail = evaluateShipGate({
    syntheticPassed: true,
    privatePassed: true,
    holdoutIncluded: true,
    slices: [{ sliceKey: 'judge_watchlist|category=Shirts', baselineRate: 0.9, candidateRate: 0.87 }],
    candidateCostUsdPerRun: 0.006,
    maxCostUsdPerRun: 0.005,
  });
  assert.equal(fail.passed, false);
  assert.ok(fail.regressedSlices.includes('judge_watchlist|category=Shirts'));
  assert.equal(fail.costWithinBudget, false);
});

test('detectRepeatedReasons surfaces reasons occurring >= 3 times', () => {
  const repeated = detectRepeatedReasons([
    { reason: 'Too bulky', kind: 'rejection' },
    { reason: 'too bulky', kind: 'rejection' },
    { reason: 'Too bulky ', kind: 'rejection' },
    { reason: 'Duplicate', kind: 'pass' },
    { reason: 'Duplicate', kind: 'pass' },
  ]);
  assert.equal(repeated.length, 1);
  assert.equal(repeated[0].count, 3);
});
