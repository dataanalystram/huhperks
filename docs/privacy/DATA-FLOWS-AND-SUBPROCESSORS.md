# Data flows and subprocessors (draft for legal review)

Not legal advice and not a compliance statement. Roles below are the working assumption the product is built on; a lawyer must confirm them (see `docs/LEGAL-REVIEW.md`).

## Roles
| Data | Controller | Processor | Why |
|---|---|---|---|
| Customer card data (member code, stamps, visits, redemptions, booking taps) | **The shop** (each tenant) | **Huhbyte / HuhPerks** | The shop decides to run a loyalty card and its rules; HuhPerks runs it on the shop's instructions |
| Owner/staff account data (email, name, password hash, sessions, audit actor) | **Huhbyte** | Cloudflare (and Clerk if enabled) | HuhPerks decides how merchant accounts work |
| Shop business data (program, locations, logo) | The shop | Huhbyte | |
| Operational security data (rate-limit hashes, Workers logs) | Huhbyte | Cloudflare | Security of the service |

## Subprocessors
| Subprocessor | Role | What it receives | Where | When | Contract/notes |
|---|---|---|---|---|---|
| **Cloudflare, Inc.** (Workers, Static Assets, D1, Workers Logs) | Processor (sub-processor for shop data) | All stored data (D1); every HTTP request incl. client IP, user agent, URL paths; Workers Logs (invocation logs, `console.error` messages without bodies/tokens) | D1 created with **EU jurisdiction** (data at rest in EU). Edge processing is global (Cloudflare network). Workers Logs location per Cloudflare | Always | Cloudflare DPA (self-serve, part of Cloudflare terms) + SCCs for transfers — confirm acceptance on Ram's account |
| **Google LLC / Google Ireland** (Google Wallet API) | Processor for the pass issuance; Google is an independent controller for the user's Wallet app | Class: shop name, logo URL, accent, reward text/terms, booking + privacy links. Object: member id in the object id, member code (barcode), stamp count, state | Google infrastructure (global) | Only when a customer taps **Add to Google Wallet** and on later balance changes | Google Pay & Wallet Console terms; issuer account owned by Huhbyte; customer's own relationship with Google applies to their Wallet |
| **Clerk, Inc.** (optional, off by default) | Processor for owner/staff sign-in | Owner/staff email, name, sign-in events, IP | **US** | Only if `AUTH_PROVIDER=clerk` | Needs Clerk DPA + transfer mechanism (EU-US DPF / SCCs); currently NOT used (`AUTH_PROVIDER` unset → native) |
| GitHub (Microsoft) | Not a processor of personal data | Source code only; no customer data, no secrets | US | — | CI uses synthetic data |

No analytics, advertising, email, SMS, or payment providers.

## Flows
1. **Join** (customer phone → Worker → D1): browser generates a 32-byte card token, POSTs it in the JSON body with the join code; D1 stores only `sha256(token)` + a random member code. IP is used transiently for rate limiting.
2. **Card view / delete**: token sent in body (never URL), matched by hash.
3. **Save to Google Wallet**: Worker upserts class+object at Google, returns a signed Save link (JWT, RS256) referencing the object; customer's phone opens `pay.google.com`.
4. **Stamp / undo / redeem** (staff phone → Worker → D1): staff session cookie; ledger + outbox in one batch; outbox job pushes the new balance to Google (cron every 5 min + immediate attempt).
5. **Owner export**: JSON/CSV download to the owner's device; member codes truncated to last 4 chars; no token hashes, no password hashes.
6. **Backups**: operator runs `tests/security/restore-drill.sh` → D1 export → AES-256 + HMAC encrypted file on the operator's machine (see `docs/runbooks/BACKUP-RESTORE.md`).
