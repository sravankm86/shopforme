import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FINICKY_WEIGHT,
  classifyHideLearnable,
  computeTasteAuc,
  diffOutfitEdges,
  extractLookFeatures,
  extractNoteFeaturesFallback,
  hashNoteText,
  isTasteProfileEnabled,
  rebuildLearnedTaste,
  rerankAndSelectOutfits,
  type TasteGradeEvent,
  type TasteItemInput,
} from './taste.ts';

const MS_DAY = 86_400_000;

function makeItems(): Map<string, TasteItemInput> {
  const list: TasteItemInput[] = [
    { id: 'print-top', name: 'Printed Shirt', category: 'Shirts', layer: 'Base', color: 'Blue' },
    { id: 'plain-top', name: 'White Tee', category: 'Shirts', layer: 'Base', color: 'White' },
    { id: 'tartan', name: 'Tartan Pants', category: 'Pants', layer: 'Base', color: 'Red' },
    { id: 'light-jeans', name: 'Light Blue Jeans', category: 'Pants', layer: 'Base', color: 'Light Blue' },
    { id: 'dark-jeans', name: 'Dark Jeans', category: 'Pants', layer: 'Base', color: 'Indigo' },
    { id: 'shorts', name: 'Khaki Shorts', category: 'Shorts', layer: 'Base', color: 'Khaki' },
    { id: 'wingtip', name: 'Navy Wingtip Shoe', category: 'Shoes', layer: 'Shoes', color: 'Navy' },
    { id: 'chunky', name: 'NB 9060 Sneaker', category: 'Shoes', layer: 'Shoes', color: 'Grey' },
    { id: 'sandal', name: 'Navy Sandal', category: 'Shoes', layer: 'Shoes', color: 'Navy' },
  ];
  return new Map(list.map((i) => [i.id, i]));
}

test('classifyHideLearnable marks bare Other and empty reasons as finicky', () => {
  assert.equal(classifyHideLearnable({ reasons: [] }), 'finicky');
  assert.equal(classifyHideLearnable({ reasons: ['Other'] }), 'finicky');
  assert.equal(classifyHideLearnable({ reasons: ['Other'], rejectReason: '  ' }), 'finicky');
  assert.equal(classifyHideLearnable({ reasons: ['Matching'] }), 'full');
  assert.equal(classifyHideLearnable({ reasons: ['Other'], rejectReason: 'Too loud' }), 'full');
  assert.equal(classifyHideLearnable({ note: 'Sleeves clash' }), 'full');
});

test('extractLookFeatures surfaces all four canonical attribute patterns', () => {
  const itemMap = makeItems();
  const pat = extractLookFeatures(
    [{ itemId: 'print-top', role: 'base' }, { itemId: 'tartan', role: 'base' }],
    itemMap,
  );
  assert.ok(pat.attributeFeatures.includes('pattern:top=print&bottom=print'));
  assert.ok(pat.attributeFeatures.includes('pattern:top=print&bottom=tartan'));

  const wing = extractLookFeatures(
    [{ itemId: 'plain-top', role: 'base' }, { itemId: 'light-jeans', role: 'base' }, { itemId: 'wingtip', role: 'base' }],
    itemMap,
  );
  assert.ok(wing.attributeFeatures.includes('formality_gap:shoes-base>=2'));
  assert.ok(wing.attributeFeatures.includes('bottomType:jeans_light'));

  const chunkyShorts = extractLookFeatures(
    [{ itemId: 'plain-top', role: 'base' }, { itemId: 'shorts', role: 'base' }, { itemId: 'chunky', role: 'base' }],
    itemMap,
  );
  assert.ok(chunkyShorts.attributeFeatures.includes('shoes:sneaker_chunky&bottom=shorts'));
});

