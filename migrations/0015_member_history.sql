-- feat/customer-detail (15 Dec 2026): the owner's customer page lists every message that card was sent and its
-- stamp/visit history, newest first, a page (max 50) at a time. Additive only; the previous Worker keeps working.
--
-- 1. wallet_messages.body: the text of a per-pass message (automations, reward alerts, streak reminders). Campaign
--    text already lives on campaigns.message; rows written before this migration have no body (the page says so).
-- 2. Keyset indexes so each history page is one bounded index range: (scope, time, id) in the order the API pages.
--    No history read scans a member's whole history or the shop's table (free-plan D1 rows-read budget).

INSERT INTO schema_meta (key, value, updated_at) VALUES ('schema_version', '15', CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;

ALTER TABLE wallet_messages ADD COLUMN body TEXT;

CREATE INDEX IF NOT EXISTS idx_wallet_messages_pass_page ON wallet_messages(tenant_id, target_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_deliveries_member_page ON campaign_deliveries(tenant_id, member_id, queued_at, id);
CREATE INDEX IF NOT EXISTS idx_ledger_member_page ON ledger_events(tenant_id, member_id, created_at, id);
