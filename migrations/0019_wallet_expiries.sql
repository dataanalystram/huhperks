-- Real Google Wallet test finding B2 (16 Dec 2026): when a card is deleted, the pass must be expired at the wallet
-- even if that one call fails. The pending expire is recorded in the same D1 batch as the delete (only for a card
-- that has a pass), the request tries it a few times with backoff, and the 5-minute cron retries what is left
-- until the wallet confirms (or answers that the pass no longer exists). A row is removed once confirmed.
-- (The wallet outbox cannot carry it: outbox.kind is CHECK-limited to 'wallet_sync' and a deleted member's sync
-- jobs are superseded by design.)
CREATE TABLE wallet_expiries (
  member_id       TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  last_error      TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX idx_wallet_expiries_due ON wallet_expiries(next_attempt_at);