test('adaptation test: pattern-on-pattern flips active(+) -> no active line -> active(-) within <= 8 new grades', () => {
  const itemMap = makeItems();
  const baseTime = new Date('2026-12-01T12:00:00Z').getTime();
  const items = [{ itemId: 'print-top', role: 'base' }, { itemId: 'tartan', role: 'base' }];

  const events: TasteGradeEvent[] = [];
  // Keep pattern-on-pattern for 3 weeks
  for (let i = 0; i < 6; i++) {
    events.push({
      outputId: `keep-${i}`,
      outfitId: `o-keep-${i}`,
      event: 'saved',
      createdAt: new Date(baseTime + (i * 3 - 21) * MS_DAY).toISOString(),
      items,
    });
  }
  const beforeFlip = rebuildLearnedTaste(events, { now: new Date(baseTime), itemMap, baselineKeepRate: 0.5 });
  const posLine = beforeFlip.find((l) => l.featureKey === 'pattern:top=print&bottom=print');
  assert.ok(posLine && posLine.status === 'active' && posLine.direction === '+');

  // Flip: hide with reason over next 8 grades
  let sawFlipped = false;
  for (let i = 1; i <= 8; i++) {
    events.push({
      outputId: `hide-${i}`,
      outfitId: `o-hide-${i}`,
      event: 'rejected',
      learnable: 'full',
      reasons: ['Matching'],
      createdAt: new Date(baseTime + i * MS_DAY).toISOString(),
      items,
    });
    const rebuilt = rebuildLearnedTaste(events, {
      now: new Date(baseTime + i * MS_DAY),
      itemMap,
      baselineKeepRate: 0.5,
    });
    const line = rebuilt.find((l) => l.featureKey === 'pattern:top=print&bottom=print');
    if (line && line.status === 'active' && line.direction === '-') {
      sawFlipped = true;
      break;
    }
  }
  assert.equal(sawFlipped, true, 'must flip to active(-) within <= 8 new grades');
});

test('finicky hides (a)-(e): high standalone bar, cleared by keep, 0.15 weight backing reasoned line', () => {
  const itemMap = makeItems();
  const now = new Date('2026-12-21T12:00:00Z');
  const nowMs = now.getTime();
  const items = [{ itemId: 'plain-top', role: 'base' }, { itemId: 'dark-jeans', role: 'base' }];

  const mkFinicky = (idx: number, daysAgo: number): TasteGradeEvent => ({
    outputId: `fin-${idx}`,
    outfitId: `of-${idx}`,
    event: 'rejected',
    learnable: 'finicky',
    reasons: [],
    createdAt: new Date(nowMs - daysAgo * MS_DAY).toISOString(),
    items,
  });

  // (a) 7 finicky hides on a new feature -> no line
  const seven = Array.from({ length: 7 }, (_, i) => mkFinicky(i, i % 4));
  const res7 = rebuildLearnedTaste(seven, { now, itemMap });
  assert.equal(res7.find((l) => l.featureKey === 'bottomType:jeans_dark'), undefined);

  // (b) 8 finicky hides on 1 day -> no line
  const eightSameDay = Array.from({ length: 8 }, (_, i) => mkFinicky(i, 1));
  const resSameDay = rebuildLearnedTaste(eightSameDay, { now, itemMap });
  assert.equal(resSameDay.find((l) => l.featureKey === 'bottomType:jeans_dark'), undefined);

  // (c) 8 finicky hides over 3 days with no keep -> low-confidence negative line
  const eightThreeDays = Array.from({ length: 8 }, (_, i) => mkFinicky(i, i % 3));
  const resLow = rebuildLearnedTaste(eightThreeDays, { now, itemMap });
  const lowLine = resLow.find((l) => l.featureKey === 'bottomType:jeans_dark');
  assert.ok(lowLine);
  assert.equal(lowLine.direction, '-');
  assert.equal(lowLine.lowConfidence, true);
  assert.equal(lowLine.status, 'active');

  // (d) 1 keep removes the finicky-only line
  const withKeep: TasteGradeEvent[] = [
    ...eightThreeDays,
    { outputId: 'k1', outfitId: 'ok1', event: 'saved', createdAt: new Date(nowMs).toISOString(), items },
  ];
  const resAfterKeep = rebuildLearnedTaste(withKeep, { now, itemMap });
  assert.equal(resAfterKeep.find((l) => l.featureKey === 'bottomType:jeans_dark'), undefined);

  // (e) 3 finicky hides on a feature that already has a reasoned negative line add exactly 0.45
  const reasoned: TasteGradeEvent[] = Array.from({ length: 5 }, (_, i) => ({
    outputId: `r-${i}`,
    outfitId: `or-${i}`,
    event: 'rejected',
    learnable: 'full',
    reasons: ['Matching'],
    createdAt: new Date(nowMs).toISOString(),
    items,
  }));
  const baseLine = rebuildLearnedTaste(reasoned, { now, itemMap, baselineKeepRate: 0.5 }).find((l) => l.featureKey === 'bottomType:jeans_dark')!;
  const backedLine = rebuildLearnedTaste(
    [...reasoned, mkFinicky(10, 0), mkFinicky(11, 0), mkFinicky(12, 0)],
    { now, itemMap, baselineKeepRate: 0.5 },
  ).find((l) => l.featureKey === 'bottomType:jeans_dark')!;
  const delta = Math.round((backedLine.beta - baseLine.beta) * 1000) / 1000;
  assert.equal(delta, Math.round(3 * FINICKY_WEIGHT * 1000) / 1000);
  assert.equal(delta, 0.45);
});

