-- QA 21 Dec 2026: Wallet pushes that failed while Google could not load our hero artwork ("Image cannot be loaded",
-- stored as a bare "object patch 400") were marked dead after one try. Such failures now retry with backoff
-- (google.ts classify); this puts recent dead jobs back in the queue once. Safe: a push always reads the member's
-- CURRENT state and only advances wallet_synced_version, and a real permanent 4xx goes dead again after one try.
-- (Ram's dbba6a7 patch, work/qa-1221/fix/p0.patch, ships the same UPDATE in its 0020 together with google_art.)
UPDATE outbox SET status = 'pending', attempts = 0,
  next_attempt_at = CAST(unixepoch('subsec') * 1000 AS INTEGER), updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE status = 'dead' AND updated_at >= CAST(unixepoch('subsec') * 1000 AS INTEGER) - 172800000
  AND (last_error LIKE '% 400%' OR last_error LIKE '%Image cannot be loaded%' OR last_error LIKE '% 5__%');
