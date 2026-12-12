-- v3.2 (12 Dec 2026): counter tablet self-stamp. A shop's owner or manager turns a device into the counter tablet;
-- the tablet shows a QR that changes every 20 seconds (HMAC of the station secret and the time window), customers
-- scan it with their phone camera and their card (kept in that phone's browser) gets one stamp.
-- token_hash: the tablet's credential (only sha256 kept). secret: HMAC key for the rotating code (server-side only,
-- never sent to the tablet; the tablet asks the server for the current code).
CREATE TABLE stations (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  location_id  TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  secret       TEXT NOT NULL,
  label        TEXT,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at   INTEGER
);
CREATE INDEX idx_stations_tenant ON stations(tenant_id);