test('rerankAndSelectOutfits preserves an explore look when count >= 3', () => {
  const itemMap = makeItems();
  const lines = rebuildLearnedTaste(
    Array.from({ length: 5 }, (_, i) => ({
      outputId: `h-${i}`,
      outfitId: `oh-${i}`,
      event: 'rejected' as const,
      learnable: 'full' as const,
      reasons: ['Style'],
      createdAt: new Date().toISOString(),
      items: [{ itemId: 'plain-top', role: 'base' }, { itemId: 'light-jeans', role: 'base' }],
    })),
    { itemMap },
  );
  const candidates = [
    { items: [{ itemId: 'plain-top', role: 'base' }, { itemId: 'dark-jeans', role: 'base' }, { itemId: 'sandal', role: 'base' }] },
    { items: [{ itemId: 'plain-top', role: 'base' }, { itemId: 'dark-jeans', role: 'base' }, { itemId: 'chunky', role: 'base' }] },
    { items: [{ itemId: 'plain-top', role: 'base' }, { itemId: 'light-jeans', role: 'base' }, { itemId: 'wingtip', role: 'base' }] },
    { items: [{ itemId: 'plain-top', role: 'base' }, { itemId: 'shorts', role: 'base' }, { itemId: 'sandal', role: 'base' }] },
  ];
  const { selected, droppedCount } = rerankAndSelectOutfits(candidates, 3, itemMap, lines);
  assert.equal(selected.length, 3);
  assert.equal(droppedCount, 1);
  assert.equal(selected.filter((s) => s.explore).length, 1);
});

test('computeTasteAuc and kill switch TASTE_PROFILE=0', () => {
  assert.equal(computeTasteAuc([0.9, 0.8, 0.2, 0.1], [1, 1, 0, 0]), 1);
  assert.equal(computeTasteAuc([0.1, 0.2, 0.8, 0.9], [1, 1, 0, 0]), 0);
  assert.equal(isTasteProfileEnabled({ TASTE_PROFILE: '0' } as unknown as NodeJS.ProcessEnv), false);
  assert.equal(isTasteProfileEnabled({} as unknown as NodeJS.ProcessEnv), true);
});

test('extractNoteFeaturesFallback maps drawstring + formal shirts note to formality_gap:top-bottom>=2', () => {
  const note = 'Typically drawstring pants are not good with formal shirts';
  const feats = extractNoteFeaturesFallback(note);
  assert.ok(feats.some((f) => f.featureKey === 'formality_gap:top-bottom>=2' && f.direction === '-'));
  assert.equal(hashNoteText(note), hashNoteText('  typically drawstring pants are not good with formal shirts  '));
});

test('diffOutfitEdges records one removed and one added id when swapping shoes', () => {
  const before = [{ itemId: 'shirt-1' }, { itemId: 'pants-1' }, { itemId: 'shoe-old' }];
  const after = [{ itemId: 'shirt-1' }, { itemId: 'pants-1' }, { itemId: 'shoe-new' }];
  assert.deepEqual(diffOutfitEdges(before, after), {
    removedItemIds: ['shoe-old'],
    addedItemIds: ['shoe-new'],
  });
});

test('rerankAndSelectOutfits uses max(1, round(count / 5)) explore slots when count >= 3', () => {
  const itemMap = makeItems();
  const candidates = Array.from({ length: 12 }, (_, idx) => ({
    items: [
      { itemId: idx % 2 === 0 ? 'plain-top' : 'print-top', role: 'base' },
      { itemId: idx % 3 === 0 ? 'light-jeans' : 'dark-jeans', role: 'base' },
      { itemId: idx % 2 === 0 ? 'sandal' : 'wingtip', role: 'base' },
    ],
  }));
  const res10 = rerankAndSelectOutfits(candidates, 10, itemMap, []);
  assert.equal(res10.selected.length, 10);
  assert.equal(res10.selected.filter((s) => s.explore).length, 2);

  const res2 = rerankAndSelectOutfits(candidates, 2, itemMap, []);
  assert.equal(res2.selected.filter((s) => s.explore).length, 0);
});
