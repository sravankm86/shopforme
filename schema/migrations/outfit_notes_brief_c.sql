-- Apply before deploying Brief C. Additive, transaction-safe, rerunnable.
-- Preserve legacy notes on live outfits. Rejected records' historic reasons stay untouched.
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'outfits' AND column_name = 'notes') THEN
    ALTER TABLE outfits ADD COLUMN notes TEXT NOT NULL DEFAULT '';
    UPDATE outfits SET notes = reject_reason, reject_reason = '' WHERE NOT is_rejected AND reject_reason <> '';
  END IF;
END $$;
COMMIT;
