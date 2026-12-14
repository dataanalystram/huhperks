-- v5 foundations (14 Dec 2026). ADDITIVE ONLY: new tables, new nullable/defaulted columns and triggers.
-- Nothing is dropped or rebuilt, so the v4 Worker keeps working on a database that already has this migration
-- (backward compatible). See docs/data-model-v5.md.

-- ------------------------------------------------------------------ schema version check
-- The Worker refuses to run tenant routes on a database older than SCHEMA_VERSION (src/worker/services/schema.ts)
-- and /healthz reports both numbers. Each later migration bumps this row.
CREATE TABLE IF NOT EXISTS schema_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO schema_meta (key, value, updated_at) VALUES ('schema_version', '12', CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;

-- ------------------------------------------------------------------ D7 service notices
-- 'service' campaigns (terms change, closure, opening hours) go to every saved pass without the marketing consent
-- tick, never carry offers, and are limited to one per 30 days per shop (enforced in the Worker).
ALTER TABLE campaigns ADD COLUMN kind TEXT NOT NULL DEFAULT 'marketing' CHECK (kind IN ('marketing','service'));

-- ------------------------------------------------------------------ domain event log (outbox for integrations)
-- Append-only. One row per business fact (card joined, visit recorded/reversed, reward redeemed/reversed, campaign
-- sent, service notice sent, ...). Written in the SAME transaction as the fact by the triggers below, so the log can
-- never miss or invent an event. Payloads carry PUBLIC ids only (src/shared/ids.ts) and never personal data.
-- `seq` is the cursor for reads and webhook fan-out; `id` (evt_) is the stable public id and idempotency key.
CREATE TABLE domain_events (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,
  id           TEXT NOT NULL UNIQUE,                       -- evt_<32 hex>
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  type         TEXT NOT NULL,                              -- dotted, e.g. visit.recorded
  version      INTEGER NOT NULL DEFAULT 1,                 -- payload schema version for this type
  subject_type TEXT NOT NULL,
  subject_id   TEXT NOT NULL,                              -- public id of the subject
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  occurred_at  INTEGER NOT NULL,
  fanned_out   INTEGER NOT NULL DEFAULT 0                  -- 1 once webhook deliveries were created (cron); only column ever updated
);
CREATE INDEX idx_domain_events_tenant ON domain_events(tenant_id, seq);
CREATE INDEX idx_domain_events_fanout ON domain_events(fanned_out, seq);
CREATE TRIGGER domain_events_no_delete BEFORE DELETE ON domain_events BEGIN SELECT RAISE(ABORT, 'domain_events is append-only'); END;
CREATE TRIGGER domain_events_no_update BEFORE UPDATE ON domain_events
  WHEN NEW.id IS NOT OLD.id OR NEW.tenant_id IS NOT OLD.tenant_id OR NEW.type IS NOT OLD.type OR NEW.version IS NOT OLD.version
    OR NEW.subject_type IS NOT OLD.subject_type OR NEW.subject_id IS NOT OLD.subject_id OR NEW.payload_json IS NOT OLD.payload_json
    OR NEW.occurred_at IS NOT OLD.occurred_at OR NEW.seq IS NOT OLD.seq OR NEW.fanned_out < OLD.fanned_out
BEGIN SELECT RAISE(ABORT, 'domain_events is append-only'); END;

-- Facts -> events (same transaction as the D1 batch that wrote the fact).
CREATE TRIGGER evt_card_joined AFTER INSERT ON members BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'card.joined', 'card', 'crd_' || substr(NEW.id, 5),
          json_object('card', 'crd_' || substr(NEW.id, 5), 'program', 'prg_' || substr(NEW.program_id, 5), 'shop', 'shop_' || substr(NEW.tenant_id, 5)), NEW.created_at);
END;
CREATE TRIGGER evt_card_deleted AFTER UPDATE OF status ON members WHEN NEW.status = 'deleted' AND OLD.status <> 'deleted' BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'card.deleted', 'card', 'crd_' || substr(NEW.id, 5),
          json_object('card', 'crd_' || substr(NEW.id, 5), 'shop', 'shop_' || substr(NEW.tenant_id, 5)), COALESCE(NEW.deleted_at, CAST(unixepoch('subsec') * 1000 AS INTEGER)));
END;
CREATE TRIGGER evt_visit_recorded AFTER INSERT ON visits BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'visit.recorded', 'visit', 'vis_' || substr(NEW.id, 5),
          json_object('visit', 'vis_' || substr(NEW.id, 5), 'card', 'crd_' || substr(NEW.member_id, 5), 'location', NEW.location_id,
                      'quantity', NEW.quantity, 'source', NEW.source, 'reason', NEW.reason, 'shop', 'shop_' || substr(NEW.tenant_id, 5)), NEW.created_at);
