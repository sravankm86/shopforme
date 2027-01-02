import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hiddenBy, itemState, outfitState } from './item-state.ts';

const here = dirname(fileURLToPath(import.meta.url));
const schemaSql = () => readFileSync(join(here, '..', '..', '..', 'schema', 'postgres.sql'), 'utf8');

test('Jan 1: the stored state is the only state', () => {
  assert.equal(itemState({ state: 'kept' }), 'kept');
  assert.equal(itemState({ state: 'bogus' }), 'owned');
  assert.equal(outfitState({ state: 'hidden' }), 'hidden');
  assert.equal(hiddenBy({ state: 'hidden', hiddenBy: 'app' }), 'app');
  assert.equal(hiddenBy({ state: 'hidden', hiddenBy: 'you' }), 'you');
  assert.equal(hiddenBy({ state: 'kept', hiddenBy: null }), null);
});

test('Jan 1: the database allows exactly the states the app uses', () => {
  const s = schemaSql();
  assert.match(s, /items_state_check CHECK \(\(state = ANY \(ARRAY\['new'::text, 'kept'::text, 'owned'::text, 'found'::text, 'removed'::text\]\)\)\)/);
  assert.match(s, /outfits_state_check CHECK \(\(\(state = ANY \(ARRAY\['new'::text, 'kept'::text, 'hidden'::text\]\)\)/);
});
