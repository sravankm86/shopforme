-- schema/migrations/tryon_grading.sql  (REMOVE WITH TRYON_BLIND_GRADING)
-- Temporary blind grading for comparing two try-on image models.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS tryon_grading_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS tryon_grading_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outfit_id uuid NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  run_id uuid,                 -- the user's Try on run
  candidates jsonb NOT NULL,   -- [{label:'A', outputId, mediaAssetId, runId, modelKey, failed?, error?}]
  status text NOT NULL DEFAULT 'open',  -- 'open' | 'graded' | 'replaced'
  winner_media_asset_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  graded_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_tryon_grading_sets_household_outfit
  ON tryon_grading_sets (household_id, outfit_id, status, created_at DESC);

ALTER TABLE tryon_grading_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_tryon_grading_sets_household ON tryon_grading_sets;
CREATE POLICY rls_tryon_grading_sets_household ON tryon_grading_sets
  USING (household_id = current_setting('app.household_id', true)::uuid)
  WITH CHECK (household_id = current_setting('app.household_id', true)::uuid);

ALTER TABLE feedback_events
  DROP CONSTRAINT IF EXISTS feedback_events_event_check;

ALTER TABLE feedback_events
  ADD CONSTRAINT feedback_events_event_check
  CHECK (event = ANY (ARRAY[
    'seen','edited','rejected','redo','saved','liked','passed','bought','cleared','link_checked','fix_requested','graded'
  ]::text[]));
