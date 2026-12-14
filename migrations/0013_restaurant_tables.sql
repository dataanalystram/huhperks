-- Future restaurant module: TABLES ONLY (14 Dec 2026). No Worker route, no UI reads or writes these yet.
-- Design: docs/data-model-v5.md §Restaurant. Additive; the existing menus / menu_sections / menu_items /
-- menu_item_allergens / allergens tables from 0002 are reused for the menu itself.

INSERT INTO schema_meta (key, value, updated_at) VALUES ('schema_version', '13', CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;

-- Modifiers ("Extra shot", "Oat milk", "No onion") grouped per item.
CREATE TABLE menu_modifier_groups (
  id          TEXT PRIMARY KEY,                       -- mdg_
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  item_id     TEXT NOT NULL,                          -- menu_items.id (same tenant)
  name        TEXT NOT NULL,
  min_select  INTEGER NOT NULL DEFAULT 0 CHECK (min_select >= 0),
  max_select  INTEGER NOT NULL DEFAULT 1 CHECK (max_select >= 1),
  position    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id)
);
CREATE TABLE menu_modifiers (
  id           TEXT PRIMARY KEY,                      -- mod_
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  group_id     TEXT NOT NULL,
  name         TEXT NOT NULL,
  price_cents  INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  allergens_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allergens_json)),
  available    INTEGER NOT NULL DEFAULT 1,
  position     INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES menu_modifier_groups(tenant_id, id)
);

-- Tables in the room and their QR tokens. The QR carries an opaque >= 256-bit token; only SHA-256 is stored, with
-- its algorithm. Revoking a table's token (lost sticker, abuse) is per table and immediate; a new token can be issued.
CREATE TABLE dining_tables (
  id           TEXT PRIMARY KEY,                      -- tbl_
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  location_id  TEXT NOT NULL,
  label        TEXT NOT NULL,                         -- "12", "Terrace 3"
  seats        INTEGER,
  archived_at  INTEGER,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, location_id, label)
);
CREATE TABLE table_qr_tokens (
  id           TEXT PRIMARY KEY,                      -- tqr_
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  table_id     TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  hash_alg     TEXT NOT NULL DEFAULT 'sha256',
  created_at   INTEGER NOT NULL,
  revoked_at   INTEGER,
  FOREIGN KEY (tenant_id, table_id) REFERENCES dining_tables(tenant_id, id)
);

-- Staff roles for the restaurant floor, alongside tenant_users (owner/manager/staff stay as they are).
CREATE TABLE staff_floor_roles (
  tenant_id  TEXT NOT NULL REFERENCES tenants(id),
  user_id    TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('waiter','kitchen')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, user_id, role)
);

-- Orders: draft (customer's phone) -> code_issued (temporary order code) -> confirmed (waiter/manager at the table)
-- -> in_kitchen -> ready -> served, or cancelled from any open state. Every change is one order_status_events row
-- and one domain_events row (written by the Worker in the same batch).
CREATE TABLE orders (
  id             TEXT PRIMARY KEY,                    -- ord_
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  location_id    TEXT NOT NULL,
  table_id       TEXT NOT NULL,
  member_id      TEXT,                                -- loyalty card, when the guest scanned theirs
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','code_issued','confirmed','in_kitchen','ready','served','cancelled')),
  order_code     TEXT,                                -- short human code shown to the waiter; expires
  code_expires_at INTEGER,
  total_cents    INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  currency       TEXT NOT NULL DEFAULT 'EUR',
  confirmed_by   TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  version        INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, table_id) REFERENCES dining_tables(tenant_id, id)
);
CREATE UNIQUE INDEX idx_orders_open_code ON orders(tenant_id, order_code) WHERE order_code IS NOT NULL AND status = 'code_issued';
CREATE TABLE order_items (
  id            TEXT PRIMARY KEY,                     -- odi_
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  order_id      TEXT NOT NULL,
  item_id       TEXT NOT NULL,
  name          TEXT NOT NULL,                        -- copied at order time
  quantity      INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  unit_cents    INTEGER NOT NULL CHECK (unit_cents >= 0),
  modifiers_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(modifiers_json)),
  note          TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders(tenant_id, id)
);
CREATE TABLE order_status_events (
  id          TEXT PRIMARY KEY,                       -- ose_
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  order_id    TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  actor_user_id TEXT,
  actor_role  TEXT,                                   -- customer | waiter | kitchen | manager | owner
  created_at  INTEGER NOT NULL,
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders(tenant_id, id)
);
CREATE TRIGGER order_status_events_no_update BEFORE UPDATE ON order_status_events BEGIN SELECT RAISE(ABORT, 'order_status_events is append-only'); END;
CREATE TRIGGER order_status_events_no_delete BEFORE DELETE ON order_status_events BEGIN SELECT RAISE(ABORT, 'order_status_events is append-only'); END;
