-- HuhPerks data model v2 (see docs/data-model-v2.md).
-- ADDITIVE ONLY: no table is dropped or rebuilt, every existing row stays valid, and 0001 code keeps working.
--  * customers (CRM) are split from passes. The existing `members` table IS the pass table
--    (one card per customer per program); it gains customer_id + per-kind balance projections.
--  * programs gain a kind (8 kinds) and program_revisions a versioned, typed config_json + design_json.
--  * ledger_events is the append-only, kind-neutral ledger. The v1 stamp ledger (visits, redemptions)
--    keeps working and is mirrored into ledger_events by triggers, so both can never disagree.
--  * venue pages are built from ordered modules (loyalty, menu, wifi, feedback, links, hours, join ...).
--  * rewards, reward_rules, customer_rewards, automations, campaigns, campaign_deliveries,
--    menus / sections / items / allergens, feedback, links, referrals, tenant_settings.
-- Every tenant-owned table carries tenant_id and every query filters on it (cross-tenant = 404).

-- ------------------------------------------------------------------ tenants, locations, users
ALTER TABLE tenants ADD COLUMN plan TEXT NOT NULL DEFAULT 'pilot';           -- pilot = free; no payments in v2
ALTER TABLE locations ADD COLUMN hours_text TEXT;                             -- "Tue to Sat, 8 to 6"
ALTER TABLE locations ADD COLUMN hours_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(hours_json));
ALTER TABLE locations ADD COLUMN lat REAL;
ALTER TABLE locations ADD COLUMN lng REAL;
ALTER TABLE locations ADD COLUMN lock_message TEXT;                           -- Wallet "nearby" text (<=60)
ALTER TABLE locations ADD COLUMN phone TEXT;
ALTER TABLE locations ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
-- Per-person permissions for staff (owner always has all). Keys: redeem, bonus, sell, reports.
ALTER TABLE tenant_users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(permissions_json));
ALTER TABLE assets ADD COLUMN purpose TEXT NOT NULL DEFAULT 'logo';         -- logo | background | menu_item | poster | page

-- Settings that belong to the shop as a whole, one JSON document per section, validated by zod
-- (src/shared/schemas/settings.ts): details, money, messaging, friends, reviews, join_page.
CREATE TABLE tenant_settings (
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  section     TEXT NOT NULL,
  json        TEXT NOT NULL CHECK (json_valid(json)),
  version     INTEGER NOT NULL DEFAULT 1,
  updated_by  TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, section)
);

-- ------------------------------------------------------------------ programs (8 kinds) + config
ALTER TABLE programs ADD COLUMN kind TEXT NOT NULL DEFAULT 'stamps'
  CHECK (kind IN ('stamps','spin','points','levels','prepaid','membership','visit_pack','coupon'));
ALTER TABLE programs ADD COLUMN name TEXT;
ALTER TABLE programs ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE programs ADD COLUMN archived_at INTEGER;

ALTER TABLE program_revisions ADD COLUMN kind TEXT NOT NULL DEFAULT 'stamps'
  CHECK (kind IN ('stamps','spin','points','levels','prepaid','membership','visit_pack','coupon'));
ALTER TABLE program_revisions ADD COLUMN config_version INTEGER NOT NULL DEFAULT 1;
-- Kind-specific config (stamps count, first stamp free, gift, prizes, points rules, levels, top-ups,
-- membership, pack, coupon, earn model, cooldown, double days, reward moment). Typed per kind in
-- src/shared/schemas/programs.ts; the server validates before insert.
ALTER TABLE program_revisions ADD COLUMN config_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_json));
-- Card look: colours, background (pattern | photo), watermark, stamp style + symbol.
ALTER TABLE program_revisions ADD COLUMN design_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(design_json));
ALTER TABLE program_revisions ADD COLUMN place_type TEXT;
ALTER TABLE program_revisions ADD COLUMN background_asset_id TEXT;

-- Backfill: v1 programs are stamp cards; copy their stamp count into the typed config.
UPDATE program_revisions SET config_json = json_object('stamps', stamps_required, 'firstStampFree', json('false'))
  WHERE config_json = '{}';

