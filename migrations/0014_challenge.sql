-- design-2 (14 Dec 2026): the Challenge card kind (P8). Come in every day for a set number of days; the last day
-- earns the reward. Rules: src/shared/challenge.ts (pure, shop time zone); storage and the nightly pass:
-- src/worker/services/challenge.ts.
--
-- 1. programs.kind and program_revisions.kind accept 'challenge'. SQLite cannot alter a CHECK, so each column is
--    swapped for a new one with the wider CHECK under the SAME name (add, copy, drop, rename). Nothing reads the old
--    list, no index or view names these columns, and the column name and values do not change, so the previous
--    Worker keeps working on a database that has this migration.
-- 2. challenge_runs: one row per member per challenge (a broken or claimed challenge stays as history; the next
--    check-in starts a new row). At most one open run (active or ready) per member.
-- 3. challenge_checkins: append-only, one per run per shop-local day.

INSERT INTO schema_meta (key, value, updated_at) VALUES ('schema_version', '14', CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;

ALTER TABLE programs ADD COLUMN kind_v14 TEXT NOT NULL DEFAULT 'stamps'
  CHECK (kind_v14 IN ('stamps','challenge','spin','points','levels','prepaid','membership','visit_pack','coupon'));
UPDATE programs SET kind_v14 = kind;
ALTER TABLE programs DROP COLUMN kind;
ALTER TABLE programs RENAME COLUMN kind_v14 TO kind;

ALTER TABLE program_revisions ADD COLUMN kind_v14 TEXT NOT NULL DEFAULT 'stamps'
  CHECK (kind_v14 IN ('stamps','challenge','spin','points','levels','prepaid','membership','visit_pack','coupon'));
UPDATE program_revisions SET kind_v14 = kind;
ALTER TABLE program_revisions DROP COLUMN kind;
ALTER TABLE program_revisions RENAME COLUMN kind_v14 TO kind;

CREATE TABLE challenge_runs (
  id              TEXT PRIMARY KEY,                       -- chr_
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  program_id      TEXT NOT NULL,
  member_id       TEXT NOT NULL,
  revision_id     TEXT,                                   -- the published card the run started on
  days            INTEGER NOT NULL CHECK (days BETWEEN 7 AND 42),  -- a started challenge keeps its length
  start_day       INTEGER NOT NULL,                       -- shop-local day number (days since 1970-01-01)
  covered_to      INTEGER NOT NULL,                       -- last local day covered by a check-in, rest day or closed day
  checkin_day     INTEGER,                                -- local day of the latest check-in
  counts_at       INTEGER,                                -- epoch ms the latest check-in counts (the wait after the scan)
  rest_used       INTEGER NOT NULL DEFAULT 0 CHECK (rest_used >= 0),
  week_rest_used  INTEGER NOT NULL DEFAULT 0 CHECK (week_rest_used >= 0),
  rest_week       INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ready','broken','redeemed')),
  ended_day       INTEGER,
  reminded_day    INTEGER,                                -- local day the evening reminder last went out (once a day)
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES members(tenant_id, id)
);
CREATE UNIQUE INDEX idx_challenge_open ON challenge_runs(tenant_id, member_id) WHERE status IN ('active','ready');
CREATE INDEX idx_challenge_active ON challenge_runs(status, tenant_id) WHERE status = 'active';

CREATE TABLE challenge_checkins (
  id             TEXT PRIMARY KEY,                        -- chk_
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  run_id         TEXT NOT NULL,
  member_id      TEXT NOT NULL,
  day            INTEGER NOT NULL,
  scanned_at     INTEGER NOT NULL,
  counts_at      INTEGER NOT NULL,
  actor_user_id  TEXT,
  source         TEXT NOT NULL DEFAULT 'counter',
  UNIQUE (run_id, day),
  FOREIGN KEY (tenant_id, run_id) REFERENCES challenge_runs(tenant_id, id)
);
CREATE INDEX idx_challenge_checkins_member ON challenge_checkins(tenant_id, member_id, day);
CREATE TRIGGER challenge_checkins_no_update BEFORE UPDATE ON challenge_checkins BEGIN SELECT RAISE(ABORT, 'challenge_checkins is append-only'); END;
CREATE TRIGGER challenge_checkins_no_delete BEFORE DELETE ON challenge_checkins
  WHEN NOT EXISTS (SELECT 1 FROM members m WHERE m.id = OLD.member_id AND m.status = 'deleted')
  BEGIN SELECT RAISE(ABORT, 'challenge_checkins is append-only'); END;
