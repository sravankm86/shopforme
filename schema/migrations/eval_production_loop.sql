-- =============================================================================
-- Closed Eval-Production Loop tables (private, household-scoped, RLS-enabled)
-- Safe to run idempotently on top of ai_telemetry_and_metrics.sql + tryon_fix_with_note.sql.
-- =============================================================================

-- 1. eval_sync_reports: weekly distribution, correlation, and scorecard snapshots
CREATE TABLE IF NOT EXISTS eval_sync_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  report_type text NOT NULL CHECK (report_type IN ('distribution', 'correlation', 'scorecard')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eval_sync_reports_lookup
  ON eval_sync_reports (household_id, report_type, created_at DESC);

ALTER TABLE eval_sync_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eval_sync_reports_household_isolation ON eval_sync_reports;
CREATE POLICY eval_sync_reports_household_isolation ON eval_sync_reports
  USING (
    current_setting('app.household_id', true) IS NULL
    OR current_setting('app.household_id', true) = ''
    OR household_id = NULLIF(current_setting('app.household_id', true), '')::uuid
  );

-- 2. eval_cases: private harvested evaluation cases (never committed to public repo)
CREATE TABLE IF NOT EXISTS eval_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job text NOT NULL,
  source_output_id uuid REFERENCES ai_outputs(id) ON DELETE SET NULL,
  source_event_id uuid REFERENCES feedback_events(id) ON DELETE SET NULL,
  source_kind text NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected', 'retired')),
  is_holdout boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 100,
  slice_tags jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  gold_label jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text NOT NULL DEFAULT '',
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_cases_source_output_kind
  ON eval_cases (household_id, source_output_id, source_kind)
  WHERE source_output_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_eval_cases_lookup
  ON eval_cases (household_id, job, status, is_holdout);

ALTER TABLE eval_cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eval_cases_household_isolation ON eval_cases;
CREATE POLICY eval_cases_household_isolation ON eval_cases
  USING (
    current_setting('app.household_id', true) IS NULL
    OR current_setting('app.household_id', true) = ''
    OR household_id = NULLIF(current_setting('app.household_id', true), '')::uuid
  );

-- 3. eval_results: results from private in-app eval runner (eval_run)
CREATE TABLE IF NOT EXISTS eval_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  case_id uuid NOT NULL REFERENCES eval_cases(id) ON DELETE CASCADE,
  run_group_id uuid NOT NULL,
  job text NOT NULL,
  prompt_version text NOT NULL,
  model text NOT NULL,
  passed boolean NOT NULL DEFAULT false,
  score numeric(6,4),
  dimension_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  thinking_tokens integer NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eval_results_lookup
  ON eval_results (household_id, job, prompt_version, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_eval_results_case
  ON eval_results (case_id, created_at DESC);

ALTER TABLE eval_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eval_results_household_isolation ON eval_results;
CREATE POLICY eval_results_household_isolation ON eval_results
  USING (
    current_setting('app.household_id', true) IS NULL
    OR current_setting('app.household_id', true) = ''
    OR household_id = NULLIF(current_setting('app.household_id', true), '')::uuid
  );

-- 4. job_rollout_configs: per-job canary / ship gate config (manual promote/rollback)
CREATE TABLE IF NOT EXISTS job_rollout_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  job text NOT NULL,
  active_prompt_version text NOT NULL,
  active_model text NOT NULL,
  candidate_prompt_version text,
  candidate_model text,
  candidate_share_pct integer NOT NULL DEFAULT 0 CHECK (candidate_share_pct >= 0 AND candidate_share_pct <= 100),
  max_cost_usd_per_run numeric(12,6),
  status text NOT NULL DEFAULT 'stable' CHECK (status IN ('stable', 'canary', 'rolled_back')),
  gate_status jsonb NOT NULL DEFAULT '{}'::jsonb,
  canary_started_at timestamptz,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  UNIQUE (household_id, job)
);

ALTER TABLE job_rollout_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS job_rollout_configs_household_isolation ON job_rollout_configs;
CREATE POLICY job_rollout_configs_household_isolation ON job_rollout_configs
  USING (
    current_setting('app.household_id', true) IS NULL
    OR current_setting('app.household_id', true) = ''
    OR household_id = NULLIF(current_setting('app.household_id', true), '')::uuid
  );
