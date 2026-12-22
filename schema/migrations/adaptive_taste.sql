-- schema/migrations/adaptive_taste.sql
-- Adaptive taste profile for Generate outfits:
--   1. items.style_tags (deterministic + Flash-Lite style attributes)
--   2. policies.scope ('styling' | 'shopping' | 'tryon' | 'app')
--   3. feedback_events.learnable ('full' | 'finicky')
--   4. learned_taste table (decayed Beta posterior per feature)

ALTER TABLE items
  ADD COLUMN IF NOT EXISTS style_tags jsonb;

ALTER TABLE policies
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'styling';

ALTER TABLE policies
  DROP CONSTRAINT IF EXISTS policies_scope_check;

ALTER TABLE policies
  ADD CONSTRAINT policies_scope_check
  CHECK (scope IN ('styling', 'shopping', 'tryon', 'app'));

ALTER TABLE feedback_events
  ADD COLUMN IF NOT EXISTS learnable text;

ALTER TABLE feedback_events
  DROP CONSTRAINT IF EXISTS feedback_events_learnable_check;

ALTER TABLE feedback_events
  ADD CONSTRAINT feedback_events_learnable_check
  CHECK (learnable IS NULL OR learnable IN ('full', 'finicky'));

CREATE TABLE IF NOT EXISTS learned_taste (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  statement text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('+', '-')),
  alpha double precision NOT NULL DEFAULT 1,
  beta double precision NOT NULL DEFAULT 1,
  n_eff double precision NOT NULL DEFAULT 0,
  confidence double precision NOT NULL DEFAULT 0,
  low_confidence boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fading', 'expired')),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  override text NOT NULL DEFAULT 'none' CHECK (override IN ('none', 'confirmed', 'rejected')),
  override_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_learned_taste_user_feature
  ON learned_taste (household_id, user_id, feature_key);

CREATE INDEX IF NOT EXISTS idx_learned_taste_user_status
  ON learned_taste (household_id, user_id, status);

ALTER TABLE learned_taste ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_learned_taste_household ON learned_taste;
CREATE POLICY rls_learned_taste_household ON learned_taste
  USING (household_id = current_setting('app.household_id', true)::uuid)
  WITH CHECK (household_id = current_setting('app.household_id', true)::uuid);