-- ------------------------------------------------------------------ customers (CRM) and passes
CREATE TABLE customers (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id),
  first_name         TEXT,                               -- optional, <=40, shown to staff
  email              TEXT,                               -- optional, only if the join page asks
  birthday_month     INTEGER CHECK (birthday_month BETWEEN 1 AND 12),
  birthday_day       INTEGER CHECK (birthday_day BETWEEN 1 AND 31),
  consent_at         INTEGER,                            -- "keep my details to run my card"
  marketing_consent_at INTEGER,                          -- separate opt-in for campaigns (future)
  source             TEXT NOT NULL DEFAULT 'join',       -- join | station | referral | import | backfill
  referred_by        TEXT,                               -- customers.id
  notes              TEXT,
  first_seen_at      INTEGER NOT NULL,
  last_seen_at       INTEGER,
  created_at         INTEGER NOT NULL,
  deleted_at         INTEGER,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_customers_tenant ON customers(tenant_id, last_seen_at);
CREATE INDEX idx_customers_birthday ON customers(tenant_id, birthday_month, birthday_day);

-- members = passes: one row per customer per program (barcode code + private link token + wallet refs).
ALTER TABLE members ADD COLUMN customer_id TEXT;                -- customers.id (same tenant)
ALTER TABLE members ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN balance_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN units_left INTEGER;              -- visit pack / membership visits left
ALTER TABLE members ADD COLUMN level_key TEXT;                  -- levels kind
ALTER TABLE members ADD COLUMN valid_until INTEGER;             -- coupon / pack / membership period end
ALTER TABLE members ADD COLUMN visit_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN last_visit_at INTEGER;
ALTER TABLE members ADD COLUMN coupon_used_at INTEGER;
CREATE INDEX idx_members_customer ON members(tenant_id, customer_id);

-- Backfill one customer per existing pass (v1 cards were anonymous: no name, no consent recorded).
INSERT INTO customers (id, tenant_id, source, first_seen_at, last_seen_at, created_at, deleted_at)
  SELECT 'cus_' || substr(m.id, 5), m.tenant_id, 'backfill', m.created_at,
         (SELECT MAX(v.created_at) FROM visits v WHERE v.member_id = m.id AND v.status = 'recorded'),
         m.created_at, m.deleted_at
  FROM members m;
UPDATE members SET customer_id = 'cus_' || substr(id, 5) WHERE customer_id IS NULL;
UPDATE members SET
  visit_count = (SELECT COUNT(*) FROM visits v WHERE v.member_id = members.id AND v.status = 'recorded'),
  last_visit_at = (SELECT MAX(v.created_at) FROM visits v WHERE v.member_id = members.id AND v.status = 'recorded');

-- Readable alias for code that thinks in passes.
CREATE VIEW passes AS
  SELECT id, tenant_id, program_id, customer_id, member_code, stamps, points, balance_cents, units_left, level_key,
         valid_until, visit_count, last_visit_at, version, wallet_synced_version, status, created_at, deleted_at
  FROM members;

-- Stamps per visit (+2/+3 at the counter, doubled on double-stamp days). One checkout_ref still dedupes.
ALTER TABLE visits ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 6);
ALTER TABLE visits ADD COLUMN source TEXT NOT NULL DEFAULT 'counter';     -- counter | station | customer_page
ALTER TABLE visits ADD COLUMN reason TEXT;                                 -- double_day | bonus | override_cooldown

