-- HuhPerks schema v1. All timestamps are integer milliseconds since epoch (UTC).
-- Every merchant-owned row carries tenant_id; every lookup filters by it.

CREATE TABLE tenants (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  country       TEXT NOT NULL DEFAULT 'IE' CHECK (country IN ('IE')),
  language      TEXT NOT NULL DEFAULT 'en-IE',
  currency      TEXT NOT NULL DEFAULT 'EUR',
  timezone      TEXT NOT NULL DEFAULT 'Europe/Dublin',
  created_at    INTEGER NOT NULL,
  deleted_at    INTEGER
);

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,          -- lower-cased
  password_hash TEXT NOT NULL,                 -- pbkdf2-sha256$iter$salt$hash
  display_name  TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  disabled_at   INTEGER
);

CREATE TABLE locations (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  name          TEXT NOT NULL,
  address       TEXT,
  created_at    INTEGER NOT NULL,
  archived_at   INTEGER,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_locations_tenant ON locations(tenant_id);

CREATE TABLE tenant_users (
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  role          TEXT NOT NULL CHECK (role IN ('owner','staff')),
  location_id   TEXT,                           -- staff may be pinned to one location
  created_at    INTEGER NOT NULL,
  revoked_at    INTEGER,
  PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX idx_tenant_users_user ON tenant_users(user_id);

CREATE TABLE sessions (
  id_hash       TEXT PRIMARY KEY,               -- sha256 of the cookie token; raw token never stored
  user_id       TEXT NOT NULL REFERENCES users(id),
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE invites (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  token_hash    TEXT NOT NULL UNIQUE,
  role          TEXT NOT NULL CHECK (role IN ('staff')),
  location_id   TEXT,
  label         TEXT,                           -- e.g. "Saturday chair" (no PII required)
  created_by    TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  accepted_at   INTEGER,
  accepted_by   TEXT,
  revoked_at    INTEGER
);
CREATE INDEX idx_invites_tenant ON invites(tenant_id);

CREATE TABLE assets (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  sha256        TEXT NOT NULL,
  mime          TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  size          INTEGER NOT NULL CHECK (size > 0 AND size <= 262144),
  width         INTEGER,
  height        INTEGER,
  bytes         BLOB NOT NULL,
  created_at    INTEGER NOT NULL,
  UNIQUE (tenant_id, sha256)
);

CREATE TABLE programs (
  id                  TEXT PRIMARY KEY,
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  join_code           TEXT NOT NULL UNIQUE,     -- opaque id printed in the counter QR (join only)
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','test','live','paused')),
  current_revision_id TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_programs_tenant ON programs(tenant_id);

CREATE TABLE program_revisions (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  program_id      TEXT NOT NULL REFERENCES programs(id),
  revision        INTEGER NOT NULL,
  template        TEXT NOT NULL CHECK (template IN ('barber','cafe','beauty')),
  shop_name       TEXT NOT NULL,
  accent          TEXT NOT NULL,                -- #RRGGBB
  stamp_icon      TEXT NOT NULL,                -- scissors | cup | mark | ...
  stamps_required INTEGER NOT NULL CHECK (stamps_required BETWEEN 3 AND 20),
  reward_text     TEXT NOT NULL,
  reward_terms    TEXT NOT NULL,
  booking_url     TEXT,
  logo_asset_id   TEXT,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  UNIQUE (program_id, revision)
);

CREATE TABLE members (
  id                    TEXT PRIMARY KEY,
  tenant_id             TEXT NOT NULL REFERENCES tenants(id),
  program_id            TEXT NOT NULL REFERENCES programs(id),
  member_code           TEXT NOT NULL UNIQUE,   -- opaque code in the Wallet barcode; staff lookup only
  link_token_hash       TEXT NOT NULL UNIQUE,   -- sha256 of the customer's private card token. The browser
                                                --   generates the token before joining, so a retried join
                                                --   finds the same member instead of creating a duplicate.
  stamps                INTEGER NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  version               INTEGER NOT NULL DEFAULT 0,
  wallet_synced_version INTEGER NOT NULL DEFAULT -1,
  wallet_lock_until     INTEGER NOT NULL DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deleted')),
  created_at            INTEGER NOT NULL,
  deleted_at            INTEGER,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_members_tenant ON members(tenant_id, program_id);

CREATE TABLE wallet_refs (
  member_id     TEXT PRIMARY KEY REFERENCES members(id),
  tenant_id     TEXT NOT NULL,
  provider      TEXT NOT NULL CHECK (provider IN ('mock','google','apple')),
  class_id      TEXT NOT NULL,
  object_id     TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL,
  saved_at      INTEGER
);

CREATE TABLE wallet_classes (
  program_id    TEXT NOT NULL,
  provider      TEXT NOT NULL,
  tenant_id     TEXT NOT NULL,
  class_id      TEXT NOT NULL,
  revision_id   TEXT NOT NULL,
  verified_at   INTEGER,
  last_error    TEXT,
  PRIMARY KEY (program_id, provider)
);

-- Paid-visit ledger. One row per (tenant, location, checkout_ref): a duplicate checkout never adds a stamp.
CREATE TABLE visits (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  location_id     TEXT NOT NULL,
  member_id       TEXT NOT NULL,
  checkout_ref    TEXT NOT NULL,
  staff_user_id   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','reversed')),
  member_version  INTEGER NOT NULL,             -- member.version after this visit
  created_at      INTEGER NOT NULL,
  reversed_at     INTEGER,
  reversed_by     TEXT,
  reversal_reason TEXT,
  reversal_id     TEXT UNIQUE,                  -- set by the batch that reversed it (exactly-once marker)
  UNIQUE (tenant_id, location_id, checkout_ref),
  FOREIGN KEY (tenant_id, member_id) REFERENCES members(tenant_id, id)
);
CREATE INDEX idx_visits_member ON visits(tenant_id, member_id);
CREATE INDEX idx_visits_created ON visits(tenant_id, created_at);

CREATE TABLE redemptions (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  location_id     TEXT NOT NULL,
  member_id       TEXT NOT NULL,
  redemption_ref  TEXT NOT NULL,
  stamps_used     INTEGER NOT NULL,
  reward_text     TEXT NOT NULL,
  staff_user_id   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'redeemed' CHECK (status IN ('redeemed','reversed')),
  member_version  INTEGER NOT NULL,
  created_at      INTEGER NOT NULL,
  reversed_at     INTEGER,
  reversed_by     TEXT,
  reversal_id     TEXT UNIQUE,
  UNIQUE (tenant_id, redemption_ref),
  FOREIGN KEY (tenant_id, member_id) REFERENCES members(tenant_id, id)
);
CREATE INDEX idx_redemptions_member ON redemptions(tenant_id, member_id);

-- Provider outbox: written in the same D1 batch as the ledger change.
CREATE TABLE outbox (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  member_id       TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('wallet_sync')),
  target_version  INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','superseded','dead')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  last_error      TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX idx_outbox_due ON outbox(status, next_attempt_at);
CREATE INDEX idx_outbox_member ON outbox(member_id, status);

CREATE TABLE audit_events (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  actor_user_id TEXT,                           -- NULL for customer/system actions
  actor_role    TEXT NOT NULL,                  -- owner | staff | customer | system
  action        TEXT NOT NULL,
  subject_type  TEXT NOT NULL,
  subject_id    TEXT NOT NULL,
  detail_json   TEXT NOT NULL DEFAULT '{}',     -- never tokens or member links
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_audit_tenant ON audit_events(tenant_id, created_at);

-- Booking-link opens from the customer card. NOT verified bookings and NOT revenue.
CREATE TABLE booking_clicks (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  program_id    TEXT NOT NULL,
  member_id     TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_booking_clicks_tenant ON booking_clicks(tenant_id, created_at);

CREATE TABLE idempotency_keys (
  scope         TEXT NOT NULL,                  -- e.g. user:<id> or join:<program>
  idem_key      TEXT NOT NULL,
  request_hash  TEXT NOT NULL,
  status_code   INTEGER,                        -- NULL while in flight
  response_body TEXT,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (scope, idem_key)
);

CREATE TABLE rate_limits (
  bucket        TEXT NOT NULL,
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

-- Checkout timing (staff scan -> confirm). Used to measure the <5 s target.
CREATE TABLE checkout_timings (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  visit_id      TEXT NOT NULL,
  ms_scan_to_confirm INTEGER NOT NULL CHECK (ms_scan_to_confirm BETWEEN 0 AND 600000),
  method        TEXT NOT NULL CHECK (method IN ('camera','manual')),
  created_at    INTEGER NOT NULL
);

-- Mock wallet (WALLET_MODE=mock): a server-side stand-in for Google's objects so staging can rehearse the
-- full flow. Clearly labelled "Simulated wallet" everywhere it shows. Never used in google mode.
CREATE TABLE mock_wallet_objects (
  object_id     TEXT PRIMARY KEY,
  class_id      TEXT NOT NULL,
  body_json     TEXT NOT NULL,
  version       INTEGER NOT NULL,
  state         TEXT NOT NULL DEFAULT 'ACTIVE',
  updated_at    INTEGER NOT NULL
);
CREATE TABLE mock_wallet_classes (
  class_id      TEXT PRIMARY KEY,
  body_json     TEXT NOT NULL,
  updated_at    INTEGER NOT NULL
);
-- Fault injection for the mock wallet only (non-production): the next N provider calls fail with 503.
CREATE TABLE mock_wallet_faults (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  remaining     INTEGER NOT NULL DEFAULT 0
);
INSERT INTO mock_wallet_faults (id, remaining) VALUES (1, 0);
