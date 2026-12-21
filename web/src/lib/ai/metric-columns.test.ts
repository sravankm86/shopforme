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

function viewColumnsFromSql(sqlText: string, viewName: string): Set<string> {
  const re = new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+VIEW\\s+${viewName}\\s+AS([\\s\\S]*?)(?=;\\s*(?:--|$))`, 'i');
  const m = re.exec(sqlText);
  assert.ok(m, `View ${viewName} not found in SQL`);
  const body = m[1];
  // Extract the final top-level SELECT ... FROM projection
  const selectMatches = [...body.matchAll(/\bSELECT\b([\s\S]*?)\bFROM\b/gi)];
  assert.ok(selectMatches.length > 0, `No SELECT projection found in ${viewName}`);
  const finalProjection = selectMatches[selectMatches.length - 1][1];
  const cols = new Set<string>();
  for (const raw of finalProjection.split(/,(?![^()]*\))/)) {
    const part = raw.trim();
    if (!part) continue;
    const asMatch = part.match(/\bAS\s+([a-z_][a-z0-9_]*)\s*$/i);
    if (asMatch) {
      cols.add(asMatch[1].toLowerCase());
      continue;
    }
    const bareMatch = part.match(/(?:\.|^|\s)([a-z_][a-z0-9_]*)\s*$/i);
    if (bareMatch) cols.add(bareMatch[1].toLowerCase());
  }
  return cols;
}

test('scorecard and correlation queries only reference columns defined by v_metric_* views', () => {
  const baseSql = loadViewSql('schema/migrations/ai_telemetry_and_metrics.sql');
  const tryonSql = loadViewSql('schema/migrations/tryon_fix_with_note.sql');

  const expectedByView: Record<string, { sql: string; cols: string[] }> = {
    v_metric_cost_guardrail: {
      sql: baseSql,
      cols: ['job', 'prompt_version', 'model', 'run_count', 'total_cost_usd', 'accepted_outputs', 'user_id', 'week'],
    },
    v_metric_intake_field_correction: {
      sql: baseSql,
      cols: ['prompt_version', 'weather', 'category', 'filled_count', 'corrected_count', 'invented_count', 'user_id', 'week'],
    },
    v_metric_build_outfits: {
      sql: baseSql,
      cols: ['prompt_version', 'occasion', 'weather', 'seen_looks', 'rejected_looks', 'edited_looks', 'user_id', 'week'],
    },
    v_metric_watchlist_judge: {
      sql: baseSql,
      cols: ['prompt_version', 'occasion', 'weather', 'category', 'seen_judgments', 'decided_judgments', 'agree_count', 'wrong_buy_count', 'missed_buy_count', 'user_id', 'week'],
    },
    v_metric_discover_shopping: {
      sql: baseSql,
      cols: ['prompt_version', 'checked_count', 'invalid_count', 'blocked_count', 'seen_picks', 'saved_seen_picks', 'user_id', 'week'],
    },
    v_metric_tryon: {
      sql: tryonSql,
      cols: ['prompt_version', 'category', 'pattern_type', 'first_try_seen', 'first_try_accepted', 'fix_attempts_seen', 'fix_attempts_accepted', 'user_id', 'week'],
    },
    v_metric_tryon_runs: {
      sql: tryonSql,
      cols: ['week', 'model', 'prompt_version', 'job', 'user_id', 'total_runs', 'failed_runs', 'failure_rate'],
    },
  };

  for (const [view, spec] of Object.entries(expectedByView)) {
    const actual = viewColumnsFromSql(spec.sql, view);
    for (const col of spec.cols) {
      assert.ok(actual.has(col), `Column "${col}" missing from ${view}. Found: ${[...actual].sort().join(', ')}`);
    }
  }

  // Also ensure the standalone split migration defines the exact same views cleanly
  const splitSql = loadViewSql('schema/migrations/split_tryon_runs_view.sql');
  const splitRunsCols = viewColumnsFromSql(splitSql, 'v_metric_tryon_runs');
  for (const col of ['week', 'model', 'prompt_version', 'job', 'user_id', 'total_runs', 'failed_runs', 'failure_rate']) {
    assert.ok(splitRunsCols.has(col), `Column "${col}" missing from split v_metric_tryon_runs`);
  }
  const tryonCols = viewColumnsFromSql(tryonSql, 'v_metric_tryon');
  assert.ok(!tryonCols.has('total_runs'), 'v_metric_tryon must not include total_runs');
  assert.ok(!tryonCols.has('failed_runs'), 'v_metric_tryon must not include failed_runs');
  assert.ok(!tryonCols.has('failure_rate'), 'v_metric_tryon must not include failure_rate');

  // Ensure the buggy legacy names are gone from scorecard and correlation sources
  const scorecardSrc = readFileSync(join(repoRoot, 'web/src/app/api/metrics/scorecard/route.ts'), 'utf8');
  const corrSrc = readFileSync(join(repoRoot, 'web/src/inngest/eval-loop-jobs.ts'), 'utf8');
  assert.doesNotMatch(scorecardSrc, /SUM\(total_runs\)::int AS runs/);
  assert.doesNotMatch(scorecardSrc, /SUM\(agreed_count\)/);
  assert.doesNotMatch(scorecardSrc, /SUM\(saved_picks\)/);
  assert.doesNotMatch(corrSrc, /SUM\(agreed_count\)/);
  assert.match(scorecardSrc, /FROM v_metric_tryon_runs/);
});

test('redesign migration adds Find items keep, hide and moved columns without dropping old ones', () => {
  const redesignSql = loadViewSql('schema/migrations/eval_loop_redesign.sql');
  const cols = viewColumnsFromSql(redesignSql, 'v_metric_discover_shopping');
  for (const col of ['checked_count', 'valid_count', 'invalid_count', 'seen_picks', 'saved_seen_picks', 'save_rate',
    'kept_seen_picks', 'hidden_seen_picks', 'moved_to_wardrobe_picks', 'keep_rate', 'hide_rate', 'prompt_version', 'weather', 'category', 'user_id', 'week']) {
    assert.ok(cols.has(col), `Column "${col}" missing from redesigned v_metric_discover_shopping`);
  }
});

test('weekly correlation no longer reads the retired watchlist verdict view', () => {
  const corrSrc = readFileSync(join(here, '..', '..', 'inngest', 'eval-loop-jobs.ts'), 'utf8');
  assert.doesNotMatch(corrSrc, /FROM v_metric_watchlist_judge/);
  assert.doesNotMatch(corrSrc, /watchlist_wrong_buy|watchlist_missed_buy/);
  assert.match(corrSrc, /FROM v_metric_discover_shopping/);
});
