-- A verified one-time payment grants exactly one WAV credit; no subscription.
CREATE TABLE IF NOT EXISTS remix_export_credits (
 session_id TEXT PRIMARY KEY,
 google_sub TEXT NOT NULL REFERENCES google_users(google_sub),
 payment_intent TEXT NOT NULL UNIQUE,
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)),
 created_at INTEGER NOT NULL
);
ALTER TABLE remix_wav_exports ADD COLUMN credit_session TEXT REFERENCES remix_export_credits(session_id);
CREATE INDEX IF NOT EXISTS remix_credit_user ON remix_export_credits(google_sub,revoked);
CREATE INDEX IF NOT EXISTS remix_wav_credit ON remix_wav_exports(credit_session,state);