-- ------------------------------------------------------------------ append-only ledger (all kinds)
CREATE TABLE ledger_events (
  id               TEXT PRIMARY KEY,
  tenant_id        TEXT NOT NULL,
  program_id       TEXT NOT NULL,
  member_id        TEXT NOT NULL,                 -- the pass
  customer_id      TEXT,
  location_id      TEXT,
  kind             TEXT NOT NULL CHECK (kind IN (
                     'join','stamp','stamp_reversal','redeem','redeem_reversal','prize',
                     'points_earn','points_spend','topup','spend','pack_sell','pack_use',
                     'membership_start','membership_use','coupon_issue','coupon_use','level_up',
                     'bonus','adjust','expire')),
  quantity         INTEGER NOT NULL DEFAULT 0,    -- stamps / visits / units (signed)
  points           INTEGER NOT NULL DEFAULT 0,    -- signed
  amount_cents     INTEGER NOT NULL DEFAULT 0,    -- signed money movement on the card (prepaid), or bill amount
  currency         TEXT NOT NULL DEFAULT 'EUR',
  ref              TEXT NOT NULL,                 -- idempotency key, unique per tenant
  reverses_id      TEXT,                          -- ledger_events.id this one reverses
  source_type      TEXT NOT NULL DEFAULT 'counter',  -- counter | station | automation | campaign | customer | system | v1
  source_id        TEXT,                          -- visit / redemption / campaign / automation id
  actor_user_id    TEXT,
  meta_json        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(meta_json)),
  created_at       INTEGER NOT NULL,
  UNIQUE (tenant_id, ref)
);
CREATE INDEX idx_ledger_member ON ledger_events(tenant_id, member_id, created_at);
CREATE INDEX idx_ledger_tenant_time ON ledger_events(tenant_id, created_at);
CREATE INDEX idx_ledger_kind ON ledger_events(tenant_id, kind, created_at);
-- Append-only: rows can never change or disappear (corrections are new reversing rows).
CREATE TRIGGER ledger_events_no_update BEFORE UPDATE ON ledger_events BEGIN SELECT RAISE(ABORT, 'ledger_events is append-only'); END;
CREATE TRIGGER ledger_events_no_delete BEFORE DELETE ON ledger_events BEGIN SELECT RAISE(ABORT, 'ledger_events is append-only'); END;

-- Backfill from the v1 stamp ledger.
INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, created_at)
  SELECT 'led_' || v.id, v.tenant_id, m.program_id, v.member_id, m.customer_id, v.location_id, 'stamp', v.quantity,
         'visit:' || v.id, 'v1', v.id, v.staff_user_id, v.created_at
  FROM visits v JOIN members m ON m.id = v.member_id;
INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, reverses_id, source_type, source_id, actor_user_id, created_at)
  SELECT 'ledr_' || v.id, v.tenant_id, m.program_id, v.member_id, m.customer_id, v.location_id, 'stamp_reversal', -v.quantity,
         'visit-reversal:' || v.id, 'led_' || v.id, 'v1', v.id, v.reversed_by, v.reversed_at
  FROM visits v JOIN members m ON m.id = v.member_id WHERE v.status = 'reversed';
INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
  SELECT 'led_' || r.id, r.tenant_id, m.program_id, r.member_id, m.customer_id, r.location_id, 'redeem', -r.stamps_used,
         'redemption:' || r.id, 'v1', r.id, r.staff_user_id, json_object('reward', r.reward_text), r.created_at
  FROM redemptions r JOIN members m ON m.id = r.member_id;
INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, reverses_id, source_type, source_id, actor_user_id, created_at)
  SELECT 'ledr_' || r.id, r.tenant_id, m.program_id, r.member_id, m.customer_id, r.location_id, 'redeem_reversal', r.stamps_used,
         'redemption-reversal:' || r.id, 'led_' || r.id, 'v1', r.id, r.reversed_by, r.reversed_at
  FROM redemptions r JOIN members m ON m.id = r.member_id WHERE r.status = 'reversed';
INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, kind, ref, source_type, created_at)
  SELECT 'ledj_' || m.id, m.tenant_id, m.program_id, m.id, m.customer_id, 'join', 'join:' || m.id, 'v1', m.created_at FROM members m;

