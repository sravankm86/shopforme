-- =============================================================================
-- AI Telemetry & Production Quality Metrics
-- Tables: ai_runs, ai_outputs, feedback_events (append-only, RLS-scoped)
-- Views:  6 metric views (standard pivots on every view, plain GROUP BY)
-- =============================================================================

CREATE TABLE IF NOT EXISTS ai_runs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job             text NOT NULL,
  household_id    uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trigger         text NOT NULL CHECK (trigger IN ('auto', 'user', 'retry')),
  model           text NOT NULL,
  prompt_version  text NOT NULL,
  input_tokens    integer NOT NULL DEFAULT 0,
  output_tokens   integer NOT NULL DEFAULT 0,
  thinking_tokens integer NOT NULL DEFAULT 0,
  cached_tokens   integer NOT NULL DEFAULT 0,
  tool_tokens     integer NOT NULL DEFAULT 0,
  search_queries  integer NOT NULL DEFAULT 0,
  cost_usd        numeric(12,6) NOT NULL DEFAULT 0,
  latency_ms      integer NOT NULL DEFAULT 0,
  status          text NOT NULL CHECK (status IN ('ok', 'failed', 'no_output')),
  error           text,
  created_at      timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_runs_lookup
  ON ai_runs (household_id, user_id, job, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_outputs (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id                  uuid REFERENCES ai_runs(id) ON DELETE SET NULL,
  household_id            uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id                 uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job                     text NOT NULL,
  kind                    text NOT NULL CHECK (kind IN ('intake_field', 'look', 'judgment', 'pick', 'tryon_image')),
  item_id                 uuid REFERENCES items(id) ON DELETE SET NULL,
  outfit_id               uuid REFERENCES outfits(id) ON DELETE SET NULL,
  anchor_item_id          uuid REFERENCES items(id) ON DELETE SET NULL,
  source                  text NOT NULL CHECK (source IN ('build_outfits', 'watchlist_judge', 'discover', 'intake', 'tryon', 'human')),
  ai_value                jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_hash              text,
  superseded_by_output_id uuid REFERENCES ai_outputs(id) ON DELETE SET NULL,
  field_name              text,
  source_had_value        boolean,
  -- Standard pivot dimensions
  occasion                text,
  weather                 text,
  category                text,
  layer                   text,
  brand                   text,
  price_band              text,
  recommendation          text,
  check_flags             text[] NOT NULL DEFAULT '{}'::text[],
  created_at              timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_outputs_lookup
  ON ai_outputs (household_id, user_id, kind, source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_outputs_item
  ON ai_outputs (item_id, kind, input_hash);
CREATE INDEX IF NOT EXISTS idx_ai_outputs_outfit
  ON ai_outputs (outfit_id, kind);

CREATE TABLE IF NOT EXISTS feedback_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  output_id    uuid NOT NULL REFERENCES ai_outputs(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event        text NOT NULL CHECK (event IN (
                 'seen', 'edited', 'rejected', 'redo', 'saved',
                 'liked', 'passed', 'bought', 'cleared', 'link_checked'
               )),
  reasons      text[] NOT NULL DEFAULT '{}'::text[],
  new_value    jsonb,
  surface      text NOT NULL DEFAULT 'pwa',
  created_at   timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_events_output
  ON feedback_events (output_id, event, created_at DESC);

-- "seen" impression logged once per output per user
CREATE UNIQUE INDEX IF NOT EXISTS uq_feedback_seen_once
  ON feedback_events (output_id, user_id)
  WHERE event = 'seen';

-- Household RLS
ALTER TABLE ai_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_runs' AND policyname = 'ai_runs_tenant') THEN
    CREATE POLICY ai_runs_tenant ON ai_runs
      USING (household_id = NULLIF(current_setting('app.household_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_outputs' AND policyname = 'ai_outputs_tenant') THEN
    CREATE POLICY ai_outputs_tenant ON ai_outputs
      USING (household_id = NULLIF(current_setting('app.household_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'feedback_events' AND policyname = 'feedback_events_tenant') THEN
    CREATE POLICY feedback_events_tenant ON feedback_events
      USING (household_id = NULLIF(current_setting('app.household_id', true), '')::uuid);
  END IF;
END $$;

-- =============================================================================
-- 1. Easy Add: Field Correction Rate & Invented-Value Rate
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_intake_field_correction AS
WITH field_rows AS (
  SELECT
    o.id AS output_id,
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    o.field_name,
    o.source_had_value,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'edited'
    ) AS is_corrected,
    (
      o.field_name IN ('size', 'price')
      AND o.source_had_value = false
      AND NULLIF(TRIM(COALESCE(o.ai_value->>'value', '')), '') IS NOT NULL
    ) AS is_invented,
    NULL::text AS reason
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'intake_field'
)
SELECT
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, field_name, reason,
  COUNT(*)::int AS filled_count,
  COUNT(*) FILTER (WHERE is_corrected)::int AS corrected_count,
  ROUND(COUNT(*) FILTER (WHERE is_corrected)::numeric / NULLIF(COUNT(*), 0), 4) AS correction_rate,
  COUNT(*) FILTER (WHERE field_name IN ('size', 'price'))::int AS size_price_count,
  COUNT(*) FILTER (WHERE is_invented)::int AS invented_count,
  ROUND(
    COUNT(*) FILTER (WHERE is_invented)::numeric
    / NULLIF(COUNT(*) FILTER (WHERE field_name IN ('size', 'price') AND source_had_value = false), 0),
    4
  ) AS invented_value_rate
FROM field_rows
GROUP BY
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, field_name, reason;

-- =============================================================================
-- 2. Build Outfits (& Watchlist Judge looks): Rejection & Edit Rate (seen only)
--    Excludes watchlist_judge looks whose anchor item was passed.
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_build_outfits AS
WITH look_state AS (
  SELECT
    o.id AS output_id,
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'seen'
    ) AS is_seen,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'rejected'
    ) AS is_rejected,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'edited'
    ) AS is_edited,
    (
      SELECT fe.reasons
        FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'rejected'
       ORDER BY fe.created_at DESC
       LIMIT 1
    ) AS rej_reasons
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  LEFT JOIN items anchor ON anchor.id = o.anchor_item_id
  WHERE o.kind = 'look'
    AND NOT (
      o.source = 'watchlist_judge'
      AND anchor.id IS NOT NULL
      AND anchor.decision = 'Passed'
    )
),
expanded AS (
  SELECT
    ls.*,
    u.reason
  FROM look_state ls
  LEFT JOIN LATERAL unnest(
    CASE
      WHEN ls.is_rejected AND array_length(ls.rej_reasons, 1) > 0 THEN ls.rej_reasons
      ELSE ARRAY[NULL::text]
    END
  ) AS u(reason) ON true
  WHERE ls.is_seen
)
SELECT
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason,
  COUNT(DISTINCT output_id)::int AS seen_looks,
  COUNT(DISTINCT output_id) FILTER (WHERE is_rejected)::int AS rejected_looks,
  COUNT(DISTINCT output_id) FILTER (WHERE is_edited)::int AS edited_looks,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE is_rejected)::numeric / NULLIF(COUNT(DISTINCT output_id), 0), 4) AS rejection_rate,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE is_edited)::numeric / NULLIF(COUNT(DISTINCT output_id), 0), 4) AS edit_rate
FROM expanded
GROUP BY
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason;

-- =============================================================================
-- 3. Judge Watchlist: Agreement on seen judgments
--    final_outcome precedence: bought > liked > passed > none (bought always wins)
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_watchlist_judge AS
WITH judged AS (
  SELECT
    o.id AS output_id,
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    EXISTS (
      SELECT 1 FROM feedback_events fe
       WHERE fe.output_id = o.id AND fe.event = 'seen'
    ) AS is_seen,
    CASE
      WHEN EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'bought') THEN 'bought'
      ELSE COALESCE(
        (SELECT fe.event FROM feedback_events fe
          WHERE fe.output_id = o.id AND fe.event IN ('liked', 'passed')
          ORDER BY fe.created_at DESC LIMIT 1),
        'none'
      )
    END AS final_outcome,
    (SELECT fe.reasons FROM feedback_events fe
      WHERE fe.output_id = o.id AND fe.event = 'passed'
      ORDER BY fe.created_at DESC LIMIT 1) AS pass_reasons
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'judgment'
),
classified AS (
  SELECT
    j.*,
    CASE
      WHEN j.final_outcome = 'none' THEN 'undecided'
      WHEN j.recommendation = 'Buy' AND j.final_outcome IN ('bought', 'liked') THEN 'agree'
      WHEN j.recommendation = 'No buy' AND j.final_outcome = 'passed' THEN 'agree'
      WHEN j.recommendation = 'Buy' AND j.final_outcome = 'passed' THEN 'wrong_buy'
      WHEN j.recommendation = 'No buy' AND j.final_outcome IN ('bought', 'liked') THEN 'missed_buy'
      ELSE 'undecided'
    END AS outcome_class,
    u.reason
  FROM judged j
  LEFT JOIN LATERAL unnest(
    CASE
      WHEN j.final_outcome = 'passed' AND array_length(j.pass_reasons, 1) > 0 THEN j.pass_reasons
      ELSE ARRAY[NULL::text]
    END
  ) AS u(reason) ON true
  WHERE j.is_seen
)
SELECT
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason,
  COUNT(DISTINCT output_id)::int AS seen_judgments,
  COUNT(DISTINCT output_id) FILTER (WHERE outcome_class <> 'undecided')::int AS decided_judgments,
  COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'agree')::int AS agree_count,
  COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'wrong_buy')::int AS wrong_buy_count,
  COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'missed_buy')::int AS missed_buy_count,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class <> 'undecided')::numeric / NULLIF(COUNT(DISTINCT output_id), 0), 4) AS decision_coverage,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'agree')::numeric / NULLIF(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class <> 'undecided'), 0), 4) AS agreement_rate,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'wrong_buy')::numeric / NULLIF(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class <> 'undecided'), 0), 4) AS wrong_buy_rate,
  ROUND(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class = 'missed_buy')::numeric / NULLIF(COUNT(DISTINCT output_id) FILTER (WHERE outcome_class <> 'undecided'), 0), 4) AS missed_buy_rate
