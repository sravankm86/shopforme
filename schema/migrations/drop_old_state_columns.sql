-- schema/migrations/drop_old_state_columns.sql
-- Audit step 3, clean-up part 2 (Jan 1, his "Build the clean-up"). DESTRUCTIVE: run only on his OK, AFTER the merge
-- is live, and only after the backup below.
--
-- BACKUP FIRST: in the Neon console, open the project, then Branches > New branch, from the main branch, at the
-- current point in time, named before-cleanup-jan1. That branch is a full copy of the database; nothing here can be
-- undone without it. Keep it until the app has run a few days on the clean schema.
--
-- What goes (audit findings 6, 7, 8, 9, 10 and 15). Nothing the app reads:
--   items:        stage, status, decision, is_rejected, was_watchlisted, decided_on (replaced by state, state_reason),
--                 collage_crop, airtable_wardrobe_id, airtable_watchlist_id
--   outfits:      is_locked, is_rejected, is_retired (replaced by state, hidden_by), airtable_id
--   scenarios:    kind, start_date, end_date, location, maps_to_id, airtable_id
--   households:   airtable_base_id
--   users:        ai_compare_enabled (and tryon_grading_enabled, its older name), airtable_id
--   policies:     supersedes_policy_id, airtable_id
--   activity_log: model_name, input_tokens, output_tokens (ai_runs keeps tokens and cost), airtable_id
--   media_assets: thumbnail_url, airtable_attachment_id
--   tables:       tryon_grading_sets, eval_results, eval_sync_reports, job_rollout_configs
--   views:        v_metric_watchlist_judge, v_metric_outfit_compare
--   the sync triggers and their functions, the old enum types, the stylist switches kept in users.profile
-- And the 9 rules the removed weekly eval job proposed are marked retired (not deleted; Settings > Rules can restore).

BEGIN;

DROP TRIGGER IF EXISTS items_state_sync ON items;
DROP TRIGGER IF EXISTS outfits_state_sync ON outfits;
DROP FUNCTION IF EXISTS item_state_sync();
DROP FUNCTION IF EXISTS outfit_state_sync();

-- The outfit list view lists outfits.* when it is made, so it is made again below without the dropped columns.
DROP VIEW IF EXISTS v_outfits_classified;
DROP VIEW IF EXISTS v_metric_watchlist_judge;
DROP VIEW IF EXISTS v_metric_outfit_compare;

ALTER TABLE items
  DROP COLUMN IF EXISTS stage,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS decision,
  DROP COLUMN IF EXISTS is_rejected,
  DROP COLUMN IF EXISTS was_watchlisted,
  DROP COLUMN IF EXISTS decided_on,
  DROP COLUMN IF EXISTS collage_crop,
  DROP COLUMN IF EXISTS airtable_wardrobe_id,
  DROP COLUMN IF EXISTS airtable_watchlist_id;

ALTER TABLE outfits
  DROP COLUMN IF EXISTS is_locked,
  DROP COLUMN IF EXISTS is_rejected,
  DROP COLUMN IF EXISTS is_retired,
  DROP COLUMN IF EXISTS airtable_id;

ALTER TABLE scenarios
  DROP COLUMN IF EXISTS kind,
  DROP COLUMN IF EXISTS start_date,
  DROP COLUMN IF EXISTS end_date,
  DROP COLUMN IF EXISTS location,
  DROP COLUMN IF EXISTS maps_to_id,
  DROP COLUMN IF EXISTS airtable_id;

ALTER TABLE households DROP COLUMN IF EXISTS airtable_base_id;

ALTER TABLE users
  DROP COLUMN IF EXISTS ai_compare_enabled,
  DROP COLUMN IF EXISTS tryon_grading_enabled,
  DROP COLUMN IF EXISTS airtable_id;

ALTER TABLE policies
  DROP COLUMN IF EXISTS supersedes_policy_id,
  DROP COLUMN IF EXISTS airtable_id;

ALTER TABLE activity_log
  DROP COLUMN IF EXISTS model_name,
  DROP COLUMN IF EXISTS input_tokens,
  DROP COLUMN IF EXISTS output_tokens,
  DROP COLUMN IF EXISTS airtable_id;

ALTER TABLE media_assets
  DROP COLUMN IF EXISTS thumbnail_url,
  DROP COLUMN IF EXISTS airtable_attachment_id;

DROP TABLE IF EXISTS tryon_grading_sets;
DROP TABLE IF EXISTS eval_results;
DROP TABLE IF EXISTS eval_sync_reports;
DROP TABLE IF EXISTS job_rollout_configs;

DROP TYPE IF EXISTS item_stage;
DROP TYPE IF EXISTS piece_status;
DROP TYPE IF EXISTS watchlist_decision;
DROP TYPE IF EXISTS scenario_kind;

-- The Dec 26 stylist switches (removed Dec 27) still sit in each profile.
UPDATE users SET profile = profile - 'stylist' WHERE profile ? 'stylist';

-- Rules the removed weekly eval job proposed. Retired, so they can be restored from Settings > Rules.
UPDATE policies SET status = 'retired', updated_at = now() WHERE status = 'proposed';

CREATE VIEW v_outfits_classified AS
SELECT
  o.*,
  EXISTS (
    SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id AND i.state IN ('new', 'kept', 'found')
  ) AS is_tentative,
  EXISTS (
    SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id AND i.state = 'removed'
  ) AS is_broken,
  (
    o.state <> 'hidden'
    AND NOT EXISTS (
      SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
      WHERE oi.outfit_id = o.id AND i.state <> 'owned'
    )
  ) AS is_live
FROM outfits o;

COMMIT;

-- Check afterwards: the app loads, and these return no rows.
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name IN ('items', 'outfits') AND column_name IN ('stage', 'status', 'decision', 'is_rejected', 'is_locked', 'is_retired');
