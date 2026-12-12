-- v3: real Google Wallet. Additive only.
-- wallet_classes.body_hash: SHA-256 of the class body last pushed, so shop settings, locations and the card
-- design re-push the class when they change (not only on a new program revision).
ALTER TABLE wallet_classes ADD COLUMN body_hash TEXT;
ALTER TABLE wallet_classes ADD COLUMN pushed_at INTEGER;

-- Every Wallet message HuhPerks sends (Messages tab). One row per target (a class = every holder of that card,
-- or one pass). Used for the 3-notifications-per-pass-per-24h budget and for the owner's history.
CREATE TABLE wallet_messages (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  campaign_id   TEXT,
  provider      TEXT NOT NULL CHECK (provider IN ('mock','google','apple')),
  target_type   TEXT NOT NULL CHECK (target_type IN ('class','object')),
  target_id     TEXT NOT NULL,
  message_id    TEXT NOT NULL,
  notify        INTEGER NOT NULL DEFAULT 0 CHECK (notify IN (0,1)),
  status        TEXT NOT NULL CHECK (status IN ('sent','failed')),
  detail        TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_wallet_messages_tenant ON wallet_messages(tenant_id, created_at);
CREATE INDEX idx_wallet_messages_target ON wallet_messages(target_id, notify, created_at);