FROM classified
GROUP BY
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason;

-- =============================================================================
-- 4. Discover Shopping: Link validity & seen-pick save rate
--    blocked is reported separately, NOT counted in invalid_rate numerator
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_discover_shopping AS
WITH pick_state AS (
  SELECT
    o.id AS output_id,
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    (SELECT fe.new_value->>'result' FROM feedback_events fe
      WHERE fe.output_id = o.id AND fe.event = 'link_checked'
      ORDER BY fe.created_at DESC LIMIT 1) AS link_result,
    EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'seen') AS is_seen,
    EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'saved') AS is_saved,
    NULL::text AS reason
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'pick'
)
SELECT
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason,
  COUNT(*) FILTER (WHERE link_result IS NOT NULL)::int AS checked_count,
  COUNT(*) FILTER (WHERE link_result = 'valid')::int AS valid_count,
  COUNT(*) FILTER (WHERE link_result IN ('dead', 'wrong_product', 'price_mismatch'))::int AS invalid_count,
  COUNT(*) FILTER (WHERE link_result = 'blocked')::int AS blocked_count,
  ROUND(
    COUNT(*) FILTER (WHERE link_result IN ('dead', 'wrong_product', 'price_mismatch'))::numeric
    / NULLIF(COUNT(*) FILTER (WHERE link_result IS NOT NULL), 0),
    4
  ) AS invalid_rate,
  COUNT(*) FILTER (WHERE is_seen)::int AS seen_picks,
  COUNT(*) FILTER (WHERE is_seen AND is_saved)::int AS saved_seen_picks,
  ROUND(
    COUNT(*) FILTER (WHERE is_seen AND is_saved)::numeric
    / NULLIF(COUNT(*) FILTER (WHERE is_seen), 0),
    4
  ) AS save_rate
