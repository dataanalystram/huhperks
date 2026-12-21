# Customer detail page + the customer card per kind (feat/customer-detail, 15 Dec 2026)

Branch `feat/customer-detail`, from `wip/reward-port` at 87d4d67. Not merged, not deployed.

## 1. The owner's customer page (/app/customers/<id>)

PORTED from the prototype's member view (`chatgpt/dist/customer.js` `deskCustomer`, and the Messages panel from
`chatgpt/dist/merchant-messaging.js` `huhProfileMessageHistory`). The markup and class names are the prototype's
(`.hp-ops-profile`, `.profile-head`, `.profile-bento`, `.profile-card-panel`, `.profile-till`, `.profile-kpis`,
`.profile-details`, `.profile-history`, `.hp-member-message-history`), so the already-ported `desk/proto.css` draws it.

- Left: the loyalty card (the prototype's stamp band via `renderStampArt`; every other kind draws the same card face
  the customer sees, below), card number with Copy, the till (+1 / +2 / +3, Delete card for owners).
- Right: Visits / Rewards used / Spend shortcuts (they set the activity filter), Member details, **What happened**
  (paged stamp/visit/reward history, All / Visits / Rewards, "Show older"), **Messages** (owners and managers only).
- Messages: every message the card was sent, newest first, five a page (the prototype's page size), Newer / Older.
  Each row: type (Message, Message to everyone, Service notice, Welcome / Birthday / Slipping away / Win back /
  Review ask (automatic), Reward ready alert, Streak reminder), the text, the channel (Wallet), the absolute time as
  ISO 8601 UTC (`2026-12-15T10:04:12Z`), whether an alert went with it, and the status (Queued, Sent, Failed,
  Not sent + why, Withdrawn).
- The prototype's Purchases filter is left out: we record no purchase amounts (spend is an estimate).
- Every new element has a `data-hp-id` (`UI.customerDetail.*`, `UI.customerCard.plan.*` in src/shared/ui-ids.ts).

### API (tenant-scoped, paged, bounded)

| Route | Who | What |
|---|---|---|
| `GET /api/t/{tid}/members/{id}/messages?limit=1..50&cursor=` | owner, manager | `{ messages, nextCursor, limit }` |
| `GET /api/t/{tid}/members/{id}/activity?limit=1..50&cursor=` | owner, manager, staff | `{ activity, nextCursor, limit }` |

`src/worker/services/member-history.ts`. Keyset paging on (time, id), newest first; default 20, max 50; a bad
limit or cursor is a 400. The card must belong to the shop in the URL (404 otherwise), and the caller must belong to
that shop (requireRole). Messages merge two sources: `campaign_deliveries` + `campaigns` (every Messages-tab send to
this card, "everyone" included, and service notices) and `wallet_messages` rows with no campaign (automatic
messages, reward alerts, streak reminders; the campaign's own `wallet_messages` row is skipped so nothing repeats).

Migration `0015_member_history.sql` (schema 15):
- `wallet_messages.body`: the text of a per-pass message, now written by `record()` (wallet-auto, auto-run,
  challenge-jobs). Rows sent before this have no text; the page says "Text not kept for messages sent before 15 Dec 2026."
- keyset indexes `idx_wallet_messages_pass_page (tenant_id, target_id, created_at, id)`,
  `idx_deliveries_member_page (tenant_id, member_id, queued_at, id)`, `idx_ledger_member_page (tenant_id, member_id,
  created_at, id)`. Each page is one index range of at most limit + 1 rows per source, no temporary sort (checked by
  `EXPLAIN QUERY PLAN` in tests/integration/member-history.test.ts). No full-history scan.

Tests: `tests/integration/member-history.test.ts` (pagination with no gaps or repeats, ordering, types, statuses,
limits, bad cursors; another shop gets 404 from its own tenant and from the other shop's tenant id; signed out 401;
staff 403 on messages; index plans), contract schemas in `src/worker/contracts.ts` (strict), OpenAPI entries.

## 2. The customer card page (/card#…) and the "plan" per kind

### What was wrong

The screenshot's "MONTHLY MEMBERSHIP · 2 visits left · until 5 Jan · Renews 5 Jan" was **made-up sample data**, not
the customer's. `src/web/app/pass.tsx` → `src/shared/card-model.ts passModel()` draws a *sample customer* for the
setup previews: membership "visits left" = half the allowance (4 → 2), "renews" = today + 21 days (15 Dec → 5 Jan);
visit pack 3 used; points 70 % of the first reward; prepaid half a top-up. The customer page used the same function
for real customers. The server has no state for Points, Prepaid, Membership, Visit pack or Coupon at all
(`COUNTER_READY_KINDS` = stamps, challenge, spin): nothing can be earned, loaded, started or issued on them yet.
The "Monthly mem…" cut was our Apple-field ellipsis on the shop's own plan name.

The prototype gets this right: its card for a new customer is `ProgramRules.start` (membership "Not started",
visit pack "Not issued", coupon "Not issued", 0 points, €0.00, level "Starter"), and its membership "Plan" field is
"Monthly membership" / "Weekly membership" from the billing cycle.

### The fix

Every kind but Stamps now draws the **prototype's card face** on the customer page
(`desk/protoProgramme.ts customerProgrammePhone` → `programmeWallet`, the same port the hub/setup/designer use, via
`ProgrammeFrame.tsx CustomerProgrammeCard`, the 324 px Apple card) in the customer's **real** state
(`customerProgrammeState`): the prototype's start state for the five kinds with no counter flow, the level from the
card's paid visits, Spin from its stamps, Challenge from its days (the prototype's words: Check in today, Today
counted, Counts at …, Reward ready, Redeemed, Streak ended, Shop closed). The QR is the card's real QR and its code,
never the prototype's sample QR. The owner's customer page shows the same face. system-ui font (the prototype's).

For the latest Challenge rules, completion link, and test coverage, see [Challenge card setup and verification](CHALLENGE.md).

### Parity surfaces

`scripts/card-parity.mjs`: `card-<kind>` for the eight kinds, 1440×900 and 390×844, ≤3 %: our `/card#…` face for a
real customer of the programme test shop (first name "Ram (sample)", Spin given 3 stamps) vs the prototype's
dashboard face (`#dashboard/program/<id>`, Apple, 324 px). `card-challenge` is drawn but not counted (info): the
prototype's dashboard shows its sample customer on day 12, a real new customer is on day 0.

### Pricing / billing "plan" in the prototype

No separate billing page. The prototype has (a) the landing "Simple pricing" section (Design preview €0, a proposed
one-shop pilot at €25/month, terms and VAT not set) and (b) `starter-plan.js`, an in-dashboard "Starter" visit
allowance meter (100 practice visits; a €29 pilot figure in code; no network or billing). Ours has the landing
pricing ("Free while we pilot", €0), the allowance meter on Today, and `/app/billing` ("Plan": free pilot). Not
built here (no billing work), listed for Ram: the €25 / €29 pilot figures differ from ours (€0) and from each other.

### Not done / open

- Points, Prepaid, Membership, Visit pack and Coupon still have no counter flow, so their cards stay in the start
  state until that flow is built (the face is ready for real state).
- The shop's own membership plan name (`planName`) is not on the prototype face; the prototype names the plan by its
  cycle. Ours follows the prototype.