-- Mirror the v1 stamp ledger into ledger_events going forward, inside the same transaction.
CREATE TRIGGER visits_to_ledger AFTER INSERT ON visits BEGIN
  INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
  SELECT 'led_' || NEW.id, NEW.tenant_id, m.program_id, NEW.member_id, m.customer_id, NEW.location_id, 'stamp', NEW.quantity,
         'visit:' || NEW.id, NEW.source, NEW.id, NEW.staff_user_id,
         CASE WHEN NEW.reason IS NULL THEN '{}' ELSE json_object('reason', NEW.reason) END, NEW.created_at
  FROM members m WHERE m.id = NEW.member_id;
  UPDATE members SET visit_count = visit_count + 1, last_visit_at = NEW.created_at WHERE id = NEW.member_id;
  UPDATE customers SET last_seen_at = NEW.created_at WHERE id = (SELECT customer_id FROM members WHERE id = NEW.member_id);
END;
CREATE TRIGGER visits_reversal_to_ledger AFTER UPDATE OF status ON visits WHEN NEW.status = 'reversed' AND OLD.status = 'recorded' BEGIN
  INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, reverses_id, source_type, source_id, actor_user_id, created_at)
  SELECT 'ledr_' || NEW.id, NEW.tenant_id, m.program_id, NEW.member_id, m.customer_id, NEW.location_id, 'stamp_reversal', -NEW.quantity,
         'visit-reversal:' || NEW.id, 'led_' || NEW.id, NEW.source, NEW.id, NEW.reversed_by, NEW.reversed_at
  FROM members m WHERE m.id = NEW.member_id;
  UPDATE members SET visit_count = MAX(visit_count - 1, 0) WHERE id = NEW.member_id;
END;
CREATE TRIGGER redemptions_to_ledger AFTER INSERT ON redemptions BEGIN
  INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
  SELECT 'led_' || NEW.id, NEW.tenant_id, m.program_id, NEW.member_id, m.customer_id, NEW.location_id, 'redeem', -NEW.stamps_used,
         'redemption:' || NEW.id, 'counter', NEW.id, NEW.staff_user_id, json_object('reward', NEW.reward_text), NEW.created_at
  FROM members m WHERE m.id = NEW.member_id;
END;
CREATE TRIGGER redemptions_reversal_to_ledger AFTER UPDATE OF status ON redemptions WHEN NEW.status = 'reversed' AND OLD.status = 'redeemed' BEGIN
  INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, reverses_id, source_type, source_id, actor_user_id, created_at)
  SELECT 'ledr_' || NEW.id, NEW.tenant_id, m.program_id, NEW.member_id, m.customer_id, NEW.location_id, 'redeem_reversal', NEW.stamps_used,
         'redemption-reversal:' || NEW.id, 'led_' || NEW.id, 'counter', NEW.id, NEW.reversed_by, NEW.reversed_at
  FROM members m WHERE m.id = NEW.member_id;
END;
-- A new pass gets a customer row and a join event automatically when the caller did not create one.
CREATE TRIGGER members_join_to_ledger AFTER INSERT ON members BEGIN
  INSERT OR IGNORE INTO customers (id, tenant_id, source, first_seen_at, created_at)
    SELECT 'cus_' || substr(NEW.id, 5), NEW.tenant_id, 'join', NEW.created_at, NEW.created_at WHERE NEW.customer_id IS NULL;
  UPDATE members SET customer_id = 'cus_' || substr(NEW.id, 5) WHERE id = NEW.id AND customer_id IS NULL;
  INSERT OR IGNORE INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, kind, ref, source_type, created_at)
    VALUES ('ledj_' || NEW.id, NEW.tenant_id, NEW.program_id, NEW.id, COALESCE(NEW.customer_id, 'cus_' || substr(NEW.id, 5)), 'join', 'join:' || NEW.id, 'customer', NEW.created_at);
END;

