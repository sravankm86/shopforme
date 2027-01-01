import assert from 'node:assert/strict';
import test from 'node:test';
import { itemTransition, restoreState, RETIRE_STATUSES } from './item-lifecycle.ts';

test('retiring an owned item for any reason hides its outfits', () => {
  for (const reason of RETIRE_STATUSES) {
    const t = itemTransition({ state: 'owned' }, { state: 'removed', stateReason: reason });
    assert.equal(t.left, true, reason);
    assert.equal(t.hiddenInShop, false);
    assert.equal(t.set.stateReason, reason);
  }
});

test('hiding a Shop item records Hidden and stops its price watch', () => {
  const t = itemTransition({ state: 'kept', priceCents: 2000 }, { state: 'removed' });
  assert.deepEqual(t.set, { state: 'removed', stateReason: 'Hidden', keptPriceCents: null });
  assert.equal(t.hiddenInShop, true);
  assert.equal(t.left, true);
});

test('keeping starts the price watch from today\'s price; buying dates the purchase', () => {
  assert.equal(itemTransition({ state: 'new', priceCents: 3500 }, { state: 'kept' }).set.keptPriceCents, 3500);
  const b = itemTransition({ state: 'kept', priceCents: 3500 }, { state: 'owned' }, '2027-01-01');
  assert.equal(b.bought, true);
  assert.equal(b.set.purchasedOn, '2027-01-01');
  assert.equal(itemTransition({ state: 'kept', purchasedOn: '2026-12-01' }, { state: 'owned' }).set.purchasedOn, undefined);
});

test('changes that do not newly remove an item leave its outfits alone', () => {
  assert.equal(itemTransition({ state: 'owned' }, {}).left, false);
  assert.equal(itemTransition({ state: 'removed', stateReason: 'Outgrown' }, { state: 'removed', stateReason: 'Returned' }).left, false);
  assert.equal(itemTransition({ state: 'removed', stateReason: 'Outgrown' }, { state: 'owned' }).left, false);
});

test('undo puts a hidden Shop item back in New and a retired item back in the wardrobe', () => {
  assert.equal(restoreState('Hidden'), 'new');
  assert.equal(restoreState('Outgrown'), 'owned');
  const t = itemTransition({ state: 'removed', stateReason: 'Hidden' }, { state: 'new' });
  assert.deepEqual(t.set, { state: 'new', stateReason: '', rejectionReasons: [] });
});
