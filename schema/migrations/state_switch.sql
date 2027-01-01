-- schema/migrations/state_switch.sql
-- Audit step 3, clean-up part 1 (Jan 1, his "Build the clean-up"). Run once, BEFORE the merge. Safe either way:
-- the app that is live now and the new app both keep working after it.
--
-- From this pull request the app writes items.state and outfits.state itself and never touches the older fields.
-- The sync triggers from item_outfit_state.sql used to rebuild the state from the older fields on every save, which
-- would undo the new app's writes. Here they rebuild it only when an older field actually changes, which only the app
-- that is live now does. So both versions agree while the new one deploys. Nothing is dropped here.

BEGIN;

CREATE OR REPLACE FUNCTION item_state_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- The new app inserts with the older fields at their defaults and sets the state itself.
    IF NEW.stage = 'owned' AND NEW.status = 'Kept' AND NEW.decision IS NULL AND NOT NEW.is_rejected THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.stage IS NOT DISTINCT FROM OLD.stage AND NEW.status IS NOT DISTINCT FROM OLD.status
    AND NEW.decision IS NOT DISTINCT FROM OLD.decision AND NEW.is_rejected IS NOT DISTINCT FROM OLD.is_rejected THEN
    RETURN NEW;
  END IF;
  IF NEW.is_rejected OR NEW.decision = 'Passed' OR NEW.stage = 'archived'
     OR NEW.status IN ('Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style') THEN
    NEW.state := 'removed';
    NEW.state_reason := CASE
      WHEN NEW.status IN ('Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style') THEN NEW.status::text
      WHEN NEW.is_rejected OR NEW.decision = 'Passed' THEN 'Hidden'
      ELSE '' END;
  ELSIF NEW.stage = 'watchlist' THEN
    NEW.state := CASE WHEN NEW.status = 'Unconfirmed' THEN 'found' WHEN NEW.decision = 'Liked' THEN 'kept' ELSE 'new' END;
    NEW.state_reason := '';
  ELSE
    NEW.state := 'owned';
    NEW.state_reason := '';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION outfit_state_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (NEW.is_locked OR NEW.is_rejected OR NEW.is_retired) THEN RETURN NEW; END IF;
  ELSIF NEW.is_locked IS NOT DISTINCT FROM OLD.is_locked AND NEW.is_rejected IS NOT DISTINCT FROM OLD.is_rejected
    AND NEW.is_retired IS NOT DISTINCT FROM OLD.is_retired THEN
    RETURN NEW;
  END IF;
  NEW.state := CASE WHEN NEW.is_rejected OR NEW.is_retired THEN 'hidden' WHEN NEW.is_locked THEN 'kept' ELSE 'new' END;
  NEW.hidden_by := CASE WHEN NEW.is_rejected THEN 'you' WHEN NEW.is_retired THEN 'app' ELSE NULL END;
  RETURN NEW;
END $$;

-- The outfit rejection-rate metric skipped looks made for a Shop item he later hid; it reads the state now.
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
      AND anchor.state = 'removed' AND anchor.state_reason = 'Hidden'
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

COMMIT;
