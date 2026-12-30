import assert from 'node:assert/strict';
import test from 'node:test';
import { boardFit, dedupeItem, normalizeUrl, preflightCandidates, structureIssues, type GuardItem, type GuardOutfit } from './validation.ts';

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
    { id: 'home_t', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: ['home'] },
    { id: 't_all', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: ['office'] },
  ];
  const existing: GuardOutfit[] = [
    { id: 'o_rej', scenarioId: 'office', items: [{ itemId: 's_hot', role: 'base' }, { itemId: 'shoe', role: 'base' }], isRejected: true },
  ];
  const res = preflightCandidates(
    items,
    existing,
    [
      { scenarioId: 'home', scenarioSlug: 'home', items: [{ itemId: 'home_t', role: 'base' }, { itemId: 'home_p', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 't_all', role: 'base' }, { itemId: 'p_cold', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
      { scenarioId: 'office', items: [{ itemId: 't_all', role: 'base' }, { itemId: 'p_cold', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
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

test('preflightCandidates allows empty scenarioIds (any occasion) and enforces outfit weatherMode', () => {
  const items: GuardItem[] = [
    { id: 'any_tee', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [] },
    { id: 'cold_pants', stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'Cold', isRejected: false, scenarioIds: [] },
    { id: 'shoe', stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [] },
  ];
  const res = preflightCandidates(
    items,
    [],
    [
      { scenarioId: 'office', weatherMode: 'Cold', items: [{ itemId: 'any_tee', role: 'base' }, { itemId: 'cold_pants', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
      { scenarioId: 'office', weatherMode: 'Hot', items: [{ itemId: 'any_tee', role: 'base' }, { itemId: 'cold_pants', role: 'base' }, { itemId: 'shoe', role: 'base' }] },
    ],
    { overall: 5, perScenario: { office: 5 }, exemptCategories: ['Shoes'] },
  );
  assert.deepEqual(res.accepted.map((a) => a.index), [0]);
  assert.deepEqual(res.rejected.map((r) => r.index), [1]);
  assert.ok(res.rejected[0].reasons.some((r) => r.startsWith('weather_conflict:cold_pants:Cold!=Hot')));
});

test('structureIssues flags doubled or incomplete outfits', () => {
  const it = (id: string, category: string, layer = 'Base'): GuardItem => ({ id, stage: 'owned', status: 'Kept', category, layer, weatherMode: 'All', isRejected: false, scenarioIds: [] });
  assert.deepEqual(structureIssues([it('a', 'Shirts'), it('b', 'Pants'), it('c', 'Shoes', 'Shoes')], false), []);
  assert.deepEqual(structureIssues([it('s', 'Sets')], true), []);
  assert.deepEqual(structureIssues([it('o', 'One-pieces'), it('t', 'Shirts')], false), []);
  assert.ok(structureIssues([it('a', 'Shirts'), it('b', 'Shirts'), it('c', 'Pants')], false).includes('shape:two_tops'));
  assert.ok(structureIssues([it('a', 'Shirts')], true).includes('shape:incomplete_base'));
  assert.ok(structureIssues([it('s', 'Sets'), it('b', 'Shorts')], true).includes('shape:set_padded'));
  assert.ok(structureIssues([it('a', 'Shirts'), it('b', 'Pants'), it('w', 'Sweaters', 'Warm')], true).includes('shape:warm_at_home'));
});

test('productFactsFromHtml reads og tags and Product JSON-LD', async () => {
  const { productFactsFromHtml } = await import('./ai/page.ts');
  const html = `<html><head><title>Slim Jeans | Gap</title><meta property="og:title" content="Slim Jeans">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Slim Jeans","brand":{"@type":"Brand","name":"Gap"},"color":"Dark Wash","offers":{"@type":"Offer","price":"34.95","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script></head></html>`;
  const out = productFactsFromHtml(html);
  assert.ok(out.includes('brand: Gap'));
  assert.ok(out.includes('price: 34.95 USD'));
  assert.ok(out.includes('color: Dark Wash'));
});

const gi = (id: string, category: string, layer: string, extra: Partial<GuardItem> = {}): GuardItem => ({ id, stage: 'owned', status: 'Kept', category, layer, weatherMode: 'All', isRejected: false, scenarioIds: [], ...extra });

test('Dec 30: generated outfits that differ only in shoes or accessories count as the same outfit', () => {
  const items = [gi('t', 'Shirts', 'Base'), gi('p', 'Pants', 'Base'), gi('s1', 'Shoes', 'Shoes'), gi('s2', 'Shoes', 'Shoes'), gi('belt', 'Accessories', 'Base'), gi('t2', 'Shirts', 'Base')];
  const existing: GuardOutfit[] = [{ id: 'o1', scenarioId: 'out', items: [{ itemId: 't', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's1', role: 'base' }] }];
  const caps = { overall: 9, perScenario: {}, exemptCategories: ['Shoes'] };
  const res = preflightCandidates(items, existing, [
    { scenarioId: 'out', items: [{ itemId: 't', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's2', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 't', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's2', role: 'base' }, { itemId: 'belt', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 't2', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's1', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 't2', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's2', role: 'base' }] },
  ], caps);
  assert.deepEqual(res.accepted.map((a) => a.index), [2]);
  assert.ok(res.rejected.every((r) => r.reasons.includes('duplicate_composition')));
});

test('Dec 30: outfits with an item to buy get the same checks: shoes, duplicates and repeat limits', () => {
  const items = [gi('t', 'Shirts', 'Base'), gi('p', 'Pants', 'Base'), gi('s', 'Shoes', 'Shoes'), gi('buy', 'Shirts', 'Base', { stage: 'watchlist', status: '' })];
  const existing: GuardOutfit[] = [{ id: 'o1', scenarioId: 'out', items: [{ itemId: 'buy', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] }];
  const res = preflightCandidates(items, existing, [
    { scenarioId: 'out', items: [{ itemId: 'buy', role: 'base' }, { itemId: 'p', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 'buy', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] },
  ], { overall: 9, perScenario: {}, exemptCategories: ['Shoes'] });
  assert.ok(res.rejected[0].reasons.includes('missing_shoes'));
  assert.ok(res.rejected[1].reasons.includes('duplicate_composition'));
  const capped = preflightCandidates(items, [], [
    { scenarioId: 'out', items: [{ itemId: 'buy', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 't', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] },
  ], { overall: 9, perScenario: { out: 1 }, exemptCategories: ['Shoes'] });
  assert.ok(capped.rejected[0].reasons.includes('scenario_cap:p:2>1'));
  // "Allow it once more" lets that one item past its limits in this run only.
  const once = preflightCandidates(items, [], [
    { scenarioId: 'out', items: [{ itemId: 'buy', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] },
    { scenarioId: 'out', items: [{ itemId: 't', role: 'base' }, { itemId: 'p', role: 'base' }, { itemId: 's', role: 'base' }] },
  ], { overall: 9, perScenario: { out: 1 }, exemptCategories: ['Shoes'] }, undefined, { allowOnce: 'p' });
  assert.equal(once.accepted.length, 2);
});

test('Dec 30: a board item joins only the occasions it is tagged for; the same occasion in other weather still fits', () => {
  const items = [gi('sweater', 'Sweaters', 'Warm', { scenarioIds: ['office', 'casual'] }), gi('any', 'Shirts', 'Base'), gi('coldOut', 'Pants', 'Base', { scenarioIds: ['out-cold'] })];
  const same = (a: string, b: string) => a.startsWith('out') && b.startsWith('out');
  const r = boardFit(items, ['sweater', 'any', 'coldOut'], 'out-hot', same);
  assert.deepEqual(r.keep, ['any', 'coldOut']);
  assert.deepEqual(r.sitOut, ['sweater']);
  assert.deepEqual(r.items.find((i) => i.id === 'coldOut')!.scenarioIds, ['out-cold', 'out-hot']);
  assert.deepEqual(r.items.find((i) => i.id === 'sweater')!.scenarioIds, ['office', 'casual']);
});

test('Dec 30: one state per item and outfit', async () => {
  const { itemState, outfitState } = await import('./item-state.ts');
  assert.equal(itemState({ stage: 'watchlist', status: 'Kept', decision: null }), 'new');
  assert.equal(itemState({ stage: 'watchlist', status: 'Kept', decision: 'Liked' }), 'kept');
  assert.equal(itemState({ stage: 'watchlist', status: 'Kept', decision: 'Passed' }), 'removed');
  assert.equal(itemState({ stage: 'watchlist', status: 'Unconfirmed', decision: null }), 'found');
  assert.equal(itemState({ stage: 'owned', status: 'Kept' }), 'owned');
  assert.equal(itemState({ stage: 'ordered', status: 'Unconfirmed' }), 'owned');
  assert.equal(itemState({ stage: 'archived', status: 'Outgrown' }), 'removed');
  assert.equal(itemState({ stage: 'owned', status: 'Kept', isRejected: true }), 'removed');
  assert.equal(outfitState({ isLocked: true }), 'kept');
  assert.equal(outfitState({ isLocked: true, isRetired: true }), 'hidden');
  assert.equal(outfitState({}), 'new');
});
