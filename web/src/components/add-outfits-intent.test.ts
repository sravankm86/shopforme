import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSlots, fellShort, findNote, hasBar, intentLine, nextOpenSlot, retryRuns, saveAsIsSlots, setSlot, shortRuns, shortSummary, sitOutLine, sitsOut, tasteBar } from './add-outfits.ts';

const none = { inspirations: 0, kept: 0 };
const base = { look: false, kept: [] as string[], open: 5, canSave: false, bar: none, occasion: '' };

test('the line names the taste bar; Dec 30: no promise of items to buy (they join only on the board)', () => {
  assert.equal(intentLine({ ...base, bar: { inspirations: 2, kept: 9 } }).text, 'Matching your 2 inspirations and 9 kept outfits.');
  assert.equal(intentLine({ ...base, bar: { inspirations: 1, kept: 0 }, occasion: 'Outings' }).text, 'Matching your 1 inspiration for Outings.');
  assert.equal(intentLine({ ...base, bar: { inspirations: 0, kept: 1 }, kept: ['White Oxford'], open: 4 }).text, 'Building around your White Oxford. Matching your 1 kept outfit.');
  assert.equal(intentLine({ ...base, occasion: 'Events' }).text, 'No inspirations or kept outfits for Events yet, so only what you own.');
  assert.equal(intentLine({ ...base, look: true }).text, 'Recreating this look.');
  assert.equal(intentLine({ ...base, saveLook: true, look: true, occasion: 'Outings' }).text, 'Recreating this look. It saves to Inspirations for Outings.');
  assert.equal(intentLine({ ...base, look: true, kept: ['White Oxford'], open: 4 }).text, 'Recreating this look around your White Oxford.');
  assert.equal(intentLine({ ...base, kept: ['A', 'B', 'C'], open: 2 }).text, 'Building around your A, B and 1 more. No inspirations or kept outfits yet, so only what you own.');
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 0, canSave: true }).text, 'Every tile is set. Save keeps this outfit as it is.');
});

test('the taste bar counts inspirations for the occasion (or untagged) and kept outfits of owned items only', () => {
  const owned = new Set(['t', 'b']);
  const outfits = [
    { scenarioId: 'o1', isLocked: true, items: [{ itemId: 't' }, { itemId: 'b' }] },
    { scenarioId: 'o1', isLocked: false, items: [{ itemId: 't' }] },
    { scenarioId: 'o1', isLocked: true, items: [{ itemId: 't' }, { itemId: 'buy' }] },
    { scenarioId: 'e1', isLocked: true, items: [{ itemId: 'b' }] },
  ] as never[];
  const inspirations = [{ scenarioIds: ['o1'] }, { scenarioIds: [] }, { scenarioIds: ['e1'] }];
  const bar = (ids: string[] | null) => tasteBar({ scenarioIds: ids, inspirations, outfits, owned: (id) => owned.has(id) });
  assert.deepEqual(bar(['o1', 'o2']), { inspirations: 2, kept: 1 });
  assert.deepEqual(bar(null), { inspirations: 3, kept: 2 });
  assert.equal(hasBar({ inspirations: 0, kept: 0 }, false), false);
  assert.equal(hasBar({ inspirations: 0, kept: 0 }, true), true);
});

test('a run falls short when it finished with fewer outfits than it asked for', () => {
  assert.equal(fellShort({ status: 'succeeded', payload: { createdCount: 2, requestedCount: 3 } }), true);
  assert.equal(fellShort({ status: 'succeeded', payload: { createdCount: 3, requestedCount: 3 } }), false);
  assert.equal(fellShort({ status: 'partial', payload: { createdOutfitIds: [], count: 3 } }), true);
  assert.equal(fellShort({ status: 'running', payload: { createdCount: 0, requestedCount: 3 } }), false);
});

test('Save as is shows once a top and a bottom are set and something is still left to the stylist', () => {
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 3, canSave: true }).saveAsIs, true);
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 0, canSave: true }).saveAsIs, false);
  assert.equal(intentLine({ ...base, kept: ['A'], open: 4, canSave: false }).saveAsIs, false);
  let s = setSlot(defaultSlots(), 'Top', { m: 'keep', id: 't' });
  s = setSlot(s, 'Bottom', { m: 'keep', id: 'b' });
  const saved = saveAsIsSlots(s);
  assert.deepEqual(saved.Layer, { m: 'out' });
  assert.deepEqual(saved.Shoes, { m: 'out' });
  assert.deepEqual(saved.Top, { m: 'keep', id: 't' });
});

