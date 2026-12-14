CREATE TABLE IF NOT EXISTS hp_shop_workspace (
  workspace TEXT PRIMARY KEY NOT NULL CHECK (workspace = 'owner-practice-v1'),
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot) AND length(snapshot) <= 49152),
  updated_at TEXT NOT NULL CHECK (length(updated_at) = 24)
);