FROM pick_state
GROUP BY
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason;

-- =============================================================================
-- 5. Try-On: Failure rate & redo rate
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_tryon AS
WITH tryon_runs AS (
  SELECT
    date_trunc('week', r.created_at)::date AS week,
    r.model,
    r.prompt_version,
    r.job,
    r.trigger,
    r.user_id,
    'tryon'::text AS source,
    NULL::text AS occasion,
    NULL::text AS weather,
    NULL::text AS category,
    NULL::text AS layer,
    NULL::text AS brand,
    NULL::text AS price_band,
    NULL::text AS recommendation,
    '{}'::text[] AS check_flags,
    NULL::text AS reason,
    COUNT(*)::int AS total_runs,
    COUNT(*) FILTER (WHERE r.status IN ('no_output', 'failed'))::int AS failed_runs
  FROM ai_runs r
  WHERE r.job = 'generate_tryon'
  GROUP BY date_trunc('week', r.created_at)::date, r.model, r.prompt_version, r.job, r.trigger, r.user_id
),
tryon_outputs AS (
  SELECT
    date_trunc('week', o.created_at)::date AS week,
    r.model,
    r.prompt_version,
    o.job,
    r.trigger,
    o.user_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    NULL::text AS reason,
    COUNT(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'seen'
    ))::int AS seen_tryons,
    COUNT(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'seen'
    ) AND (
      EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'redo')
      OR EXISTS (
        SELECT 1 FROM ai_outputs o2
         WHERE o2.kind = 'tryon_image'
           AND o2.outfit_id = o.outfit_id
           AND o2.user_id = o.user_id
           AND o2.created_at > o.created_at
      )
    ))::int AS redone_tryons
  FROM ai_outputs o
  LEFT JOIN ai_runs r ON r.id = o.run_id
  WHERE o.kind = 'tryon_image'
  GROUP BY
    date_trunc('week', o.created_at)::date, r.model, r.prompt_version, o.job, r.trigger, o.user_id,
    o.source, o.occasion, o.weather, o.category, o.layer, o.brand, o.price_band, o.recommendation, o.check_flags
)
SELECT
  COALESCE(tr.week, to2.week) AS week,
  COALESCE(tr.model, to2.model) AS model,
  COALESCE(tr.prompt_version, to2.prompt_version) AS prompt_version,
  COALESCE(tr.job, to2.job) AS job,
  COALESCE(tr.trigger, to2.trigger) AS trigger,
  COALESCE(tr.user_id, to2.user_id) AS user_id,
  COALESCE(tr.source, to2.source) AS source,
  to2.occasion, to2.weather, to2.category, to2.layer, to2.brand, to2.price_band, to2.recommendation,
  COALESCE(to2.check_flags, '{}'::text[]) AS check_flags,
  NULL::text AS reason,
  COALESCE(tr.total_runs, 0) AS total_runs,
  COALESCE(tr.failed_runs, 0) AS failed_runs,
  ROUND(COALESCE(tr.failed_runs, 0)::numeric / NULLIF(tr.total_runs, 0), 4) AS failure_rate,
  COALESCE(to2.seen_tryons, 0) AS seen_tryons,
  COALESCE(to2.redone_tryons, 0) AS redone_tryons,
  ROUND(COALESCE(to2.redone_tryons, 0)::numeric / NULLIF(to2.seen_tryons, 0), 4) AS redo_rate
