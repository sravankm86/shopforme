-- schema/migrations/item_outfit_state.sql
-- Audit step 3, part 2 (Jan 1, his "Write step 3"): one state for each item and each outfit.
--   items.state:        new | kept | owned | found | removed   (items.state_reason: why it was removed)
--   outfits.state:      new | kept | hidden                     (outfits.hidden_by: you | app)
-- Additive only. The new columns are filled from today's fields, and a trigger keeps them in step with the old
-- fields on every insert and update, so both always agree while the app moves over. The old fields are dropped
-- later, only on his OK, after a backup. Run it once, before the merge; running it again changes nothing.
-- The rule is the same as web/src/lib/item-state.ts.

BEGIN;

ALTER TABLE items ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE items ADD COLUMN IF NOT EXISTS state_reason text NOT NULL DEFAULT '';
ALTER TABLE outfits ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE outfits ADD COLUMN IF NOT EXISTS hidden_by text;

CREATE OR REPLACE FUNCTION item_state_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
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
  NEW.state := CASE WHEN NEW.is_rejected OR NEW.is_retired THEN 'hidden' WHEN NEW.is_locked THEN 'kept' ELSE 'new' END;
  NEW.hidden_by := CASE WHEN NEW.is_rejected THEN 'you' WHEN NEW.is_retired THEN 'app' ELSE NULL END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS items_state_sync ON items;
CREATE TRIGGER items_state_sync BEFORE INSERT OR UPDATE ON items FOR EACH ROW EXECUTE FUNCTION item_state_sync();
DROP TRIGGER IF EXISTS outfits_state_sync ON outfits;
CREATE TRIGGER outfits_state_sync BEFORE INSERT OR UPDATE ON outfits FOR EACH ROW EXECUTE FUNCTION outfit_state_sync();

-- Fill every row (the triggers set the values; updated_at is left as it was).
UPDATE items SET state = state;
UPDATE outfits SET state = state;

ALTER TABLE items ALTER COLUMN state SET DEFAULT 'owned', ALTER COLUMN state SET NOT NULL;
ALTER TABLE outfits ALTER COLUMN state SET DEFAULT 'new', ALTER COLUMN state SET NOT NULL;
ALTER TABLE items DROP CONSTRAINT IF EXISTS items_state_check;
ALTER TABLE items ADD CONSTRAINT items_state_check CHECK (state IN ('new', 'kept', 'owned', 'found', 'removed'));
ALTER TABLE outfits DROP CONSTRAINT IF EXISTS outfits_state_check;
ALTER TABLE outfits ADD CONSTRAINT outfits_state_check CHECK (state IN ('new', 'kept', 'hidden') AND (hidden_by IS NULL OR hidden_by IN ('you', 'app')));
CREATE INDEX IF NOT EXISTS idx_items_state ON items (household_id, state);
CREATE INDEX IF NOT EXISTS idx_outfits_state ON outfits (household_id, user_id, state);

-- The outfit list view reads the new states (it lists outfits.* at creation, so it is made again to carry them).
DROP VIEW IF EXISTS v_outfits_classified;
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

-- Check afterwards (counts per state):
-- SELECT state, state_reason, count(*) FROM items GROUP BY 1, 2 ORDER BY 1, 2;
-- SELECT state, hidden_by, count(*) FROM outfits GROUP BY 1, 2 ORDER BY 1, 2;
