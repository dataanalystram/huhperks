# HuhPerks Your shop — owner practice workspace

## Boundary and deployment

This service is for one practice workspace, behind the existing **owner-only** ChatGPT Sites access policy. The Site’s edge is the authentication boundary, not a value supplied by JavaScript. No owner, tenant, email, user ID, or identity header is accepted to select a row. The Worker uses the fixed key `owner-practice-v1` and rejects requests for any other origin. The exact hostname is a deployment guard, not authentication. **Do not enable public access, invite more visitors, or point a new custom hostname to this build as-is.** Before multi-tenant use, replace this boundary with independently verified owner/team identity and tenant membership checks at every read/write; use per-tenant row keys and authorization. The current Store is for practice, not customer data.

The existing D1 binding `DB` is reused. Keep `drizzle/0000_pilot_checkout.sql` unchanged. The production Sites packaging workflow must include `drizzle/0001_shop_workspace.sql`; the Sites deployment applies ordered migrations before uploading the Worker. Local tests require an isolated database. Apply migrations through deployment/local tooling, not on request. A missing table returns an explicit unavailable response rather than pretending to save.

Add `shop(request, env)` to the Worker’s exact `/api/shop-workspace` dispatch. Worker concatenation should strip the `export` from `worker/shop.mjs`, as it currently does for the rehearsal endpoint. Do not mount the route on a public Worker or bypass the Sites edge to reach it.

## JSON contract

- `GET` → `200 {type:"ok", view:{revision,settings,updatedAt}}`. An untouched workspace starts at revision 0 with defaults and `updatedAt:null`.
- `PATCH` → send browser same-origin JSON `{revision,patch}`. Field validation is bounded both by bytes and by domain-specific rules. Successful write → `200 {type:"saved",view}`.
- Concurrent or stale edits → `409 {type:"state_changed",view}`. Prompt the operator to compare or reload; do not silently retry potentially conflicting writes.
- Invalid field → `422 {type:"invalid_field",field}`. Unexpected JSON keys or tenant selectors are rejected. The server does not echo invalid data.
- Invalid origin → `403`; non-JSON mutations → `415`; request body over 48 KiB → `413`; missing/unavailable DB → `503`. Responses are private and non-cacheable; no CORS permission is added.

Shop details: `name`, `location`, `region`, `address`, `hours`, `instagram` (optional handle), `website` (HTTPS), `averageSpendMinor` (integer or null), `currency` (ISO), `timeZone` (IANA), `cooldown` (minutes, practice preference).

Reviews: `reviewsOn`, `reviewAfter` (1–30 paid visits), `reviewUrl` (allowed Google review/map URLs). No rating gate or incentive; this only saves the configuration, does not send reminders.

Referrals: `referralsOn`, `bonus` (0/1 stamp), `referralLimit` (1–30). No link or actual reward is issued.

Posters: `posterFormat` (a4/a5/tent), `posterTheme` (brand/paper/bold), `posterHeadline`, `posterSubline`. Printing and file export are client-side.

Tablet: `tabletName`, `tabletRotate`. Display code is a rehearsal simulation and must not be used as an authorization or sent to real customers. A real issuing service requires authenticated staff, expiring transactions bound to the tenant and checkout, and atomic replay protection in the production stamp ledger.

Team: `team` is a practice roster of at most 30 entries with `id`, `name`, `role` (staff/manager). The endpoint will not accept email/password/roles that grant actual access. Removals replace the roster under the same revision check.

Locations: `locations` is a practice list of at most 30 entries with `id`, `name`, `address` and optional paired `latitude`/`longitude` and `message`. `nearbyMessage` is also a saved draft. No geocoding, GPS capture, card issuance or notifications occur.

Account: `ownerName` is a display preference, not authentication. Billing, How-to guides and How-to videos have no write operations; no payment method, subscription, sign-out or external communication is simulated as real.

## Tests

`node tests/check_shop_backend.mjs` uses Node’s SQLite implementation against the real migration and D1-compatible statements, including compare-and-set races on insert and update, data persistence through reopening, review URL safeguards, payload/origin defenses and fixed workspace scope. Still verify the bound hosted D1 and Site edge with a signed-in smoke test and a signed-out read and mutation denial before shipping to users.

## Rollout boundary

The signed-in reference Shop was inspected read-only: details, Reviews, Posters and stories, Counter tablet, Bring a friend, Team, Locations, Your account, billing, guides and videos. Do not copy its selective review prompt; our settings invite eligible users without rating gates. The Shop workspace stores configuration and roster preferences; it does not provision staff accounts, accept payment, send campaigns, or let a practice tablet issue real stamps. Private preview account data is not production authentication.
