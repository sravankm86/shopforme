import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outfitTransition } from './outfit-decision.ts';
test('a note or edit leaves the state alone; Hide unkeeps in one step and undo restores', () => {
  assert.deepEqual(outfitTransition({ state: 'kept' }, {}).set, {});
  const hide = outfitTransition({ state: 'kept' }, { state: 'hidden' });
  assert.deepEqual(hide.set, { state: 'hidden', hiddenBy: 'you' });
  assert.equal(hide.hiddenByYou, true);
  assert.equal(hide.unkept, true);
  const undo = outfitTransition({ state: 'hidden', hiddenBy: 'you' }, { state: 'kept' });
  assert.deepEqual(undo.set, { state: 'kept', hiddenBy: null, rejectionReasons: [] });
  assert.equal(undo.unhidden, true);
  assert.equal(undo.kept, true);
});
test('the app hiding an outfit is not your hide', () => {
  const t = outfitTransition({ state: 'new' }, { state: 'hidden', hiddenBy: 'app' });
  assert.equal(t.set.hiddenBy, 'app');
  assert.equal(t.hiddenByYou, false);
  assert.equal(outfitTransition({ state: 'hidden', hiddenBy: 'app' }, { state: 'new' }).unhidden, false);
});
