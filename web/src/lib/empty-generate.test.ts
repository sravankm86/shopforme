import test from 'node:test';
import assert from 'node:assert/strict';
import { explainEmpty, explainAnchorBlock, explainShort, closestOutfit, emptyBatch, itemsKey, parseReason } from './empty-generate.ts';

const items = [
  { id: 'card', label: 'Moose Cardigan', weatherMode: 'Cold' },
  { id: 'tee', label: 'Pony Tee', weatherMode: 'Hot' },
  { id: 'shorts', label: 'Blue Shorts', weatherMode: 'Hot' },
  { id: 'shoes', label: 'Navy Sandals', weatherMode: 'All' },
];

test('a kept item in the wrong weather is named, with a one-tap weather fix', () => {
  const why = explainEmpty({
    rejectedReasons: [['weather_conflict:card:Cold!=Hot'], ['weather_conflict:card:Cold!=Hot', 'overall_cap:shoes:6>5']],
    items, occasion: 'Outings', weather: 'Hot', requiredIds: ['card'],
  });
  assert.equal(why.text, 'The Moose Cardigan is for cold weather, and you picked Hot.');
  assert.deepEqual(why.fix, { kind: 'weather', weather: 'Cold', label: 'Generate for Cold weather' });
});

test('a weather clash on an item the stylist chose gets no weather fix', () => {
  const why = explainEmpty({ rejectedReasons: [['weather_conflict:card:Cold!=Hot']], items, occasion: 'Outings', weather: 'Hot', requiredIds: [] });
  assert.equal(why.fix, undefined);
});

test('occasion, repeat limit, shoes and duplicates each read plainly', () => {
  const base = { items, occasion: 'Events', weather: null, requiredIds: [] };
  assert.equal(explainEmpty({ ...base, rejectedReasons: [['scenario_violation:tee']] }).text, "The Pony Tee isn't tagged for Events.");
  assert.deepEqual(explainEmpty({ ...base, rejectedReasons: [['scenario_violation:tee']] }).fix, { kind: 'item', itemId: 'tee', label: 'Edit the Pony Tee' });
  const cap = explainEmpty({ ...base, rejectedReasons: [['overall_cap:shoes:6>5']] });
  assert.equal(cap.text, 'The Navy Sandals are already in 5 outfits, your limit for one item.');
  assert.equal(cap.fix?.kind, 'limits');
  assert.equal(explainEmpty({ ...base, rejectedReasons: [['missing_shoes']] }).text, 'None of your shoes fit Events.');
  assert.equal(explainEmpty({ ...base, rejectedReasons: [['duplicate_composition']] }).text, 'Every outfit the stylist made is one you already have or hid.');
});

test('the most common cause wins, and a rule the person can act on beats a duplicate', () => {
  const why = explainEmpty({
    rejectedReasons: [['duplicate_composition'], ['duplicate_composition'], ['scenario_violation:tee']],
    items, occasion: 'Events', weather: null, requiredIds: [],
  });
  assert.match(why.text, /Pony Tee/);
});

test('nothing reached the gate: says the picks could not be kept', () => {
  assert.match(explainEmpty({ rejectedReasons: [], items, occasion: '', weather: null, requiredIds: ['card'] }).text, /keeps every item you picked/);
});

test('the closest outfit breaks exactly one soft rule; hard faults never qualify', () => {
  const candidates = [
    { scenarioId: 's', weatherMode: 'Hot', items: [{ itemId: 'tee', role: 'base' as const }] },
    { scenarioId: 's', weatherMode: 'Hot', items: [{ itemId: 'card', role: 'warm' as const }, { itemId: 'tee', role: 'base' as const }] },
    { scenarioId: 's', weatherMode: 'Hot', items: [{ itemId: 'card', role: 'warm' as const }, { itemId: 'shorts', role: 'base' as const }] },
  ];
  const c = closestOutfit({
    candidates,
    rejected: [
      { index: 0, reasons: ['shape:incomplete_base'] },
      { index: 1, reasons: ['weather_conflict:card:Cold!=Hot', 'scenario_violation:tee'] },
      { index: 2, reasons: ['weather_conflict:card:Cold!=Hot', 'weather_conflict:card:Cold!=Hot'] },
    ],
    items, occasion: 'Outings',
  });
  assert.equal(c?.rule, 'The Moose Cardigan is for cold weather');
  assert.equal(itemsKey(c!.items), 'card|shorts');
  assert.equal(closestOutfit({ candidates, rejected: [{ index: 0, reasons: ['shape:incomplete_base'] }], items, occasion: '' }), null);
});

