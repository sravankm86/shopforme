-- =============================================================================
-- Section G: Try-on Fix with a Note (attempt chains 1 -> 2 -> 3)
-- Replaces plain regenerate / redo_rate with first_try_accept_rate,
-- fix_success_rate, attempts_to_accept (avg + p90), and tag failure share.
-- Safe to run on top of ai_telemetry_and_metrics.sql.
-- =============================================================================

-- 1. Extend ai_runs: allow trigger = 'fix' + parent_output_id
ALTER TABLE ai_runs DROP CONSTRAINT IF EXISTS ai_runs_trigger_check;
ALTER TABLE ai_runs
  ADD CONSTRAINT ai_runs_trigger_check
  CHECK (trigger IN ('auto', 'user', 'retry', 'fix'));

ALTER TABLE ai_runs
  ADD COLUMN IF NOT EXISTS parent_output_id uuid REFERENCES ai_outputs(id) ON DELETE SET NULL;

-- 2. Extend ai_outputs: chain links + attempt_number + print vs plain pivot
ALTER TABLE ai_outputs
  ADD COLUMN IF NOT EXISTS parent_output_id uuid REFERENCES ai_outputs(id) ON DELETE SET NULL;

ALTER TABLE ai_outputs
  ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1;

ALTER TABLE ai_outputs
  ADD COLUMN IF NOT EXISTS pattern_type text;

-- 3. Extend feedback_events: allow event = 'fix_requested'
ALTER TABLE feedback_events DROP CONSTRAINT IF EXISTS feedback_events_event_check;
ALTER TABLE feedback_events
  ADD CONSTRAINT feedback_events_event_check
  CHECK (event IN (
    'seen', 'edited', 'rejected', 'redo', 'saved',
    'liked', 'passed', 'bought', 'cleared', 'link_checked',
    'fix_requested'
  ));

-- 4. Private eval-export view (stays strictly in Postgres, NEVER committed to public repo)
CREATE OR REPLACE VIEW v_private_tryon_eval_cases AS
SELECT
  o.id AS output_id,
  o.household_id,
  o.user_id,
  o.outfit_id,
  o.parent_output_id,
  o.attempt_number,
  o.ai_value->>'mediaAssetId' AS media_asset_id,
  o.ai_value->>'objectKey' AS object_key,
  o.category,
  o.pattern_type,
  r.model,
  r.prompt_version,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'fix_requested'
    ) THEN 'fail'
    ELSE 'pass'
  END AS human_grade,
  (SELECT fe.reasons FROM feedback_events fe
    WHERE fe.output_id = o.id AND fe.event = 'fix_requested'
    ORDER BY fe.created_at DESC LIMIT 1) AS fix_tags,
  (SELECT fe.new_value->>'note' FROM feedback_events fe
    WHERE fe.output_id = o.id AND fe.event = 'fix_requested'
    ORDER BY fe.created_at DESC LIMIT 1) AS fix_note,
  o.created_at
FROM ai_outputs o
LEFT JOIN ai_runs r ON r.id = o.run_id
WHERE o.kind = 'tryon_image';

