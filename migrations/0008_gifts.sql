-- v3.2 (12 Dec 2026): "A gift on the way" (FV: a gift at halfway). One gift per card per reward cycle, earned when the
-- card reaches the shop's gift stamp, used once at the counter (staff tap "Give the gift").
CREATE TABLE gifts (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  member_id   TEXT NOT NULL,
  cycle       INTEGER NOT NULL,          -- rewards already used on this card when the gift was earned
  gift_text   TEXT NOT NULL,
  at_stamp    INTEGER NOT NULL,
  earned_at   INTEGER NOT NULL,
  used_at     INTEGER,
  used_by     TEXT,
  UNIQUE (tenant_id, member_id, cycle)
);
CREATE INDEX idx_gifts_member ON gifts(tenant_id, member_id, used_at);
