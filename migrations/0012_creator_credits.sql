-- Existing purchases are still worth one export. A pack is a single Stripe
-- payment and a single revocable entitlement with capacity for three uses.
ALTER TABLE remix_export_credits ADD COLUMN credits INTEGER NOT NULL DEFAULT 1 CHECK (credits IN (1,3));
ALTER TABLE remix_wav_exports ADD COLUMN format TEXT NOT NULL DEFAULT 'wav' CHECK (format IN ('wav','mp3'));
ALTER TABLE remix_presets ADD COLUMN bass INTEGER NOT NULL DEFAULT 0 CHECK (bass BETWEEN -12 AND 12);
-- NULL on historical presets preserves their original per-style pitch behavior.
ALTER TABLE remix_presets ADD COLUMN keep_pitch INTEGER CHECK (keep_pitch IN (0,1));