-- ------------------------------------------------------------------ rewards
-- Catalogue of things a shop gives away: the card reward, spin prizes, points rewards, level perks,
-- campaign offers, birthday / welcome / win-back gifts.
CREATE TABLE rewards (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  program_id    TEXT,                               -- NULL = shop-wide (campaigns, automations)
  title         TEXT NOT NULL,                      -- "A free coffee"
  kind          TEXT NOT NULL DEFAULT 'free_item' CHECK (kind IN ('free_item','percent_off','amount_off','bonus_stamps','bonus_points','prize','perk','custom')),
  value         INTEGER,                            -- percent, cents or stamps depending on kind
  on_what       TEXT,                               -- "any pastry"
  terms         TEXT,
  cost_points   INTEGER,                            -- points kind
  weight        INTEGER,                            -- spin kind: relative odds
  image_asset_id TEXT,
  position      INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_rewards_program ON rewards(tenant_id, program_id);

-- When a reward is earned: card_full, gift_at_stamp, points_threshold, level_reached, spin, first_visit.
CREATE TABLE reward_rules (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  program_id   TEXT NOT NULL,
  trigger      TEXT NOT NULL CHECK (trigger IN ('card_full','gift_at_stamp','points_threshold','level_reached','spin','first_visit','referral')),
  threshold    INTEGER,
  reward_id    TEXT,
  config_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_json)),
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_reward_rules_program ON reward_rules(tenant_id, program_id);

-- Rewards issued to a customer (offers in their Wallet). Redeeming writes a ledger event.
CREATE TABLE customer_rewards (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  customer_id    TEXT NOT NULL,
  member_id      TEXT,
  reward_id      TEXT,
  title          TEXT NOT NULL,                      -- copied at issue time
  source_type    TEXT NOT NULL CHECK (source_type IN ('rule','automation','campaign','manual','referral')),
  source_id      TEXT,
  status         TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','redeemed','expired','void')),
  issued_at      INTEGER NOT NULL,
  expires_at     INTEGER,
  redeemed_at    INTEGER,
  redeemed_event_id TEXT,
  UNIQUE (tenant_id, source_type, source_id, customer_id)
);
CREATE INDEX idx_customer_rewards ON customer_rewards(tenant_id, customer_id, status);

-- ------------------------------------------------------------------ automations + campaigns
CREATE TABLE automations (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  kind         TEXT NOT NULL CHECK (kind IN ('welcome','birthday','win_back','review_request','reward_ready','slipping_away','referral_thanks')),
  enabled      INTEGER NOT NULL DEFAULT 0,
  config_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_json)),  -- message, bonus stamps, after days
  reward_id    TEXT,
  updated_by   TEXT,
  updated_at   INTEGER NOT NULL,
  UNIQUE (tenant_id, kind)
);

CREATE TABLE campaigns (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','sending','sent','cancelled')),
  audience       TEXT NOT NULL DEFAULT 'everyone',     -- segment key, see src/shared/schemas/campaigns.ts
  audience_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(audience_json)),
  message        TEXT NOT NULL,
  offer_json     TEXT CHECK (offer_json IS NULL OR json_valid(offer_json)),
  reward_id      TEXT,
  location_id    TEXT,
  send_at        INTEGER,
  repeat_rule    TEXT,                                  -- NULL | weekly:MO,FR@10:00 | monthly:1@10:00
  channel        TEXT NOT NULL DEFAULT 'wallet',
  created_by     TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  sent_at        INTEGER,
  UNIQUE (tenant_id, id)
);
CREATE INDEX idx_campaigns_tenant ON campaigns(tenant_id, status, send_at);

CREATE TABLE campaign_deliveries (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  campaign_id    TEXT,
  automation_id  TEXT,
  customer_id    TEXT NOT NULL,
  member_id      TEXT,
  channel        TEXT NOT NULL DEFAULT 'wallet',
  status         TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  queued_at      INTEGER NOT NULL,
  sent_at        INTEGER,
  opened_at      INTEGER,
  redeemed_at    INTEGER,
  came_back_at   INTEGER,                                -- first visit after sending, within the window
  error          TEXT,
  CHECK (campaign_id IS NOT NULL OR automation_id IS NOT NULL),
  UNIQUE (campaign_id, customer_id)
);
CREATE INDEX idx_deliveries_tenant ON campaign_deliveries(tenant_id, queued_at);
CREATE INDEX idx_deliveries_customer ON campaign_deliveries(tenant_id, customer_id);

