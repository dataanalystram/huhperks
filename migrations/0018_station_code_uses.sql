-- ROADMAP-2 Phase 1 (16 Dec 2026), security High "counter-tablet code relay": each rotating tablet code is bound to
-- ONE stamp on ONE card at its station. The code now carries a per-window sequence number (routes/station.ts); the
-- first card that stamps with it claims the row below, any other card is refused, and the tablet shows seq + 1 next.
-- Rows are tiny and only matter for ~40 s; retention (services/retention.ts) may prune rows older than a day.
CREATE TABLE station_code_uses (
  station_id TEXT NOT NULL,
  tenant_id  TEXT NOT NULL REFERENCES tenants(id),
  win        INTEGER NOT NULL,
  seq        INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 9999),
  member_id  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (station_id, win, seq)
);
CREATE INDEX idx_station_code_uses_tenant ON station_code_uses(tenant_id, created_at);
