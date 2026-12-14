-- v4 (14 Dec 2026): reserve each automatic send before any provider write, as Ram's prototype does
-- (chatgpt/worker/wallet-birthday.mjs: INSERT OR IGNORE a slot, then stamp, then message, then reconcile).
-- A reserved slot is never replayed by another cron run, even after a timeout; phases record what happened.
CREATE TABLE IF NOT EXISTS auto_sends (
  slot TEXT PRIMARY KEY,                -- the stable message id: bday_<member>_<year>, slip_/winb_<member>_<lastVisit>, rev_<member>
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('birthday','slipping_away','win_back','review_request')),
  phase TEXT NOT NULL CHECK (phase IN ('reserved','stamped','accepted','stamp_uncertain','alert_uncertain')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auto_sends_tenant ON auto_sends (tenant_id, created_at);

-- v4: "Hide this message after" (Ram's composer cleanup option): the message leaves the pass after keep_days.
ALTER TABLE campaigns ADD COLUMN keep_days INTEGER NOT NULL DEFAULT 7 CHECK (keep_days BETWEEN 1 AND 30);