-- ------------------------------------------------------------------ venue pages + modules
CREATE TABLE pages (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  location_id  TEXT,                               -- NULL = whole shop
  slug         TEXT NOT NULL UNIQUE,               -- opaque public code
  title        TEXT NOT NULL,
  theme_json   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(theme_json)),
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','paused')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  UNIQUE (tenant_id, id)
);
CREATE TABLE page_modules (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  page_id       TEXT NOT NULL,
  module        TEXT NOT NULL CHECK (module IN ('loyalty','join','menu','wifi','feedback','links','hours','about','gallery','events')),
  position      INTEGER NOT NULL DEFAULT 0,
  enabled       INTEGER NOT NULL DEFAULT 1,
  ref_id        TEXT,                              -- program_id for loyalty, menu_id for menu
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),  -- typed per module (zod)
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_page_modules ON page_modules(tenant_id, page_id, position);

-- ------------------------------------------------------------------ menus
CREATE TABLE allergens (                           -- reference data: the 14 EU allergens (Reg. 1169/2011)
  code   TEXT PRIMARY KEY,
  label  TEXT NOT NULL,
  position INTEGER NOT NULL
);
INSERT INTO allergens (code, label, position) VALUES
  ('gluten','Cereals containing gluten',1),('crustaceans','Crustaceans',2),('eggs','Eggs',3),('fish','Fish',4),
  ('peanuts','Peanuts',5),('soybeans','Soybeans',6),('milk','Milk',7),('nuts','Tree nuts',8),('celery','Celery',9),
  ('mustard','Mustard',10),('sesame','Sesame seeds',11),('sulphites','Sulphur dioxide and sulphites',12),
  ('lupin','Lupin',13),('molluscs','Molluscs',14);

CREATE TABLE menus (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  location_id  TEXT,
  name         TEXT NOT NULL,
  description  TEXT,
  availability_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(availability_json)),  -- days + times
  position     INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','hidden')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  UNIQUE (tenant_id, id)
);
CREATE TABLE menu_sections (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  menu_id     TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  position    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_menu_sections ON menu_sections(tenant_id, menu_id, position);
CREATE TABLE menu_items (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  section_id    TEXT NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  price_cents   INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  currency      TEXT NOT NULL DEFAULT 'EUR',
  variants_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(variants_json)),   -- sizes / prices
  dietary_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(dietary_json)),    -- vegan, vegetarian ...
  availability_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(availability_json)),
  image_asset_id TEXT,
  sold_out      INTEGER NOT NULL DEFAULT 0,
  position      INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_menu_items ON menu_items(tenant_id, section_id, position);
CREATE TABLE menu_item_allergens (
  item_id    TEXT NOT NULL,
  tenant_id  TEXT NOT NULL,
  allergen   TEXT NOT NULL REFERENCES allergens(code),
  may_contain INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, allergen)
);

-- ------------------------------------------------------------------ feedback, links, referrals
CREATE TABLE feedback (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  location_id   TEXT,
  customer_id   TEXT,
  member_id     TEXT,
  rating        INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment       TEXT,
  source        TEXT NOT NULL DEFAULT 'card' CHECK (source IN ('card','station','page')),
  google_prompted_at INTEGER,
  reply_text    TEXT,
  replied_at    INTEGER,
  replied_by    TEXT,
  hidden_at     INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_feedback_tenant ON feedback(tenant_id, created_at);

CREATE TABLE links (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  page_id     TEXT,
  kind        TEXT NOT NULL CHECK (kind IN ('booking','ordering','events','gift_cards','jobs','website','instagram','reviews','custom')),
  label       TEXT NOT NULL,
  url         TEXT NOT NULL CHECK (url LIKE 'https://%'),
  position    INTEGER NOT NULL DEFAULT 0,
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_links_tenant ON links(tenant_id, page_id, position);

CREATE TABLE referrals (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  referrer_customer_id TEXT NOT NULL,
  referred_customer_id TEXT,
  code            TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','joined','visited','rewarded')),
  created_at      INTEGER NOT NULL,
  rewarded_at     INTEGER,
  UNIQUE (tenant_id, code, referred_customer_id)
);