test('parseReason reads the gate codes', () => {
  assert.deepEqual(parseReason('scenario_cap:shoes:4>3'), { kind: 'cap', itemId: 'shoes', detail: '3' });
  assert.equal(parseReason('weather_conflict:Hot+Cold').kind, 'shape');
});

test('a Generate is empty only when every run in it finished with nothing, within ten minutes', () => {
  const t = Date.parse('2026-12-26T02:00:00Z');
  const run = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, jobName: 'build_outfits', status, createdAt: '2026-12-26T01:58:00Z', finishedAt: '2026-12-26T01:59:00Z', payload: { batchId: 'b', count: 1, createdOutfitIds: [], ...extra } });
  const a = run('a', 'partial', { emptyWhy: { text: 'x' } }), b = run('b', 'partial', { emptyWhy: { text: 'y', fix: { kind: 'limits', label: 'Change repeat limits' } } });
  const e = emptyBatch([a, b], a, t);
  assert.equal(e?.run.id, 'b');
  assert.equal(e?.count, 2);
  assert.equal(emptyBatch([a, run('c', 'running')], a, t), null);
  assert.equal(emptyBatch([a, run('d', 'succeeded', { createdOutfitIds: ['o1'] })], a, t), null);
  assert.equal(emptyBatch([a], a, t + 11 * 60e3), null);
});

test('a kept item blocked before the stylist runs is named, with its fix (Dec 26 QA run)', () => {
  const w = explainAnchorBlock({ itemId: 'card', cause: 'warm', needs: 'Cold' }, 'Navy Cardigan', 'Outings', 'Hot');
  assert.equal(w.text, 'The Navy Cardigan is a warm layer, and you picked Hot.');
  assert.deepEqual(w.fix, { kind: 'weather', weather: 'Cold', label: 'Generate for Cold weather' });
  assert.equal(explainAnchorBlock({ itemId: 'b', cause: 'weather', needs: 'Cold' }, 'Wool Boots', 'Outings', 'Hot').text, 'The Wool Boots are for cold weather, and you picked Hot.');
  assert.equal(explainAnchorBlock({ itemId: 't', cause: 'occasion', scenarioId: 's' }, 'Pony Tee', 'Events', null).fix?.kind, 'item');
  assert.match(explainAnchorBlock({ itemId: 't', cause: 'cap', cap: 5 }, 'Pony Tee', 'Events', null).text, /already in 5 outfits/);
});

test('Dec 30: a short Generate names the rule that stopped the rest and the item it was about', () => {
  const items = [{ id: 'rugby', label: 'Blue Polo' }, { id: 'derby', label: 'Brown Boots' }];
  assert.deepEqual(explainShort({ made: 2, asked: 3, rejectedReasons: [['scenario_cap:rugby:4>3']], items, occasion: 'Outings' }),
    { text: 'One more would have used the Blue Polo a fourth time in Outings, and your limit is 3 an occasion.', itemId: 'rugby', cause: 'cap' });
  assert.equal(explainShort({ made: 1, asked: 3, rejectedReasons: [['overall_cap:rugby:6>5'], ['overall_cap:rugby:6>5']], items, occasion: 'Outings' })!.text,
    'The other 2 would have used the Blue Polo a sixth time, and your limit is 5 overall.');
  assert.equal(explainShort({ made: 0, asked: 2, rejectedReasons: [['scenario_violation:derby']], items, occasion: 'Gym' })!.text,
    "The outfits needed the Brown Boots, which aren't tagged Gym.");
  assert.equal(explainShort({ made: 1, asked: 2, rejectedReasons: [['duplicate_composition']], items, occasion: 'Outings' })!.cause, 'duplicate');
  assert.equal(explainShort({ made: 2, asked: 3, rejectedReasons: [], items, occasion: 'Outings' })!.text, 'The stylist found only 2 outfits that fit your rules.');
  assert.equal(explainShort({ made: 3, asked: 3, rejectedReasons: [], items, occasion: 'Outings' }), null);
});
