CREATE TABLE IF NOT EXISTS google_used_nonces (
  nonce_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS google_used_nonces_expiry ON google_used_nonces(expires_at);
