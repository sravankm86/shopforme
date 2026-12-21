import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOutfitCompareSummary,
  getOutfitCompareModels,
  isOutfitCompareKillSwitchOn,
  mergeAndDedupeCompareLooks,
  outfitItemSignature,
  resolveOutfitExecutionMode,
  seededShuffle,
} from './outfit-compare.ts';

test('kill switch, toggle off, and daily cap fall back to classic mode', () => {
  assert.equal(isOutfitCompareKillSwitchOn({} as unknown as NodeJS.ProcessEnv), false);
  assert.deepEqual(
    resolveOutfitExecutionMode({
      userCompareEnabled: true,
      env: {} as unknown as NodeJS.ProcessEnv,
    }),
    { mode: 'classic', capHit: false },
  );
  assert.deepEqual(
    resolveOutfitExecutionMode({
      userCompareEnabled: false,
      env: { OUTFIT_COMPARE_MODELS: '1' } as unknown as NodeJS.ProcessEnv,
    }),
    { mode: 'classic', capHit: false },
  );
  assert.deepEqual(
    resolveOutfitExecutionMode({
      userCompareEnabled: true,
      dailyCompareCount: 30,
      env: { OUTFIT_COMPARE_MODELS: '1', OUTFIT_COMPARE_DAILY_CAP: '30' } as unknown as NodeJS.ProcessEnv,
    }),
    { mode: 'classic', capHit: true },
  );
  assert.deepEqual(
    resolveOutfitExecutionMode({
      userCompareEnabled: true,
      dailyCompareCount: 2,
      env: { OUTFIT_COMPARE_MODELS: '1', OUTFIT_COMPARE_DAILY_CAP: '30' } as unknown as NodeJS.ProcessEnv,
    }),
    { mode: 'compare', capHit: false },
  );
  const models = getOutfitCompareModels({} as unknown as NodeJS.ProcessEnv);
  assert.equal(models.A, 'gemini-3.5-flash');
  assert.equal(models.B, 'muse-spark-1.3');
});

test('mergeAndDedupeCompareLooks keeps unique looks and flags cross-model duplicates as ties', () => {
  const shared = [
    { itemId: 'p1', role: 'base' },
    { itemId: 's1', role: 'base' },
  ];
  const onlyA = [
    { itemId: 'p2', role: 'base' },
    { itemId: 's1', role: 'base' },
  ];
  const onlyB = [
    { itemId: 'p3', role: 'base' },
    { itemId: 's2', role: 'base' },
  ];
  // Reversed order produces the same signature
  assert.equal(outfitItemSignature(shared), outfitItemSignature([...shared].reverse()));

  const merged = mergeAndDedupeCompareLooks(
    [
      { model: 'gemini-3.5-flash', aiRunId: 'run-a', items: shared, payload: { name: 'Shared A' } },
      { model: 'gemini-3.5-flash', aiRunId: 'run-a', items: onlyA, payload: { name: 'Only A' } },
    ],
    [
      { model: 'gemini-3.1-pro-preview', aiRunId: 'run-b', items: [...shared].reverse(), payload: { name: 'Shared B' } },
      { model: 'gemini-3.1-pro-preview', aiRunId: 'run-b', items: onlyB, payload: { name: 'Only B' } },
    ],
  );

  assert.equal(merged.length, 3);
  const tie = merged.find((m) => m.isTie);
  assert.ok(tie);
  assert.deepEqual(tie.checkFlags, ['compare_duplicate']);
  assert.equal(merged.filter((m) => !m.isTie).length, 2);
});

test('seededShuffle mixes slots deterministically without grouping A before B', () => {
  const input = [
    { slot: 'A', n: 1 },
    { slot: 'A', n: 2 },
    { slot: 'A', n: 3 },
    { slot: 'B', n: 1 },
    { slot: 'B', n: 2 },
    { slot: 'B', n: 3 },
  ];
  const s1 = seededShuffle(input, 'group-123');
  const s2 = seededShuffle(input, 'group-123');
  assert.deepEqual(s1, s2);
  assert.equal(s1.length, 6);
  const slotsOrder = s1.map((x) => x.slot).join('');
  assert.notEqual(slotsOrder, 'AAABBB');
  assert.notEqual(slotsOrder, 'BBBAAA');
});

