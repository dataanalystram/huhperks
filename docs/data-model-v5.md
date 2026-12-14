# Data model v5 — 2026-12-14

v5 adds two migrations on top of v1–v4 (`docs/DATA-MODEL.md`, `docs/data-model-v2.md`). Both are **additive only**: new tables, new columns with defaults, new triggers. Nothing is dropped or rebuilt, so a v4 Worker keeps working on a v5 database. All tables live in Cloudflare D1, EU jurisdiction (`docs/data-residency.md`).

- `migrations/0012_v5_foundations.sql` — schema version, domain events, webhooks, integrations, Apple Wallet (off), media (photos), crypto agility, recovery codes, per-shop mock faults, service notices.
- `migrations/0013_restaurant_tables.sql` — the future restaurant table-QR ordering module. **Tables only**: no route, no UI reads or writes them yet.

## 1. Schema version check

`schema_meta(key, value)` holds `schema_version` (12 after 0012, 13 after 0013). The Worker knows the version it needs (`SCHEMA_VERSION`, `src/worker/services/schema.ts`); it refuses tenant routes on an older database and `/healthz` reports both (`{"schema":{"code":13,"database":13}}`).

## 2. Public ids (`src/shared/ids.ts`)

Every id is `<prefix>_<suffix>` with a 128-bit random suffix (or 32 hex chars when minted inside a SQL trigger): stable, typed by its prefix, not guessable. A few older internal prefixes stay as database keys (`ten_`, `mbr_`, `usr_`, `red_`, `wms_`); outside the database they appear under their public prefix with the same suffix:

| Entity | Internal | Public |
|---|---|---|
| Shop | `ten_` | `shop_` |
| Card | `mbr_` | `crd_` |
| Reward (redemption) | `red_` | `rwd_` |
| Wallet message | `wms_` | `msg_` |
| Staff member | `usr_` | `stf_` |
| Everything else (location, program, customer, visit, campaign, invite, station, feedback, offer, gift, media, event, webhook, delivery, integration, Apple pass, table, table QR, order) | same | same |

Integrations (events, webhooks, the v5 API) only see public ids. The `/api` router accepts either form in a path segment, and every lookup is still scoped by the shop (tenant-scope static check: `tests/unit/tenant-scope.test.ts`).

## 3. Domain events (append-only)

`domain_events(seq, id evt_, tenant_id, type, version, subject_type, subject_id, payload_json, occurred_at, fanned_out)`.

- Written by **SQL triggers** in the same transaction as the fact, so the log cannot miss or invent an event: `card.joined`, `card.deleted`, `visit.recorded`, `visit.reversed`, `reward.redeemed`, `reward.reversed`, `campaign.scheduled|sent|cancelled`, `service_notice.*`.
- **Append-only**: triggers abort any DELETE and any UPDATE except setting `fanned_out` (the webhook fan-out marker).
- Payloads carry **public ids only**, never names, emails, birthdays or codes.
- `seq` is the read cursor (`GET /api/t/{shop}/events?after=`) and the fan-out cursor for webhooks; `id` is the receiver's idempotency key.

## 4. Webhooks and integrations

- `webhook_endpoints`: https URL only (≤ 500 chars), event filter, status, `key_version`. **The signing secret is not stored**: it is derived as HMAC-SHA-256(Worker secret `WEBHOOK_SIGNING_MASTER`, `endpointId:keyVersion`); the table keeps only its SHA-256 fingerprint. Rotation bumps `key_version` (old secret stops working).
- `webhook_deliveries`: one row per endpoint per event (`UNIQUE(endpoint_id, event_id)`), lease, attempts with back-off, `dead` after the last retry (dead letter, visible to the owner).
- Signature header: `HuhPerks-Signature: t=<unix s>,kid=<endpoint>.v<version>,alg=hmac-sha256,v1=<hex>` over `"<t>.<body>"`; receivers reject `t` older than **5 minutes**.
- `integrations(tenant_id, provider, status, config_json)`: one row per provider per shop (google_wallet, apple_wallet, webhook; later POS/booking). Non-secret settings only.

