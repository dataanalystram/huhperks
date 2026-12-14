-- Trial is limited to the configured demo pass; each pass can earn the bonus once per year.
CREATE TABLE IF NOT EXISTS hp_birthday_demo (
 slot TEXT PRIMARY KEY NOT NULL,
 phase TEXT NOT NULL CHECK(phase IN ('reserved','stamp_uncertain','stamped','alert_uncertain','accepted')),
 before_balance INTEGER NOT NULL,
 after_balance INTEGER NOT NULL CHECK(after_balance = before_balance + 1 AND after_balance <= 9),
 created_ms INTEGER NOT NULL
);
