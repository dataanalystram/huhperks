# CTA inventory (route → control → state change → DB effect)

From `src/web/main.tsx`, `src/web/pages/*`, `src/worker/routes/*` at `c5c270f`. "No dead controls" rule: every row must have a real effect. Rows marked ⚠ need attention.

| Route | Control | Who | API call | State / DB effect |
|---|---|---|---|---|
| `/` | Design your loyalty card / Start with Barber·Café·Beauty | anyone | — | navigates to `/create` with template; draft in `localStorage` (design data only) |
| `/create`, `/create/brand`, `/create/reward` | Shop name, Hex code, colour swatches (`Use #…`), stamp icon, One more / One fewer, Reward, Reward terms, Booking link, logo upload/Remove logo, preview state (New / In progress / Reward ready), preview target (Google Wallet / Web card / Apple preview), Back/Next | anyone | none until save | `localStorage` draft only; no network, no PII |
| `/create/launch` | Save (sign in/up on save) | owner | `POST /api/auth/signup|login`, `POST /api/shops` (Idempotency-Key = draft `saveKey`), `POST /api/t/:tid/program/logo`, `PUT /api/t/:tid/program` | `users`, `sessions`, `tenants`, `locations`, `tenant_users`, `programs`, `program_revisions`, `assets`, `audit_events` |
| `/create/launch` | Go live / Back to test mode / Pause new joins | owner | `POST /api/t/:tid/program/status` | `programs.status`; live blocked unless Google issuer verified (`wallet_classes.verified_at`); audit |
| `/create/launch` | Go to dashboard / Back to the reward step | owner | — | navigation |
| `/signin` | Sign in / New to HuhPerks / I have an account | owner/staff | `POST /api/auth/login|signup`, `GET /api/auth/me` | `sessions` (rotated) |
| chrome | Sign out | signed in | `POST /api/auth/logout` | session row deleted |
| `/invite#<token>` | Create staff account / Join as <email> | invited staff | `GET /api/auth/invite/:token`, `POST …/accept` | `invites.accepted_*`, `tenant_users`, `users`, audit ⚠ token in path (HP-SEC-06) |
| `/j/<JOINCODE>` | Get my <shop> card | customer | `GET/POST /api/public/join/:code` | `members` (once per token), audit `member.joined` |
| `/card#<token>` | Add to Google Wallet / Save to simulated wallet (test) | customer | `POST /api/public/card/save` | `wallet_classes`, `wallet_refs`, provider upsert, `members.wallet_synced_version` |
| `/card` | Book your next visit | customer | `POST /api/public/card/booking` | `booking_clicks` row; opens shop https link (`noopener`) |
| `/card` | Refresh / Try again | customer | `POST /api/public/card` | none |
| `/card` | Delete my card | customer | `POST /api/public/card/delete` | member scrubbed, outbox superseded, pass expired, audit |
| `/mock-wallet?object=` | (viewer) | anyone with object id | `GET /api/public/mock-wallet/:id` | none; staging/mock only (404 in prod) |
| `/staff` | Start camera / Camera view | staff/owner | — | camera permission (Permissions-Policy `camera=(self)`) |
| `/staff` | Or type the card code → Find card | staff/owner | `POST /api/t/:tid/lookup` | none (lookup never awards) |
| `/staff` | Receipt or till number + confirm paid visit | staff/owner | `POST /api/t/:tid/visits` (Idempotency-Key) | `visits`, `members.stamps/version`, `outbox`, `audit_events`, `checkout_timings` |
| `/staff` | Cancel — no stamp | staff/owner | — | none |
| `/staff` | Undo this visit | staff (≤30 min, own location) / owner | `POST /api/t/:tid/visits/:id/reverse` | visit reversed, stamp −1, outbox, audit |
| `/staff` | Redeem reward | staff/owner | `POST /api/t/:tid/redemptions` | `redemptions`, stamps −N, outbox, audit |
| `/staff` | Next customer | staff | — | resets screen |
| `/dashboard` | Edit card | owner | → `/create` | — |
| `/dashboard/qr`, `/qr-print` | Print counter QR / Open printable sign / Print / Copy (join link) | owner | `GET /api/t/:tid/program` | none |
| `/dashboard/staff` | Create invite link (+ Label) / Copy / Revoke / Remove | owner | `POST /api/t/:tid/invites`, `POST …/invites/:id/revoke`, `POST …/staff/:uid/revoke` | `invites`, `tenant_users.revoked_at`, audit |
| `/dashboard/activity` | Reverse (visit / redemption) | owner | `POST …/visits/:id/reverse`, `POST …/redemptions/:id/reverse` | ledger reversal, outbox, audit |
| `/dashboard` | Retry now (shown when pass updates failed) | owner | `POST /api/t/:tid/wallet/retry` then `POST /api/t/:tid/wallet/process` | dead jobs → pending, audit; pending jobs run now (rate-limited since HP-SEC-04) |
| `/dashboard` (mock mode only) | Rehearse a Wallet outage → Simulate 3 failures | owner | `POST /api/t/:tid/dev/mock-wallet-faults` | ⚠ global row (HP-SEC-02) |
| `/dashboard/data` | Download everything (JSON) / Download visits (CSV) | owner | `GET /api/t/:tid/export[?format=csv]` | audit `tenant.exported` |
| (API only, no UI yet) | owner deletes a card | owner | `POST /api/t/:tid/members/:id/delete` | as customer delete (tenant-scoped after HP-SEC-01 fix). ⚠ needs a UI control or removal from OpenAPI |
| `/dashboard/audit` | (view) | owner | `GET /api/t/:tid/audit` | none |
| `/privacy` | (view) | anyone | — | — |
| not found | Go home | anyone | — | — |

Missing by design (documented, not dead): shop deletion, account deletion, password reset, Apple Wallet download.
