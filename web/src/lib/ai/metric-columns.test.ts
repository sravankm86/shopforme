import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..', '..');

function loadViewSql(relPath: string): string {
  return readFileSync(join(repoRoot, relPath), 'utf8');
}

/** The text of one view in schema/postgres.sql (Jan 1: the whole schema, dumped from Postgres). */
function viewBody(sqlText: string, viewName: string): string {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?VIEW\\s+(?:public\\.)?${viewName}\\s+AS([\\s\\S]*?);\\n`, 'i');
  const m = re.exec(sqlText);
  assert.ok(m, `View ${viewName} not found in SQL`);
  return m[1];
}

const has = (body: string, col: string) => new RegExp(`\\b${col}\\b`, 'i').test(body);

test('v_metric_* views define the columns the metrics read', () => {
  const schema = loadViewSql('schema/postgres.sql');
  const expectedByView: Record<string, string[]> = {
    v_metric_cost_guardrail: ['job', 'prompt_version', 'model', 'run_count', 'total_cost_usd', 'accepted_outputs', 'user_id', 'week'],
    v_metric_intake_field_correction: ['prompt_version', 'weather', 'category', 'filled_count', 'corrected_count', 'invented_count', 'user_id', 'week'],
    v_metric_build_outfits: ['prompt_version', 'occasion', 'weather', 'seen_looks', 'rejected_looks', 'edited_looks', 'user_id', 'week'],
    v_metric_discover_shopping: ['checked_count', 'valid_count', 'invalid_count', 'seen_picks', 'saved_seen_picks', 'save_rate',
      'kept_seen_picks', 'hidden_seen_picks', 'moved_to_wardrobe_picks', 'keep_rate', 'hide_rate', 'prompt_version', 'weather', 'category', 'user_id', 'week'],
    v_metric_tryon: ['prompt_version', 'category', 'pattern_type', 'first_try_seen', 'first_try_accepted', 'fix_attempts_seen', 'fix_attempts_accepted', 'user_id', 'week'],
    v_metric_tryon_runs: ['week', 'model', 'prompt_version', 'job', 'user_id', 'total_runs', 'failed_runs', 'failure_rate'],
  };
  for (const [view, cols] of Object.entries(expectedByView)) {
    const body = viewBody(schema, view);
    for (const col of cols) assert.ok(has(body, col), `Column "${col}" missing from ${view}`);
  }
  const tryon = viewBody(schema, 'v_metric_tryon');
  for (const col of ['total_runs', 'failed_runs', 'failure_rate']) assert.ok(!has(tryon, col), `v_metric_tryon must not include ${col}`);
});
