-- Optional Wallet notification title. Existing campaigns keep the shop-name fallback.
ALTER TABLE campaigns ADD COLUMN notification_title TEXT
  CHECK (notification_title IS NULL OR length(notification_title) BETWEEN 1 AND 29);

INSERT INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '20', CAST(unixepoch('subsec') * 1000 AS INTEGER))
ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
