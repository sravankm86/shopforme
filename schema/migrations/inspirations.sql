-- schema/migrations/inspirations.sql
-- Dec 26: Settings > Inspirations (photos of outfits he loves, tagged with occasions).
-- Additive only. Run the first statement on its own: Postgres won't use a new enum value
-- in the same transaction that adds it.

ALTER TYPE media_entity_type ADD VALUE IF NOT EXISTS 'inspiration';

CREATE TABLE IF NOT EXISTS inspirations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_ids uuid[] NOT NULL DEFAULT '{}',
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inspirations_user
  ON inspirations (household_id, user_id, created_at DESC);

-- The two "How the stylist picks" switches live in users.profile (no new column):
--   profile.stylist = { "preferUnused": boolean, "suggestToBuy": boolean }, both off when missing.
