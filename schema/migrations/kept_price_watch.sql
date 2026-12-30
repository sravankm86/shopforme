-- Dec 30: daily price watch on kept Shop items. Additive: one new column, filled for items already kept.
ALTER TABLE items ADD COLUMN IF NOT EXISTS kept_price_cents INTEGER CHECK (kept_price_cents IS NULL OR kept_price_cents >= 0);
UPDATE items SET kept_price_cents = price_cents
 WHERE stage = 'watchlist' AND decision = 'Liked' AND kept_price_cents IS NULL AND price_cents IS NOT NULL;
