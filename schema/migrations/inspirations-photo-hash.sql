-- schema/migrations/inspirations-photo-hash.sql
-- Dec 27 (his words): "Anything uploaded in inspirations should be stored even when is is uploaded as a part of
-- generate flow". Look photos from Add outfits are saved to Inspirations; the same photo is saved once.
-- Additive only: one nullable column (SHA-256 of the photo bytes) and an index. Existing rows keep NULL.

ALTER TABLE inspirations ADD COLUMN IF NOT EXISTS photo_hash text;

CREATE INDEX IF NOT EXISTS idx_inspirations_photo_hash
  ON inspirations (household_id, user_id, photo_hash);
