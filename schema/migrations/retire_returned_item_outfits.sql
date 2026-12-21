-- =============================================================================
-- Retire all outfits linked to any Returned item and ensure v_outfits_classified
-- never treats broken outfits (archived/rejected/non-Kept items) as is_live.
-- Idempotent & safe to re-run.
-- =============================================================================

BEGIN;

-- Backfill: retire & unlock any outfit that contains a Returned item
UPDATE outfits o
   SET is_retired = true,
       is_locked = false,
       updated_at = NOW()
 WHERE (NOT o.is_retired OR o.is_locked)
   AND EXISTS (
     SELECT 1
       FROM outfit_items oi
       JOIN items i ON i.id = oi.item_id
      WHERE oi.outfit_id = o.id
        AND i.status = 'Returned'
   );

CREATE OR REPLACE VIEW v_outfits_classified AS
SELECT
  o.*,
  EXISTS (
    SELECT 1 FROM outfit_items oi
    JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id AND i.stage = 'watchlist'
  ) AS is_tentative,
  EXISTS (
    SELECT 1 FROM outfit_items oi
    JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id
      AND (i.stage = 'archived' OR i.is_rejected OR i.status NOT IN ('Kept', 'Unconfirmed'))
  ) AS is_broken,
  (
    NOT o.is_rejected
    AND NOT o.is_retired
    AND NOT EXISTS (
      SELECT 1 FROM outfit_items oi
      JOIN items i ON i.id = oi.item_id
      WHERE oi.outfit_id = o.id AND i.stage = 'watchlist'
    )
    AND NOT EXISTS (
      SELECT 1 FROM outfit_items oi
      JOIN items i ON i.id = oi.item_id
      WHERE oi.outfit_id = o.id
        AND (i.stage = 'archived' OR i.is_rejected OR i.status NOT IN ('Kept', 'Unconfirmed'))
    )
  ) AS is_live
FROM outfits o;

COMMIT;
