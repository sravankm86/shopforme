-- =============================================================================
-- Eval loop for the Stylist redesign (Dec 21)
-- Find items picks now land in Shop as New; the person decides Keep / Hide / To wardrobe.
-- Adds keep, hide and moved-to-wardrobe counts to v_metric_discover_shopping (new columns
-- at the end, existing columns unchanged). The watchlist Buy / No buy view stays in place,
-- unused (retired). Safe and idempotent.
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
    -- Latest decision wins, so Undo ('cleared') and a change of mind count once; To wardrobe always counts as kept.
    (
      EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'bought')
      OR (SELECT fe.event FROM feedback_events fe
           WHERE fe.output_id = o.id AND fe.event IN ('liked', 'passed', 'cleared')
           ORDER BY fe.created_at DESC LIMIT 1) = 'liked'
    ) AS is_kept,
    (
      NOT EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'bought')
      AND (SELECT fe.event FROM feedback_events fe
            WHERE fe.output_id = o.id AND fe.event IN ('liked', 'passed', 'cleared')
            ORDER BY fe.created_at DESC LIMIT 1) = 'passed'
    ) AS is_hidden,
    EXISTS (SELECT 1 FROM feedback_events fe WHERE fe.output_id = o.id AND fe.event = 'bought') AS is_moved,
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
  ) AS save_rate,
  -- Redesign (Dec 21): every pick lands in Shop as New, so "saved" no longer measures quality.
  -- The human signal is Keep (liked, or bought), Hide (passed) and To wardrobe (bought).
  COUNT(*) FILTER (WHERE is_seen AND is_kept)::int AS kept_seen_picks,
  COUNT(*) FILTER (WHERE is_seen AND is_hidden)::int AS hidden_seen_picks,
  COUNT(*) FILTER (WHERE is_moved)::int AS moved_to_wardrobe_picks,
  ROUND(
    COUNT(*) FILTER (WHERE is_seen AND is_kept)::numeric
    / NULLIF(COUNT(*) FILTER (WHERE is_seen), 0),
    4
  ) AS keep_rate,
  ROUND(
    COUNT(*) FILTER (WHERE is_seen AND is_hidden)::numeric
    / NULLIF(COUNT(*) FILTER (WHERE is_seen), 0),
    4
  ) AS hide_rate
FROM pick_state
GROUP BY
  week, model, prompt_version, job, trigger, user_id, source,
  occasion, weather, category, layer, brand, price_band, recommendation,
  check_flags, reason;