test('Items moves to the next kind still left to the stylist', () => {
  let s = setSlot(defaultSlots(), 'Top', { m: 'keep', id: 't' });
  assert.equal(nextOpenSlot(s, 'Top'), 'Bottom');
  s = setSlot(s, 'Bottom', { m: 'keep', id: 'b' });
  s = setSlot(s, 'Layer', { m: 'out' });
  assert.equal(nextOpenSlot(s, 'Bottom'), 'Shoes');
  assert.equal(nextOpenSlot(s, 'Extras'), undefined);
});

test('the find follows the occasion inspirations and says what was missing', () => {
  assert.equal(findNote({ looks: [] }), 'Pieces that make new outfits with what they already own.');
  assert.equal(findNote({ why: 'None of your shoes fit Dressy in cold weather.', looks: ['Olive crew-neck, beige chinos, suede loafers.'] }),
    'Pieces that make new outfits with what they already own. Match the looks they love: Olive crew-neck, beige chinos, suede loafers. What was missing: None of your shoes fit Dressy in cold weather.');
  assert.ok(findNote({ looks: ['x'.repeat(2000)] }).length <= 1000);
});

test('one find per occasion that fell short, at most three', () => {
  const r = (sc: string, made: number, asked: number) => ({ status: 'succeeded', payload: { scenarioId: sc, createdCount: made, requestedCount: asked } });
  assert.deepEqual(shortRuns([r('a', 1, 1), r('b', 0, 3), r('b', 1, 3), r('c', 2, 3), r('d', 0, 1), r('e', 0, 1)]).map((x) => x.payload.scenarioId), ['b', 'c', 'd']);
});

test('Dec 30: a board item tagged only for other occasions sits out, and the board says so', () => {
  const kept = [{ id: 'a', scenarioIds: ['gym'] }, { id: 'b', scenarioIds: [] }, { id: 'c', scenarioIds: ['out-hot', 'office'] }];
  assert.deepEqual(sitsOut(kept, ['out-hot', 'out-cold']).map((i) => i.id), ['a']);
  assert.deepEqual(sitsOut(kept, null), []);
  assert.equal(sitOutLine(['Navy Sneakers'], 'Outings'), "The Navy Sneakers aren't tagged Outings, so they sit out.");
  assert.equal(sitOutLine(['Green Crewneck'], 'Gym'), "The Green Crewneck isn't tagged Gym, so it sits out.");
  assert.equal(sitOutLine(['Sweater', 'Derby'], 'Gym'), "The Sweater and Derby aren't tagged Gym, so they sit out.");
});

test('Dec 30: the short sheet counts what he asked for and remakes only the missing outfits', () => {
  const runs = [
    { status: 'succeeded', payload: { scenarioId: 's1', weather: 'Cold' as const, count: 2, requestedCount: 2, createdCount: 1, anchorItemId: 'x', keepItemIds: ['y'], note: 'dressy', shortWhy: { text: 'One more would have used the Polo a fourth time in Outings, and your limit is 3 an occasion.', itemId: 'y', cause: 'cap' } } },
    { status: 'succeeded', payload: { scenarioId: 's2', weather: 'Hot' as const, count: 1, requestedCount: 1, createdCount: 1, anchorItemId: 'x', keepItemIds: ['y'] } },
  ];
  const sum = shortSummary(runs);
  assert.equal(sum.made, 2); assert.equal(sum.asked, 3); assert.equal(sum.itemId, 'y'); assert.equal(sum.cause, 'cap');
  assert.equal(sum.short.length, 1);
  const without = retryRuns(sum.short, 'y', 'without');
  assert.deepEqual(without, [{ scenarioId: 's1', weather: 'Cold', count: 1, anchorItemId: 'x', keepItemIds: [], skipKinds: [], wearKinds: undefined, note: 'dressy', autoTryon: true, withoutIds: ['y'] }]);
  const once = retryRuns(sum.short, 'y', 'once');
  assert.equal('allowOnceId' in once[0] && once[0].allowOnceId, 'y'); assert.deepEqual(once[0].keepItemIds, ['y']);
  // Leaving out the item he built around drops the anchor too.
  assert.equal(retryRuns(sum.short, 'x', 'without')[0].anchorItemId, undefined);
});