END;
CREATE TRIGGER evt_visit_reversed AFTER UPDATE OF status ON visits WHEN NEW.status = 'reversed' AND OLD.status = 'recorded' BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'visit.reversed', 'visit', 'vis_' || substr(NEW.id, 5),
          json_object('visit', 'vis_' || substr(NEW.id, 5), 'card', 'crd_' || substr(NEW.member_id, 5), 'shop', 'shop_' || substr(NEW.tenant_id, 5)),
          COALESCE(NEW.reversed_at, CAST(unixepoch('subsec') * 1000 AS INTEGER)));
END;
CREATE TRIGGER evt_reward_redeemed AFTER INSERT ON redemptions BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'reward.redeemed', 'reward', 'rwd_' || substr(NEW.id, 5),
          json_object('reward', 'rwd_' || substr(NEW.id, 5), 'card', 'crd_' || substr(NEW.member_id, 5), 'stampsUsed', NEW.stamps_used, 'shop', 'shop_' || substr(NEW.tenant_id, 5)), NEW.created_at);
END;
CREATE TRIGGER evt_reward_reversed AFTER UPDATE OF status ON redemptions WHEN NEW.status = 'reversed' AND OLD.status = 'redeemed' BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id, 'reward.reversed', 'reward', 'rwd_' || substr(NEW.id, 5),
          json_object('reward', 'rwd_' || substr(NEW.id, 5), 'card', 'crd_' || substr(NEW.member_id, 5), 'shop', 'shop_' || substr(NEW.tenant_id, 5)),
          COALESCE(NEW.reversed_at, CAST(unixepoch('subsec') * 1000 AS INTEGER)));
END;
CREATE TRIGGER evt_campaign_status AFTER UPDATE OF status ON campaigns WHEN NEW.status IN ('scheduled','sent','cancelled') AND OLD.status IS NOT NEW.status BEGIN
  INSERT INTO domain_events (id, tenant_id, type, subject_type, subject_id, payload_json, occurred_at)
  VALUES ('evt_' || lower(hex(randomblob(16))), NEW.tenant_id,
          CASE WHEN NEW.kind = 'service' THEN 'service_notice.' ELSE 'campaign.' END || NEW.status, 'campaign', NEW.id,
          json_object('campaign', NEW.id, 'kind', NEW.kind, 'status', NEW.status, 'shop', 'shop_' || substr(NEW.tenant_id, 5)), NEW.updated_at);
END;

-- ------------------------------------------------------------------ webhooks
-- The signing secret is NOT stored: it is derived on demand as HMAC-SHA-256(WEBHOOK_SIGNING_MASTER, id || ':' || key_version)
-- (a >= 256-bit wrangler secret). The database keeps only SHA-256 of the derived secret (fingerprint, shown as the
-- last 8 hex chars), so a database leak cannot forge signatures. Rotation bumps key_version.
CREATE TABLE webhook_endpoints (
  id            TEXT PRIMARY KEY,                           -- whk_
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  url           TEXT NOT NULL CHECK (url LIKE 'https://%' AND length(url) <= 500),
  description   TEXT NOT NULL DEFAULT '',
  events_json   TEXT NOT NULL DEFAULT '["*"]' CHECK (json_valid(events_json)),
  secret_hash   TEXT NOT NULL,                              -- 'sha256:' || hex
  key_version   INTEGER NOT NULL DEFAULT 1,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_by    TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_webhook_endpoints_tenant ON webhook_endpoints(tenant_id, status);

CREATE TABLE webhook_deliveries (
  id              TEXT PRIMARY KEY,                         -- whd_
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  endpoint_id     TEXT NOT NULL,
  event_id        TEXT NOT NULL,                            -- evt_ (also sent as the receiver's idempotency key)
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivering','succeeded','dead')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  lease_until     INTEGER NOT NULL DEFAULT 0,
  last_status     INTEGER,
  last_error      TEXT,
  created_at      INTEGER NOT NULL,
  delivered_at    INTEGER,
  UNIQUE (endpoint_id, event_id),                           -- idempotent fan-out: one delivery per endpoint per event
  FOREIGN KEY (tenant_id, endpoint_id) REFERENCES webhook_endpoints(tenant_id, id)
);
CREATE INDEX idx_webhook_deliveries_due ON webhook_deliveries(status, next_attempt_at);
CREATE INDEX idx_webhook_deliveries_tenant ON webhook_deliveries(tenant_id, created_at);

-- ------------------------------------------------------------------ connected providers
CREATE TABLE integrations (
  id            TEXT PRIMARY KEY,                           -- int_
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  provider      TEXT NOT NULL,                              -- google_wallet | apple_wallet | webhook | (future: pos, booking)
  status        TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected','disconnected','error')),
  config_json   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_json)),   -- non-secret settings only
  connected_by  TEXT,
  connected_at  INTEGER,
  updated_at    INTEGER NOT NULL,
  UNIQUE (tenant_id, provider)
);

