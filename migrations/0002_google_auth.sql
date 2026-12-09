CREATE TABLE IF NOT EXISTS google_users (
  google_sub TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS google_sessions (
  token_hash TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL REFERENCES google_users(google_sub) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS google_sessions_expiry ON google_sessions(expires_at);
