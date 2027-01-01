import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) => readFileSync(join(here, ...p), 'utf8');
const migration = (f: string) => read('..', '..', '..', 'schema', 'migrations', f);

test('Jan 1 clean-up part 1: the sync triggers rebuild the state only when an older field changes', () => {
  const s = migration('state_switch.sql');
  assert.match(s, /NEW\.stage IS NOT DISTINCT FROM OLD\.stage/);
  assert.match(s, /NEW\.is_locked IS NOT DISTINCT FROM OLD\.is_locked/);
  assert.match(s, /anchor\.state = 'removed' AND anchor\.state_reason = 'Hidden'/);
  assert.doesNotMatch(s, /DROP (COLUMN|TABLE)/);
});

test('Jan 1 clean-up part 2: backup first, drops only the listed leftovers, deletes no rows', () => {
  const s = migration('drop_old_state_columns.sql');
  assert.ok(s.indexOf('BACKUP FIRST') < s.indexOf('BEGIN;'));
  for (const c of ['stage', 'status', 'decision', 'is_rejected', 'is_locked', 'is_retired', 'was_watchlisted', 'decided_on', 'maps_to_id', 'input_tokens'])
    assert.match(s, new RegExp(`DROP COLUMN IF EXISTS ${c},?\\n`), c);
  assert.doesNotMatch(s, /DELETE FROM|TRUNCATE|DROP TABLE IF EXISTS (items|outfits|scenarios|policies|users|eval_cases)\b/);
  assert.match(s, /UPDATE policies SET status = 'retired'/);
  assert.match(s, /CREATE VIEW v_outfits_classified/);
});

test('Jan 1 clean-up: the app no longer maps any dropped column', () => {
  const schema = read('..', 'db', 'schema.ts');
  for (const c of ["'stage'", "('decision')", "'is_rejected'", "'is_locked'", "'is_retired'", "'airtable_", "'model_name'", "'thumbnail_url'", "'maps_to_id'", "'eval_results'", "'job_rollout_configs'"])
    assert.ok(!schema.includes(c), c);
});
