import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hiddenBy, itemState, outfitState, REMOVED_STATUSES } from './item-state.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sql = (f: string) => readFileSync(join(here, '..', '..', '..', 'schema', 'migrations', f), 'utf8');

test('Jan 1: the stored state is read when a record has no older fields; older fields win when present', () => {
  assert.equal(itemState({ state: 'kept' }), 'kept');
  assert.equal(itemState({ state: 'bogus' }), 'owned');
  assert.equal(itemState({ state: 'owned', stage: 'watchlist', status: 'Kept', decision: 'Passed', isRejected: true }), 'removed');
  assert.equal(outfitState({ state: 'hidden' }), 'hidden');
  assert.equal(outfitState({ state: 'kept', isLocked: false, isRejected: true, isRetired: false }), 'hidden');
  assert.equal(hiddenBy({ hiddenBy: 'app' }), 'app');
  assert.equal(hiddenBy({ isRejected: false, isRetired: true }), 'app');
  assert.equal(hiddenBy({ isRejected: true, isRetired: true }), 'you');
});

test('Jan 1: the database trigger uses the same rule as itemState and outfitState', () => {
  const s = sql('item_outfit_state.sql');
  for (const st of REMOVED_STATUSES) assert.match(s, new RegExp(`'${st}'`), st);
  assert.match(s, /NEW\.state := CASE WHEN NEW\.status = 'Unconfirmed' THEN 'found' WHEN NEW\.decision = 'Liked' THEN 'kept' ELSE 'new' END/);
  assert.match(s, /WHEN NEW\.is_rejected OR NEW\.is_retired THEN 'hidden' WHEN NEW\.is_locked THEN 'kept' ELSE 'new'/);
  assert.match(s, /CREATE VIEW v_outfits_classified/);
});

test('Jan 1: the occasion merge keeps one row per group and deletes no occasion', () => {
  const s = sql('one_row_per_occasion.sql');
  assert.doesNotMatch(s, /DELETE FROM scenarios/);
  assert.match(s, /maps_to_id = m\.keep_id/);
  assert.match(s, /LEAST\(g\.cap_sum, COALESCE\(u\.repeat_cap_overall, g\.cap_sum\)\)/);
});