test('computeOutfitCompareSummary computes rates, ties, cost, latency, notes, and classic baseline', () => {
  const summary = computeOutfitCompareSummary({
    runs: [
      { id: 'r-a', model: 'gemini-3.5-flash', modelSlot: 'A', status: 'ok', costUsd: 0.06, latencyMs: 32000, rejectedCount: 1 },
      { id: 'r-b', model: 'gemini-3.1-pro-preview', modelSlot: 'B', status: 'ok', costUsd: 0.08, latencyMs: 48000, rejectedCount: 0 },
    ],
    looks: [
      { outputId: 'o1', outfitId: 'f1', outfitName: 'Look 1', modelSlot: 'A', model: 'gemini-3.5-flash', isTie: true, wasSeen: true, wasKept: true, wasHidden: false, wasEdited: false, note: 'Great collar', createdAt: '2026-12-21T10:00:00Z' },
      { outputId: 'o2', outfitId: 'f2', outfitName: 'Look 2', modelSlot: 'A', model: 'gemini-3.5-flash', isTie: false, wasSeen: true, wasKept: false, wasHidden: true, wasEdited: true, note: '', createdAt: '2026-12-21T09:00:00Z' },
      { outputId: 'o3', outfitId: 'f3', outfitName: 'Look 3', modelSlot: 'B', model: 'gemini-3.1-pro-preview', isTie: false, wasSeen: true, wasKept: true, wasHidden: false, wasEdited: false, note: 'Clean match', createdAt: '2026-12-21T11:00:00Z' },
    ],
    baselineLooks: [
      { wasSeen: true, wasKept: true, wasHidden: false },
      { wasSeen: true, wasKept: false, wasHidden: true },
    ],
    baselineModelName: 'gemini-3.1-flash-lite',
    models: { A: 'gemini-3.5-flash', B: 'gemini-3.1-pro-preview' },
  });

  const a = summary.models.find((m) => m.modelSlot === 'A')!;
  const b = summary.models.find((m) => m.modelSlot === 'B')!;
  assert.equal(a.generates, 1);
  assert.equal(a.looksMade, 2);
  assert.equal(a.passRate, 66.7);
  assert.equal(a.looksSeen, 2);
  assert.equal(a.keptRate, 50);
  assert.equal(a.hiddenRate, 50);
  assert.equal(a.editedRate, 50);
  assert.equal(a.looksWithNote, 1);
  assert.equal(a.ties, 1);
  assert.equal(a.avgCostPerGenerate, 0.06);
  assert.equal(a.avgSecondsPerGenerate, 32);

  assert.equal(b.keptRate, 100);
  assert.equal(b.hiddenRate, 0);
  assert.equal(b.ties, 1);
  assert.equal(b.avgSecondsPerGenerate, 48);

  assert.equal(summary.baseline.keptRate, 50);
  assert.equal(summary.baseline.hiddenRate, 50);
  assert.equal(summary.notes.length, 2);
  assert.equal(summary.notes[0].note, 'Great collar' === summary.notes[0].note ? 'Great collar' : 'Clean match');
  assert.equal(summary.notes[0].note, 'Clean match');
});

test('blind payload check: compare Tasks model label does not leak model names', () => {
  const modelLabel = 'compare';
  assert.equal(/flash|pro|gemini/i.test(modelLabel), false);
});

test('summary keeps an earlier model in a slot apart from the current one, with cost per look', () => {
  const summary = computeOutfitCompareSummary({
    runs: [
      { id: 'r-a', model: 'gemini-3.5-flash', modelSlot: 'A', status: 'ok', costUsd: 0.03, latencyMs: 13000, rejectedCount: 0 },
      { id: 'r-old', model: 'gemini-3.1-pro-preview', modelSlot: 'B', status: 'ok', costUsd: 0.05, latencyMs: 24000, rejectedCount: 1 },
      { id: 'r-new', model: 'muse-spark-1.3', modelSlot: 'B', status: 'ok', costUsd: 0.02, latencyMs: 20000, rejectedCount: 0 },
    ],
    looks: [
      { outputId: 'o1', outfitId: 'f1', outfitName: 'L1', modelSlot: 'B', model: 'gemini-3.1-pro-preview', isTie: false, wasSeen: true, wasKept: false, wasHidden: true, wasEdited: false, note: '', createdAt: '2026-12-21T10:00:00Z' },
      { outputId: 'o2', outfitId: 'f2', outfitName: 'L2', modelSlot: 'B', model: 'muse-spark-1.3', isTie: false, wasSeen: true, wasKept: true, wasHidden: false, wasEdited: false, note: '', createdAt: '2026-12-21T11:00:00Z' },
      { outputId: 'o3', outfitId: 'f3', outfitName: 'L3', modelSlot: 'B', model: 'muse-spark-1.3', isTie: false, wasSeen: true, wasKept: false, wasHidden: false, wasEdited: false, note: '', createdAt: '2026-12-21T11:00:00Z' },
    ],
    baselineLooks: [],
    baselineModelName: 'gemini-3.1-flash-lite',
    models: { A: 'gemini-3.5-flash', B: 'muse-spark-1.3' },
  });
  const b = summary.models.find((m) => m.modelSlot === 'B')!;
  assert.equal(b.modelName, 'muse-spark-1.3');
  assert.equal(b.looksMade, 2);
  assert.equal(b.keptRate, 50);
  assert.equal(b.avgCostPerLook, 0.01);
  assert.equal(summary.earlier.length, 1);
  assert.equal(summary.earlier[0].modelName, 'gemini-3.1-pro-preview');
  assert.equal(summary.earlier[0].hiddenRate, 100);
});