FROM tryon_runs tr
FULL OUTER JOIN tryon_outputs to2
  ON tr.week = to2.week
 AND tr.model = to2.model
 AND tr.prompt_version = to2.prompt_version
 AND tr.job = to2.job
 AND tr.trigger = to2.trigger
 AND tr.user_id = to2.user_id;

-- =============================================================================
-- 6. Cost Guardrail (all features, including thinking tokens)
-- =============================================================================
CREATE OR REPLACE VIEW v_metric_cost_guardrail AS
WITH output_flags AS (
  SELECT
    o.run_id,
    o.source,
    o.occasion,
    o.weather,
    o.category,
    o.layer,
    o.brand,
    o.price_band,
    o.recommendation,
    o.check_flags,
    COUNT(*)::int AS total_outputs,
    COUNT(*) FILTER (WHERE
      NOT EXISTS (
        SELECT 1 FROM feedback_events fe
         WHERE fe.output_id = o.id
           AND fe.event IN ('rejected', 'redo', 'edited')
      )
      AND NOT (
        o.kind = 'tryon_image'
        AND EXISTS (
          SELECT 1 FROM ai_outputs o2
           WHERE o2.kind = 'tryon_image'
             AND o2.outfit_id = o.outfit_id
             AND o2.user_id = o.user_id
             AND o2.created_at > o.created_at
        )
      )
    )::int AS accepted_outputs
  FROM ai_outputs o
  GROUP BY
    o.run_id, o.source, o.occasion, o.weather, o.category, o.layer,
    o.brand, o.price_band, o.recommendation, o.check_flags
)
SELECT
  date_trunc('week', r.created_at)::date AS week,
  r.model,
  r.prompt_version,
  r.job,
  r.trigger,
  r.user_id,
  ofg.source,
  ofg.occasion,
  ofg.weather,
  ofg.category,
  ofg.layer,
  ofg.brand,
  ofg.price_band,
  ofg.recommendation,
  COALESCE(ofg.check_flags, '{}'::text[]) AS check_flags,
  NULL::text AS reason,
  COUNT(DISTINCT r.id)::int AS run_count,
  SUM(r.input_tokens)::int AS input_tokens,
  SUM(r.output_tokens)::int AS output_tokens,
  SUM(r.thinking_tokens)::int AS thinking_tokens,
  ROUND(SUM(r.cost_usd)::numeric, 6) AS total_cost_usd,
  ROUND(SUM(r.cost_usd)::numeric / NULLIF(COUNT(DISTINCT r.id), 0), 6) AS cost_per_run,
  COALESCE(SUM(ofg.accepted_outputs), 0)::int AS accepted_outputs,
  ROUND(SUM(r.cost_usd)::numeric / NULLIF(COALESCE(SUM(ofg.accepted_outputs), 0), 0), 6) AS cost_per_accepted_output
FROM ai_runs r
LEFT JOIN output_flags ofg ON ofg.run_id = r.id
GROUP BY
  date_trunc('week', r.created_at)::date, r.model, r.prompt_version, r.job, r.trigger, r.user_id,
  ofg.source, ofg.occasion, ofg.weather, ofg.category, ofg.layer,
  ofg.brand, ofg.price_band, ofg.recommendation, COALESCE(ofg.check_flags, '{}'::text[]);
