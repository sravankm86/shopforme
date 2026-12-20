-- Safe migration: retire Insulation layer / role (fold any legacy rows to Warm / warm)
-- Run this against Neon Postgres before dropping enum values (optional; app already hides Insulation).

BEGIN;

UPDATE items
   SET layer = 'Warm',
       updated_at = NOW()
 WHERE layer = 'Insulation';

UPDATE insights
   SET layer = 'Warm',
       updated_at = NOW()
 WHERE layer = 'Insulation';

-- Merge any duplicate (outfit_id, item_id) before converting role -> 'warm'
DELETE FROM outfit_items oi
 WHERE oi.role = 'insulation'
   AND EXISTS (
     SELECT 1
       FROM outfit_items existing
      WHERE existing.outfit_id = oi.outfit_id
        AND existing.item_id = oi.item_id
        AND existing.role = 'warm'
   );

UPDATE outfit_items
   SET role = 'warm'
 WHERE role = 'insulation';

COMMIT;
