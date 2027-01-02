import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) => readFileSync(join(here, ...p), 'utf8');
const schemaSql = () => read('..', '..', '..', 'schema', 'postgres.sql');
const tableBody = (sql: string, t: string) => (new RegExp(`CREATE TABLE public\\.${t} \\(([\\s\\S]*?)\\n\\);`).exec(sql) ?? [])[1] ?? '';

// Jan 1 (his pick "8 safe cuts"): the applied migrations are folded into schema/postgres.sql, so the checks read it.
test('Jan 1 clean-up: the schema holds one state per item and outfit, and none of the old columns', () => {
  const s = schemaSql();
  const items = tableBody(s, 'items'), outfits = tableBody(s, 'outfits'), scenarios = tableBody(s, 'scenarios');
  assert.match(items, /\n\s+state text DEFAULT 'owned'/);
  assert.match(items, /\n\s+state_reason text/);
  assert.match(outfits, /\n\s+state text DEFAULT 'new'/);
  assert.match(outfits, /\n\s+hidden_by text/);
  for (const c of ['stage', 'status', 'decision', 'is_rejected', 'was_watchlisted', 'decided_on'])
    assert.doesNotMatch(items, new RegExp(`\\n\\s+${c} `), c);
  for (const c of ['is_locked', 'is_retired', 'is_rejected']) assert.doesNotMatch(outfits, new RegExp(`\\n\\s+${c} `), c);
  assert.doesNotMatch(scenarios, /\n\s+maps_to_id /);
  assert.doesNotMatch(s, /CREATE TRIGGER/);
  assert.match(s, /CREATE VIEW public\.v_outfits_classified/);
});

test('Jan 1 clean-up: the app no longer maps any dropped column', () => {
  const schema = read('..', 'db', 'schema.ts');
  for (const c of ["'stage'", "('decision')", "'is_rejected'", "'is_locked'", "'is_retired'", "'airtable_", "'model_name'", "'thumbnail_url'", "'maps_to_id'", "'eval_results'", "'job_rollout_configs'"])
    assert.ok(!schema.includes(c), c);
});
