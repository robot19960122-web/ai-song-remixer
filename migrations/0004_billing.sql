CREATE TABLE remix_billing_accounts (
  google_sub TEXT PRIMARY KEY REFERENCES google_users(google_sub),
  customer_id TEXT NOT NULL UNIQUE,
  subscription_id TEXT UNIQUE,
  subscription_created INTEGER NOT NULL DEFAULT 0,
  plan TEXT CHECK (plan IN ('plus', 'studio')),
  cycle_anchor INTEGER NOT NULL DEFAULT 0,
  paid_until INTEGER NOT NULL DEFAULT 0,
  ever_paid INTEGER NOT NULL DEFAULT 0,
  eligible INTEGER NOT NULL DEFAULT 0 CHECK (eligible IN (0, 1)),
  risk_hold INTEGER NOT NULL DEFAULT 0 CHECK (risk_hold IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE remix_checkout (
  google_sub TEXT PRIMARY KEY REFERENCES remix_billing_accounts(google_sub),
  attempt TEXT NOT NULL UNIQUE,
  choice TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  stripe_id TEXT UNIQUE
);

CREATE TABLE remix_stripe_events (
  event_id TEXT PRIMARY KEY,
  processed_at INTEGER NOT NULL
);

CREATE TABLE remix_wav_exports (
  export_id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL REFERENCES remix_billing_accounts(google_sub),
  window_start INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('reserved', 'committed', 'released'))
);
CREATE INDEX remix_wav_usage ON remix_wav_exports(google_sub, window_start, state, expires_at);

CREATE TABLE remix_presets (
  google_sub TEXT NOT NULL REFERENCES remix_billing_accounts(google_sub),
  name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('punch', 'warm', 'clear')),
  tempo INTEGER NOT NULL CHECK (tempo BETWEEN 50 AND 200),
  dynamics INTEGER NOT NULL CHECK (dynamics BETWEEN 0 AND 100),
  PRIMARY KEY (google_sub, name)
);
