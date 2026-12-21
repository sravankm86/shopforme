-- Forward-only destructive migration: drop retired gaps/insights tables,
-- watchlist verdict view, and items.recommendation / items.reason columns.
-- Run ONLY after Brief A (UI redesign) is deployed and old UI traffic stops.

BEGIN;

-- 1. Drop retired watchlist verdict metric view
DROP VIEW IF EXISTS v_metric_watchlist_judge;

-- 2. Drop insights foreign key column on activity_log
ALTER TABLE activity_log
  DROP COLUMN IF EXISTS insight_id;

-- 3. Drop insights tables and enum
DROP INDEX IF EXISTS idx_insights_user_open;
DROP TABLE IF EXISTS insight_resolvers;
DROP TABLE IF EXISTS insights;
DROP TYPE IF EXISTS insight_status;

-- 4. Drop retired AI verdict column on items and its enum.
--    Keep items.reason (used since Brief D / #39 for zero-outfit messages on watched items).
ALTER TABLE items
  DROP COLUMN IF EXISTS recommendation;

DROP TYPE IF EXISTS watchlist_recommendation;

COMMIT;
