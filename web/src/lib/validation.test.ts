import assert from 'node:assert/strict';
import test from 'node:test';
import { dedupeItem, normalizeUrl, preflightCandidates, type GuardItem, type GuardOutfit } from './validation.ts';

test('normalizeUrl strips tracking params and trailing slash', () => {
  assert.equal(
    normalizeUrl('https://Zara.com/us/shirt/?utm_source=ig&color=navy&fbclid=abc#top'),
    'https://zara.com/us/shirt?color=navy',
  );
});

test('dedupeItem detects exact, returned-block, ambiguous URL, and new items', () => {
  const existing: GuardItem[] = [
    {
      id: 'i1', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base',
      weatherMode: 'All', isRejected: false, scenarioIds: ['sc1'],
      brandName: 'Cos', name: 'Merino Polo', color: 'Navy', sizeLabel: 'M',
      productUrl: 'https://cos.com/polo?utm_medium=mail',
    },
    {
      id: 'i2', stage: 'archived', status: 'Returned', category: 'Pants', layer: 'Base',
      weatherMode: 'All', isRejected: false, scenarioIds: ['sc1'],
      brandName: 'Zara', name: 'Linen Trousers', color: 'Sand', sizeLabel: '32',
      orderRef: 'ORD-42-L1',
    },
  ];
  assert.equal(dedupeItem(existing, { brandName: 'Cos', name: 'Merino Polo', color: 'Navy', sizeLabel: 'M' }).action, 'reuse_canonical');
  assert.equal(dedupeItem(existing, { orderRef: 'ORD-42-L1', brandName: 'Zara', name: 'Linen Trousers' }).action, 'block_returned_or_removed');
  assert.equal(dedupeItem(existing, { brandName: 'Cos', name: 'Other Cut', productUrl: 'https://cos.com/polo/' }).action, 'ask_user');
  assert.equal(dedupeItem(existing, { brandName: 'Uniqlo', name: 'Oxford Shirt', color: 'White', sizeLabel: 'M' }).action, 'create_new');
});

test('preflightCandidates enforces caps, weather conflicts, rejections, and Home shoe exemption', () => {
  const items: GuardItem[] = [
    { id: 's_hot', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'Hot', isRejected: false, scenarioIds: ['office'] },
    { id: 'p_cold', stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'Cold', isRejected: false, scenarioIds: ['office'] },
    { id: 'shoe', stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: ['office'] },
    { id: 'home_p', stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: ['home'] },
  ];
  const existing: GuardOutfit[] = [
    { id: 'o_rej', scenarioId: 'office', items: [{ itemId: 's_hot', role: 'base' }, { itemId: 'shoe', role: 'base' }], isRejected: true },
  ];
  const res = preflightCandidates(
    items,
    existing,
    [
      { scenarioId: 'home', scenarioSlug: 'home', items: [{ itemId: 'home_p', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 'p_cold', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 'p_cold', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 's_hot', role: 'base' }, { itemId: 'p_cold', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 's_hot', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
    ],
    { overall: 5, perScenario: { office: 1 }, exemptCategories: ['Shoes'] },
  );
  assert.equal(res.ok, false);
  assert.deepEqual(res.accepted.map((a) => a.index), [0, 1]);
  assert.deepEqual(res.rejected.map((r) => r.index), [2, 3, 4]);
  assert.ok(res.rejected[0].reasons.includes('duplicate_composition'));
  assert.ok(res.rejected[1].reasons.includes('weather_conflict:Hot+Cold'));
  assert.ok(res.rejected[2].reasons.includes('rejected_exact'));
});
