-- v3.2 (12 Dec 2026): where customers come from + bring a friend end to end.
-- join_views: one counter per shop, source and day, bumped when the join page is opened (poster, website, story,
-- station, friend or direct link). Joins are counted from customers.source. No visitor data is stored.
CREATE TABLE join_views (
  tenant_id TEXT NOT NULL,
  source    TEXT NOT NULL CHECK (source IN ('poster','website','story','station','friend','direct')),
  day       TEXT NOT NULL,           -- YYYY-MM-DD (UTC)
  n         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, source, day)
);
-- One invite code per customer (the referrals row with referred_customer_id NULL is the customer's own code).
CREATE UNIQUE INDEX idx_referrals_invite ON referrals(tenant_id, code) WHERE referred_customer_id IS NULL;
CREATE INDEX idx_referrals_referred ON referrals(tenant_id, referred_customer_id);
