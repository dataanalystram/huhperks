-- Hotfix 22 Dec 2026 (Google Wallet artwork, Cloudflare 1102): the Google-only compact artwork
-- (/brand/wallet/gen/google-v1/...) is drawn once and kept here, so a cold edge cache is a D1 read instead of a
-- resvg render. art_key = output version + artwork path: design and balance only, never a customer
-- (google-art-spec.ts). No blob above 200 KB (decision D5): a larger PNG is split into numbered parts
-- (google-art-store.ts). The cron prunes rows after 90 days; a pruned artwork is drawn again on demand.
--
-- Reconciles the two drafts that both used 0020 (p0.patch 0020_google_art_and_transient_retry.sql and PR #25
-- 0020_outbox_transient_retry.sql). Neither was applied on staging (d1_migrations ends at 0019_wallet_expiries).
-- The one-off re-queue of dead outbox jobs is deliberately NOT part of this migration: it would push to existing
-- real passes at migrate time. Transient failures from now on retry by themselves (google.ts classify + outbox
-- backoff); old dead jobs can be re-queued per shop with the existing owner action if wanted.
CREATE TABLE IF NOT EXISTS google_art (
  art_key    TEXT    NOT NULL,
  part       INTEGER NOT NULL,
  parts      INTEGER NOT NULL,
  bytes      BLOB    NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (art_key, part)
);
CREATE INDEX IF NOT EXISTS idx_google_art_created ON google_art(created_at);
