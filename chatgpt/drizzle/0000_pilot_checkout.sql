CREATE TABLE IF NOT EXISTS hp_pilot_checkout (
  owner TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 0),
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot))
);
