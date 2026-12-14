CREATE TABLE IF NOT EXISTS hp_reward_browser_config (
 workspace TEXT PRIMARY KEY NOT NULL,
 config TEXT NOT NULL CHECK (json_valid(config)),
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS hp_reward_browser_claim (
 slot TEXT PRIMARY KEY NOT NULL,
 ticket TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL CHECK (status IN ('ready','pending','redeemed')),
 created_at TEXT NOT NULL,
 redeemed_at TEXT,
 next_balance INTEGER CHECK (next_balance BETWEEN 0 AND 3),
 image_uri TEXT
);
