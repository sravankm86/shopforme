-- schema/migrations/outfit_compare.sql  (REMOVE WITH OUTFIT_COMPARE_MODELS)
-- Shared AI compare switch + blind 2-model outfit comparison metrics view.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'tryon_grading_enabled'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'ai_compare_enabled'
  ) THEN
    ALTER TABLE users RENAME COLUMN tryon_grading_enabled TO ai_compare_enabled;
  END IF;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS ai_compare_enabled boolean NOT NULL DEFAULT false;

-- Aggregate view for /api/metrics?view=outfit_compare (owner-only, reveals model names).
CREATE OR REPLACE VIEW v_metric_outfit_compare AS
WITH look_outputs AS (
  SELECT
    o.id AS output_id,
    o.household_id,
    o.user_id,
    o.run_id,
    o.outfit_id,
    o.check_flags,
    o.ai_value,
    r.model,
    r.prompt_version,
    r.input_snapshot->>'outfitMode' AS outfit_mode,
    r.input_snapshot->>'modelSlot' AS model_slot,
    r.input_snapshot->>'compareGroupId' AS compare_group_id,
    date_trunc('week', o.created_at)::date AS week,
    o.created_at
  FROM ai_outputs o
  JOIN ai_runs r ON r.id = o.run_id
  WHERE o.job = 'build_outfits'
    AND o.kind = 'look'
),
fb_agg AS (
  SELECT
    fe.output_id,
    BOOL_OR(fe.event = 'seen') AS was_seen,
    BOOL_OR(fe.event IN ('saved', 'liked')) AS was_kept,
    BOOL_OR(fe.event = 'rejected') AS was_hidden,
    BOOL_OR(fe.event = 'edited') AS was_edited
  FROM feedback_events fe
  GROUP BY fe.output_id
)
SELECT
  lo.week,
  lo.household_id,
  lo.user_id,
  lo.model,
  lo.prompt_version,
  COALESCE(lo.outfit_mode, 'classic') AS outfit_mode,
  lo.model_slot,
  COUNT(DISTINCT lo.output_id)::int AS looks_made,
  COUNT(DISTINCT lo.output_id) FILTER (WHERE COALESCE(fa.was_seen, false))::int AS looks_seen,
  COUNT(DISTINCT lo.output_id) FILTER (WHERE COALESCE(fa.was_seen, false) AND COALESCE(fa.was_kept, false))::int AS looks_kept,
  COUNT(DISTINCT lo.output_id) FILTER (WHERE COALESCE(fa.was_seen, false) AND COALESCE(fa.was_hidden, false))::int AS looks_hidden,
  COUNT(DISTINCT lo.output_id) FILTER (WHERE COALESCE(fa.was_seen, false) AND COALESCE(fa.was_edited, false))::int AS looks_edited,
  COUNT(DISTINCT lo.output_id) FILTER (WHERE lo.check_flags @> '["compare_duplicate"]'::jsonb)::int AS ties
FROM look_outputs lo
LEFT JOIN fb_agg fa ON fa.output_id = lo.output_id
GROUP BY lo.week, lo.household_id, lo.user_id, lo.model, lo.prompt_version, COALESCE(lo.outfit_mode, 'classic'), lo.model_slot;
