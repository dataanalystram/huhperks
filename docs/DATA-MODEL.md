# HuhPerks data model

Source of truth: `migrations/0001_init.sql` (D1 / SQLite, EU jurisdiction). All timestamps are integer ms since epoch, UTC. Ids are `<prefix>_<22 url-safe chars>` (16 random bytes). Every merchant-owned row carries `tenant_id`; ledger tables reference members through the composite key `(tenant_id, member_id)` so a row can never point at another shop's card.

## Entities

```
tenants ─┬─ locations
         ├─ tenant_users ── users ── sessions
         ├─ invites
         ├─ assets (logos, BLOB)
         ├─ programs ── program_revisions (immutable)
         │      └─ wallet_classes
         ├─ members ─┬─ wallet_refs
         │           ├─ visits        (ledger, +1 stamp)
         │           ├─ redemptions   (ledger, −N stamps)
         │           ├─ outbox        (wallet sync jobs, versioned)
         │           └─ booking_clicks
         ├─ audit_events
         └─ checkout_timings
global: idempotency_keys, rate_limits, mock_wallet_* (mock mode only)
```

| Table | Purpose | Personal data? | Notes |
|---|---|---|---|
| `tenants` | A shop. `country` constrained to `IE` at launch; language/currency/timezone per shop | no (business) | `deleted_at` soft delete (no UI yet) |
| `users` | Owner/staff accounts | **yes**: email, display name, password hash (PBKDF2) | Clerk users: `password_hash='external:clerk'`, id `usr_clerk_<sub>` |
| `tenant_users` | Role per shop: `owner` / `staff` (+ optional pinned location) | links a person to a shop | `revoked_at` = immediate loss of access |
| `sessions` | Server-side sessions | pseudonymous (only `sha256(token)`) | 14-day absolute expiry; pruned by cron |
| `invites` | Staff invite, single use, 72 h | label (free text, no PII required) | only `sha256(token)` stored |
| `locations` | Shop branches | address (business) | |
| `assets` | Shop logos | no | PNG/JPEG/WebP ≤ 256 KB, magic-byte checked |
| `programs` | One card program per shop; opaque `join_code` for the counter QR | no | status `draft/test/live/paused` |
| `program_revisions` | Immutable card design/rules | no | changing `stamps_required` never edits balances |
| `members` | A customer's card | **pseudonymous**: random `member_code`, `sha256(card token)`; no name/email/phone | `version` increments on every balance change; delete scrubs code + token hash |
| `visits` | One paid visit = one stamp; `UNIQUE(tenant, location, checkout_ref)` | linked to a card and a staff user | reversal is a status change with `reversal_id` (exactly-once) |
| `redemptions` | Reward spent; `UNIQUE(tenant, redemption_ref)` | linked to a card | owner-only reversal |
| `outbox` | Wallet sync jobs at a target member version | no | bounded retry → `dead`; never pushes an older version |
| `wallet_refs` / `wallet_classes` | Stable member→pass object mapping; class per program revision | pseudonymous | object id embeds member id |
| `audit_events` | Who did what (actor role, subject id, small JSON) | links staff names to actions | `detail_json` never holds tokens |
| `booking_clicks` | Taps on the shop's booking link | linked to card id | not bookings, not revenue |
| `checkout_timings` | scan→confirm ms for the <5 s target | no | |
| `idempotency_keys` | Stored responses for retried writes, 24 h | may contain response bodies (no secrets) | pruned by cron |
| `rate_limits` | Fixed-window counters | hashed IP (see HP-SEC-12) | pruned after 2 h |

## Invariants (enforced by code + constraints, covered by tests)
1. Stamps change only through a ledger batch (visit/undo/redeem/redeem-undo) that writes ledger row + member version + outbox job + audit event atomically.
2. A checkout ref stamps at most once per shop location; a redemption ref redeems at most once per shop.
3. A visit whose stamp was spent on a redemption cannot be undone until the redemption is reversed.
4. Wallet updates only move `wallet_synced_version` upwards.
5. Every merchant read/write is filtered by the caller's `tenant_id` (CI Semgrep rule for writes).
