-- v3.2 (12 Dec 2026): Manager role (Owner / Manager / Staff, as on the Team page's "Who can do what" table).
-- SQLite cannot change a CHECK constraint, so tenant_users and invites are rebuilt with the wider role list.
-- Nothing references either table by foreign key; rows are copied unchanged.
PRAGMA defer_foreign_keys = true;

CREATE TABLE tenant_users_v5 (
  tenant_id        TEXT NOT NULL REFERENCES tenants(id),
  user_id          TEXT NOT NULL REFERENCES users(id),
  role             TEXT NOT NULL CHECK (role IN ('owner','manager','staff')),
  location_id      TEXT,
  created_at       INTEGER NOT NULL,
  revoked_at       INTEGER,
  permissions_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(permissions_json)),
  PRIMARY KEY (tenant_id, user_id)
);
INSERT INTO tenant_users_v5 (tenant_id, user_id, role, location_id, created_at, revoked_at, permissions_json)
  SELECT tenant_id, user_id, role, location_id, created_at, revoked_at, permissions_json FROM tenant_users;
DROP TABLE tenant_users;
ALTER TABLE tenant_users_v5 RENAME TO tenant_users;
CREATE INDEX idx_tenant_users_user ON tenant_users(user_id);

CREATE TABLE invites_v5 (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  token_hash    TEXT NOT NULL UNIQUE,
  role          TEXT NOT NULL CHECK (role IN ('staff','manager')),
  location_id   TEXT,
  label         TEXT,
  created_by    TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  accepted_at   INTEGER,
  accepted_by   TEXT,
  revoked_at    INTEGER
);
INSERT INTO invites_v5 SELECT id, tenant_id, token_hash, role, location_id, label, created_by, created_at, expires_at, accepted_at, accepted_by, revoked_at FROM invites;
DROP TABLE invites;
ALTER TABLE invites_v5 RENAME TO invites;
CREATE INDEX idx_invites_tenant ON invites(tenant_id);
