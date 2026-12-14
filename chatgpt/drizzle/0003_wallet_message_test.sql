CREATE TABLE IF NOT EXISTS hp_wallet_message_test (
 id TEXT PRIMARY KEY NOT NULL,
 mode TEXT NOT NULL CHECK (mode IN ('practice','silent','notify')),
 result TEXT NOT NULL CHECK (result IN ('practice','pending','accepted','failed','unverified')),
 started_ms INTEGER NOT NULL,
 expires_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS hp_wallet_message_test_recent ON hp_wallet_message_test(mode,started_ms DESC);
