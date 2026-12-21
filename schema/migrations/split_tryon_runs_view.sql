-- =============================================================================
-- Split try-on run counts out of v_metric_tryon into v_metric_tryon_runs so
-- run counts never repeat across (category, pattern_type) output rows.
-- Safe & idempotent.
-- =============================================================================

-- 1. Try-on run counts (one row per week, model, prompt_version, job, user_id)
CREATE OR REPLACE VIEW v_metric_tryon_runs AS
SELECT
  date_trunc('week', r.created_at)::date AS week,
  r.model,
  r.prompt_version,
  r.job,
  r.user_id,
  COUNT(*)::int AS total_runs,
  COUNT(*) FILTER (WHERE r.status IN ('no_output', 'failed'))::int AS failed_runs,
  ROUND(
    COUNT(*) FILTER (WHERE r.status IN ('no_output', 'failed'))::numeric
    / NULLIF(COUNT(*), 0),
    4
  ) AS failure_rate
FROM ai_runs r
WHERE r.job = 'generate_tryon'
GROUP BY date_trunc('week', r.created_at)::date, r.model, r.prompt_version, r.job, r.user_id;

-- 2. Try-on output metrics per (category, pattern_type) — no run_stats join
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
  os.week,
  os.model,
  os.prompt_version,
  os.job,
  os.user_id,
  COALESCE(os.source, 'tryon') AS source,
  os.category,
  os.pattern_type,
  COALESCE(os.first_try_seen, 0) AS first_try_seen,
  COALESCE(os.first_try_accepted, 0) AS first_try_accepted,
  ROUND(COALESCE(os.first_try_accepted, 0)::numeric / NULLIF(os.first_try_seen, 0), 4) AS first_try_accept_rate,
  COALESCE(os.fix_attempts_seen, 0) AS fix_attempts_seen,
  COALESCE(os.fix_attempts_accepted, 0) AS fix_attempts_accepted,
  ROUND(COALESCE(os.fix_attempts_accepted, 0)::numeric / NULLIF(os.fix_attempts_seen, 0), 4) AS fix_success_rate,
  cs.avg_attempts_to_accept,
  cs.p90_attempts_to_accept
FROM output_stats os
LEFT JOIN chain_stats cs
  ON cs.week = os.week
 AND cs.model = os.model
 AND cs.prompt_version = os.prompt_version
 AND cs.job = os.job
 AND cs.user_id = os.user_id
 AND cs.source = os.source
 AND COALESCE(cs.category, '') = COALESCE(os.category, '')
 AND COALESCE(cs.pattern_type, '') = COALESCE(os.pattern_type, '');
