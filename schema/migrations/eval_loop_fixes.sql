-- =============================================================================
-- Eval-Production Loop Fixes:
-- 1. Add input_snapshot jsonb to ai_runs so harvested cases carry full replay input
-- 2. Tighten RLS on all 7 telemetry + eval tables so unset app.household_id DENIES rows
-- Safe & idempotent.
-- =============================================================================

ALTER TABLE ai_runs
  ADD COLUMN IF NOT EXISTS input_snapshot jsonb;

-- Fail-closed household isolation policies (NULL/empty app.household_id denies access)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ai_runs',
    'ai_outputs',
    'feedback_events',
    'eval_sync_reports',
    'eval_cases',
    'eval_results',
    'job_rollout_configs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_household_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (household_id = NULLIF(current_setting(''app.household_id'', true), '''')::uuid) WITH CHECK (household_id = NULLIF(current_setting(''app.household_id'', true), '''')::uuid)',
      tbl || '_household_isolation',
      tbl
    );
  END LOOP;
END $$;
