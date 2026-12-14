# HuhPerks data model v2

Migration: `migrations/0002_v2_modules.sql` (additive; nothing dropped or rebuilt). Schemas: `src/shared/schemas/{programs,design,settings}.ts` (zod 3). Tests: `tests/unit/schemas.test.ts`, `tests/integration/model-v2.test.ts`.

## Goals
1. One shop can run **several programs** of **eight kinds** (stamps, spin, points, levels, prepaid, membership, visit pack, coupon), and one customer can hold a pass in each.
2. A **CRM customer** is separate from the **pass** (Wallet card) so automations, campaigns, feedback and referrals talk about people, not cards.
3. A **kind-neutral, append-only ledger** records every balance change with idempotency, so new kinds never need new ledger tables.
4. A venue page can be assembled from **modules** (loyalty, join, menu, Wi-Fi, feedback, links, hours, about, gallery, events), Candour-style, in any order, per shop or per location.
5. Everything stays **tenant-isolated** (every row has `tenant_id`, every query filters on it, foreign ids are 404) and **audited** (`audit_events` unchanged).
6. v1 keeps working: the stamp ledger (`visits`, `redemptions`) is untouched and mirrored into the new ledger by triggers in the same transaction.

## Entity map

```
tenants ─┬─ locations (hours, lat/lng, lock-screen message)
         ├─ tenant_users (owner|staff, permissions_json)         ── users
         ├─ tenant_settings (section → JSON: details, money, join_page, messaging, friends, reviews)
         ├─ programs (kind, name, status, join_code) ── program_revisions (immutable; config_json + design_json, typed per kind)
         │        └─ rewards ── reward_rules (card_full, gift_at_stamp, points_threshold, level_reached, spin, first_visit, referral)
         ├─ customers (CRM: first name, birthday, email?, consent, source, referred_by)
         │        └─ members  ≡ passes (one per customer per program: barcode code, private link token, wallet refs,
         │                      projections: stamps, points, balance_cents, units_left, level_key, valid_until, visit_count)
         ├─ ledger_events (append-only; join, stamp, redeem, prize, points_earn/spend, topup, spend, pack_sell/use,
         │                 membership_start/use, coupon_issue/use, level_up, bonus, adjust, expire; +reversals)
         ├─ customer_rewards (offers issued to a customer from rules, automations, campaigns, referrals)
         ├─ automations (welcome, birthday, win_back, review_request, reward_ready, slipping_away, referral_thanks)
         ├─ campaigns (draft→scheduled→sending→sent; audience, message, offer, send_at, repeat_rule)
         │        └─ campaign_deliveries (per customer: sent, opened, redeemed, came_back)
         ├─ pages (venue page, opaque slug) ── page_modules (module, position, enabled, ref_id, settings_json)
         ├─ menus ── menu_sections ── menu_items ── menu_item_allergens ── allergens (14 EU, seeded)
         ├─ feedback (rating, comment, reply, Google prompt)
         ├─ links (booking, ordering, events, gift cards, jobs, website, instagram, reviews, custom; https only)
         ├─ referrals
         └─ assets (purpose: logo, background, menu_item, poster, page)
```

## Key decisions
| Decision | Why |
|---|---|
| `members` stays the pass table; a `passes` view gives it its v2 name | Renaming would touch every v1 query, FK and test. The view lets new code say "pass" today; a later migration can rename once v1 code is gone. |
| `customers` backfilled one-per-pass (`cus_` + pass id suffix), trigger creates one for every new pass | v1 cards were anonymous; this keeps every pass attached to a CRM row without guessing identities. Merging customers across programs is a later, explicit action. |
| `ledger_events` append-only (UPDATE/DELETE raise) with `UNIQUE(tenant_id, ref)` | Corrections are reversing rows; `ref` is the idempotency key (`visit:<id>`, `redemption:<id>`, later `chk-…` from the counter). |
| v1 stamp ledger mirrored by **triggers** | Same SQLite transaction as the D1 batch, so the two ledgers can never disagree; tested by summing ledger quantities against `members.stamps`. |
| Per-kind config in JSON validated by zod, `config_version` column | Kinds evolve without migrations; the server refuses anything the schema rejects; the version lets a future schema migrate old revisions. |
| Projections on the pass (`stamps`, `points`, `balance_cents`, `units_left`, `level_key`, `valid_until`) | Fast counter lookups and Wallet object building; the ledger is the source of truth and can rebuild them. |
| Money as integer cents, currency column on money rows | No float rounding; EUR only for the IE pilot. Prepaid balances are customer money: **not enabled** until legal review (e-money rules). |
| `visits.quantity` 1..6 | +1/+2/+3 at the counter, doubled on double-stamp days; one `checkout_ref` still dedupes the whole visit. |
| `tenant_settings` per section | Small shop-wide documents (details, join page, quiet hours, friends, reviews) without a column per setting. |
| Roles stay `owner`/`staff`; per-person toggles in `tenant_users.permissions_json` | A `manager` role needs a CHECK change (table rebuild). The Team page shows Manager as "not in the pilot". |
| Customer personal data only with consent | `customers.consent_at` is set when the join form's separate consent box is ticked; without it no name, birthday or email is stored (`joinDetails` schema). Privacy notice updated. |
| Venue pages are modules, not columns | Loyalty, menu, Wi-Fi, feedback and links can be mixed and reordered per shop or location; each module's settings are typed (`moduleSettings`). |

## Program kinds → ledger events → pass projection
| Kind | Earn | Spend / use | Projection |
|---|---|---|---|
| stamps | `stamp` (qty 1–6) | `redeem` (−stamps) | `stamps` |
| spin | `stamp` | `prize` (−stamps, meta.prize) | `stamps` |
| points | `points_earn` (by € or per visit) | `points_spend` | `points` |
| levels | `stamp` (visits) / `level_up` | — (perks) | `visit_count`, `level_key` |
| prepaid | `topup` (+cents incl. bonus) | `spend` (−cents) | `balance_cents` |
| membership | `membership_start` | `membership_use` | `units_left`, `valid_until` |
| visit_pack | `pack_sell` | `pack_use` | `units_left`, `valid_until` |
| coupon | `coupon_issue` | `coupon_use` | `coupon_used_at`, `valid_until` |

v2 counter support: **stamps** and **spin** run on the real ledger. The other six kinds are fully designed, validated and saved (editor + preview + config), and the counter shows "Preview — counter support coming" until their ledger flows ship.

## Campaign stats
`campaign_deliveries` holds one row per customer per campaign/automation run: `sent_at`, `opened_at` (Wallet message view, when the provider reports it), `redeemed_at` (the attached offer's `customer_rewards` row redeemed), `came_back_at` (first `stamp` ledger event after `sent_at` within the window). "Brought back" on Numbers is computed from `came_back_at`. No real sending in v2: messages arrive with Wallet live mode.

## Isolation and audit
- Every new table has `tenant_id`; API handlers resolve the caller's role for `:tid` first and pass `tenant_id` into every statement (cross-shop ids are 404). Integration tests cover each new endpoint for owner/staff and foreign tenants.
- `audit_events` records settings changes, campaign drafts, customer deletes, team changes as before.

## Backfill (run inside 0002)
1. `program_revisions.config_json` ← `{stamps: stamps_required}` for v1 revisions.
2. One `customers` row per `members` row, `members.customer_id` linked; `visit_count`, `last_visit_at` computed.
3. `ledger_events` ← every v1 visit, visit reversal, redemption, redemption reversal and join.