-- 5. Updated v_metric_tryon (replaces redo_rate with fix metrics)
DROP VIEW IF EXISTS v_metric_tryon;
CREATE OR REPLACE VIEW v_metric_tryon AS
WITH tryon_base AS (
  SELECT
    o.id AS output_id,
    o.outfit_id,
    o.parent_output_id,
    o.attempt_number,
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.category,
    o.pattern_type,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'seen'
    ) AS is_seen,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'fix_requested'
    ) AS has_fix,
    (SELECT fe.reasons FROM feedback_events fe
      WHERE fe.output_id = o.id AND fe.event = 'fix_requested'
      ORDER BY fe.created_at DESC LIMIT 1) AS fix_tags
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'tryon_image'
),
accepted_chains AS (
  SELECT
    week, model, prompt_version, job, user_id, source, category, pattern_type,
    attempt_number AS attempts_to_accept
  FROM tryon_base
  WHERE is_seen AND NOT has_fix
),
run_stats AS (
  SELECT
    date_trunc('week', r.created_at)::date AS week,
    r.model,
    r.prompt_version,
    r.job,
    r.user_id,
    COUNT(*)::int AS total_runs,
    COUNT(*) FILTER (WHERE r.status IN ('no_output', 'failed'))::int AS failed_runs
  FROM ai_runs r
  WHERE r.job = 'generate_tryon'
  GROUP BY date_trunc('week', r.created_at)::date, r.model, r.prompt_version, r.job, r.user_id
),
output_stats AS (
  SELECT
    week, model, prompt_version, job, user_id, source, category, pattern_type,
    COUNT(*) FILTER (WHERE is_seen AND attempt_number = 1)::int AS first_try_seen,
    COUNT(*) FILTER (WHERE is_seen AND attempt_number = 1 AND NOT has_fix)::int AS first_try_accepted,
    COUNT(*) FILTER (WHERE is_seen AND attempt_number > 1)::int AS fix_attempts_seen,
    COUNT(*) FILTER (WHERE is_seen AND attempt_number > 1 AND NOT has_fix)::int AS fix_attempts_accepted
  FROM tryon_base
  GROUP BY week, model, prompt_version, job, user_id, source, category, pattern_type
),
chain_stats AS (
  SELECT
    week, model, prompt_version, job, user_id, source, category, pattern_type,
    ROUND(AVG(attempts_to_accept)::numeric, 2) AS avg_attempts_to_accept,
    ROUND(PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY attempts_to_accept)::numeric, 2) AS p90_attempts_to_accept
  FROM accepted_chains
  GROUP BY week, model, prompt_version, job, user_id, source, category, pattern_type
)
SELECT
  COALESCE(rs.week, os.week) AS week,
  COALESCE(rs.model, os.model) AS model,
  COALESCE(rs.prompt_version, os.prompt_version) AS prompt_version,
  COALESCE(rs.job, os.job) AS job,
  COALESCE(os.user_id, rs.user_id) AS user_id,
  COALESCE(os.source, 'tryon') AS source,
  os.category,
  os.pattern_type,
  COALESCE(rs.total_runs, 0) AS total_runs,
  COALESCE(rs.failed_runs, 0) AS failed_runs,
  ROUND(COALESCE(rs.failed_runs, 0)::numeric / NULLIF(rs.total_runs, 0), 4) AS failure_rate,
  COALESCE(os.first_try_seen, 0) AS first_try_seen,
  COALESCE(os.first_try_accepted, 0) AS first_try_accepted,
  ROUND(COALESCE(os.first_try_accepted, 0)::numeric / NULLIF(os.first_try_seen, 0), 4) AS first_try_accept_rate,
  COALESCE(os.fix_attempts_seen, 0) AS fix_attempts_seen,
  COALESCE(os.fix_attempts_accepted, 0) AS fix_attempts_accepted,
  ROUND(COALESCE(os.fix_attempts_accepted, 0)::numeric / NULLIF(os.fix_attempts_seen, 0), 4) AS fix_success_rate,
  cs.avg_attempts_to_accept,
  cs.p90_attempts_to_accept
FROM run_stats rs
FULL OUTER JOIN output_stats os
  ON rs.week = os.week
 AND rs.model = os.model
 AND rs.prompt_version = os.prompt_version
 AND rs.job = os.job
 AND rs.user_id = os.user_id
LEFT JOIN chain_stats cs
  ON cs.week = os.week
 AND cs.model = os.model
 AND cs.prompt_version = os.prompt_version
 AND cs.job = os.job
 AND cs.user_id = os.user_id
 AND cs.source = os.source
 AND COALESCE(cs.category, '') = COALESCE(os.category, '')
 AND COALESCE(cs.pattern_type, '') = COALESCE(os.pattern_type, '');

-- 6. Failure share by tag (pivoted by model, category, print vs plain)
CREATE OR REPLACE VIEW v_metric_tryon_tag_share AS
WITH tagged AS (
  SELECT
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.user_id,
    o.category,
    o.pattern_type,
    unnest(fe.reasons) AS tag,
    o.id AS output_id
  FROM ai_outputs o
  JOIN feedback_events fe
    ON fe.output_id = o.id AND fe.event = 'fix_requested'
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'tryon_image'
),
totals AS (
  SELECT
    week, model, prompt_version, user_id, category, pattern_type,
    COUNT(*)::int AS total_tag_hits
  FROM tagged
  GROUP BY week, model, prompt_version, user_id, category, pattern_type
)
SELECT
  t.week, t.model, t.prompt_version, t.user_id, t.category, t.pattern_type, t.tag,
  COUNT(*)::int AS tag_count,
  tot.total_tag_hits,
  ROUND(COUNT(*)::numeric / NULLIF(tot.total_tag_hits, 0), 4) AS failure_share
FROM tagged t
JOIN totals tot
  ON tot.week = t.week
 AND tot.model = t.model
 AND tot.prompt_version = t.prompt_version
 AND tot.user_id = t.user_id
 AND COALESCE(tot.category, '') = COALESCE(t.category, '')
 AND COALESCE(tot.pattern_type, '') = COALESCE(t.pattern_type, '')
GROUP BY t.week, t.model, t.prompt_version, t.user_id, t.category, t.pattern_type, t.tag, tot.total_tag_hits;
