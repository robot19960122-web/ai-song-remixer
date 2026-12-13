CREATE TABLE remix_history (
  google_sub TEXT NOT NULL REFERENCES google_users(google_sub) ON DELETE CASCADE,
  operation_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('prepared', 'failed')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (google_sub, operation_id)
);
CREATE INDEX remix_history_recent ON remix_history(google_sub, created_at DESC, operation_id DESC);
CREATE INDEX remix_wav_recent ON remix_wav_exports(google_sub, expires_at DESC);
