-- v3.2 (12 Dec 2026): a custom join link (fourth word of FV's "Join link"): /j/<slug> as well as the opaque /j/<code>.
-- Every slug a shop ever used keeps opening its join page, so printed posters never break; the newest is the current one.
CREATE TABLE join_slugs (
  slug        TEXT PRIMARY KEY,           -- lower-case a-z 0-9 and '-', 3-30 chars
  tenant_id   TEXT NOT NULL,
  program_id  TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_join_slugs_program ON join_slugs(program_id, created_at);