-- ------------------------------------------------------------------ Apple Wallet (OFF behind APPLE_WALLET_ENABLED)
-- One Apple pass per card. serial_number is random (not the member id); the authenticationToken is >= 256 bits,
-- shown only inside the signed pass.json and stored as SHA-256.
CREATE TABLE apple_passes (
  serial_number  TEXT PRIMARY KEY,                          -- apl<32 hex> (alphanumeric, Apple requirement)
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  member_id      TEXT NOT NULL,
  pass_type_id   TEXT NOT NULL,
  auth_token_hash TEXT NOT NULL,                            -- 'sha256:' || hex
  updated_at     INTEGER NOT NULL,                          -- last-modified tag for passesUpdatedSince / If-Modified-Since
  voided         INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  UNIQUE (tenant_id, member_id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES members(tenant_id, id)
);
CREATE TABLE apple_devices (
  tenant_id                 TEXT NOT NULL REFERENCES tenants(id),
  device_library_id         TEXT NOT NULL,
  push_token                TEXT NOT NULL,
  created_at                INTEGER NOT NULL,
  updated_at                INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, device_library_id)
);
CREATE TABLE apple_registrations (
  tenant_id          TEXT NOT NULL REFERENCES tenants(id),
  device_library_id  TEXT NOT NULL,
  pass_type_id       TEXT NOT NULL,
  serial_number      TEXT NOT NULL REFERENCES apple_passes(serial_number),
  created_at         INTEGER NOT NULL,
  PRIMARY KEY (device_library_id, pass_type_id, serial_number),
  FOREIGN KEY (tenant_id, device_library_id) REFERENCES apple_devices(tenant_id, device_library_id)
);
CREATE INDEX idx_apple_registrations_serial ON apple_registrations(tenant_id, serial_number);

-- ------------------------------------------------------------------ own-photo uploads (D5: EU D1, free tier)
-- Images are resized/compressed in the browser, validated on the server (magic bytes, <= 200 KB, dimensions capped)
-- and stored as BLOB chunks (each row well under D1's 1 MB row limit). Served only by the tenant-scoped route.
CREATE TABLE media (
  id           TEXT PRIMARY KEY,                            -- med_
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),        -- the shop (shop_id in the brief)
  sha256       TEXT NOT NULL,
  mime         TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  byte_length  INTEGER NOT NULL CHECK (byte_length > 0 AND byte_length <= 204800),
  width        INTEGER NOT NULL CHECK (width BETWEEN 16 AND 2048),
  height       INTEGER NOT NULL CHECK (height BETWEEN 16 AND 2048),
  purpose      TEXT NOT NULL DEFAULT 'photo' CHECK (purpose IN ('photo','background','logo')),
  chunk_count  INTEGER NOT NULL CHECK (chunk_count BETWEEN 1 AND 4),
  storage      TEXT NOT NULL DEFAULT 'd1' CHECK (storage IN ('d1')),
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  UNIQUE (tenant_id, sha256),
  UNIQUE (tenant_id, id)
);
CREATE TABLE media_chunks (
  media_id   TEXT NOT NULL,
  tenant_id  TEXT NOT NULL,
  idx        INTEGER NOT NULL CHECK (idx BETWEEN 0 AND 3),
  bytes      BLOB NOT NULL CHECK (length(bytes) <= 262144),
  PRIMARY KEY (media_id, idx),
  FOREIGN KEY (tenant_id, media_id) REFERENCES media(tenant_id, id)
);

-- ------------------------------------------------------------------ crypto agility: stored hashes name their algorithm
ALTER TABLE sessions ADD COLUMN hash_alg TEXT NOT NULL DEFAULT 'sha256';
ALTER TABLE invites ADD COLUMN hash_alg TEXT NOT NULL DEFAULT 'sha256';
ALTER TABLE members ADD COLUMN link_token_alg TEXT NOT NULL DEFAULT 'sha256';
ALTER TABLE stations ADD COLUMN hash_alg TEXT NOT NULL DEFAULT 'sha256';
ALTER TABLE stations ADD COLUMN code_alg TEXT NOT NULL DEFAULT 'hmac-sha256';
ALTER TABLE idempotency_keys ADD COLUMN hash_alg TEXT NOT NULL DEFAULT 'sha256';

-- ------------------------------------------------------------------ owner password reset without email (free)
-- One-time recovery codes the owner generates while signed in (shown once). Each code is >= 80 bits from the
-- unambiguous alphabet and stored as SHA-256 with its algorithm; using one resets the password and ends every session.
CREATE TABLE user_recovery_codes (
  id          TEXT PRIMARY KEY,                             -- rcv_
  user_id     TEXT NOT NULL REFERENCES users(id),
  code_hash   TEXT NOT NULL UNIQUE,
  hash_alg    TEXT NOT NULL DEFAULT 'sha256',
  created_at  INTEGER NOT NULL,
  used_at     INTEGER
);
CREATE INDEX idx_recovery_user ON user_recovery_codes(user_id);

-- ------------------------------------------------------------------ HP-SEC-02: simulated wallet faults per shop
CREATE TABLE mock_wallet_faults_t (
  tenant_id  TEXT PRIMARY KEY REFERENCES tenants(id),
  remaining  INTEGER NOT NULL DEFAULT 0 CHECK (remaining BETWEEN 0 AND 50)
);