## 5. Apple Wallet (off)

`apple_passes` (random serial, token hash, last-modified), `apple_devices`, `apple_registrations`. See `docs/APPLE-WALLET.md`.

## 6. Photos (D5)

`media` (sha256, mime PNG/JPEG/WebP, ≤ 204,800 bytes, 16–2048 px, purpose, chunk count ≤ 4, soft delete) and `media_chunks` (BLOB ≤ 256 KiB each; the Worker writes 128 KB chunks). `UNIQUE(tenant_id, sha256)` de-duplicates within a shop. Served only through the shop's signed-in route.

## 7. Other 0012 additions

- `campaigns.kind` = `marketing` (default, needs the consent tick) or `service` (D7: terms change, closure, hours; goes to every saved pass, never carries an offer, at most **one per 30 days per shop**).
- Every stored hash names its algorithm: `sessions.hash_alg`, `invites.hash_alg`, `members.link_token_alg`, `stations.hash_alg`, `stations.code_alg`, `idempotency_keys.hash_alg` (see `docs/security/crypto-inventory.md`).
- `user_recovery_codes`: one-time owner password reset codes (SHA-256 + `hash_alg`).
- `mock_wallet_faults_t`: simulated wallet failures per shop (HP-SEC-02), capped at 50.

## 8. Birthday bonus (D3, enforced in code)

At most **one** birthday bonus stamp per customer per year, only with consent. Enforced by the ledger: the bonus row's `ref` is `bday:<customer>:<year>` and `ledger_events` has `UNIQUE(tenant_id, ref)`; the insert itself requires `customers.consent_at` set and not deleted. The API refuses a birthday setting above 1. Tests: `tests/integration/automations-run.test.ts` ("D3 birthday bonus").

## 9. Restaurant table-QR ordering (migration 0013, tables only)

**Nothing is live.** The tables exist so the design is fixed early; no Worker route, no UI.

Tables:

| Table | Purpose |
|---|---|
| `dining_tables` (`tbl_`) | A table in a location: label ("12", "Terrace 3"), seats, archived. `UNIQUE(tenant_id, location_id, label)` |
| `table_qr_tokens` (`tqr_`) | The QR sticker on a table carries an opaque ≥ 256-bit token; only its SHA-256 is stored. Revoked per table, immediately; a new one can be printed |
| `menu_modifier_groups`, `menu_modifiers` | "Milk: oat / soy", "Extra shot" — price, allergens, min/max choices. The menu itself reuses `menus` / `menu_sections` / `menu_items` / allergens from 0002 |
| `staff_floor_roles` | `waiter` or `kitchen` per staff member, next to owner / manager / staff |
| `orders` (`ord_`) | One order per table visit: status, short order code with expiry, total in cents, currency, optional loyalty card, who confirmed it, version |
| `order_items` | Item name and price **copied at order time**, quantity 1–50, modifiers, note |
| `order_status_events` | Every status change, who made it and their role. **Append-only** (triggers) |

The flow (designed):

1. **Guest scans the table QR** → the menu for that table's location opens on their phone. No account needed.
2. Guest builds the order → status `draft` → presses "Order" → status `code_issued` with a **short order code** that expires (only one open code per shop at a time: unique index).
3. **A waiter (or manager) approves it at the table** (reads the code, checks the order) → `confirmed`. **Nothing reaches the kitchen before a person approves it** — this stops prank orders from a photographed QR.
4. Kitchen → `in_kitchen` → `ready` → `served`; `cancelled` from any open state.
5. If the guest scanned their loyalty card, `member_id` links the order and a stamp can follow the normal ledger rules.
6. Every change writes one `order_status_events` row and one `domain_events` row in the same batch, so **webhooks** (`order.*`) can feed a kitchen screen, a POS or a chain's own systems.

**Big chains / many locations:** every row carries `tenant_id` (the brand) and orders/tables carry `location_id`, so one brand can run many sites with per-location menus, tables and floor staff, and integrate through the same signed webhooks and public ids. Payments are out of scope (no card data is ever stored).
