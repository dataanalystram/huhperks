# HuhPerks threat model (draft v1, 11 Dec 2026)

Status: draft written from the code at `c5c270f`; an owner (Ram) must read and confirm. Format follows `cloudflare/security-audit-skill` THREAT-MODEL.md. Statements marked *(assumed)* are not visible in the repo.

## System
Cloudflare Worker (Hono) + Workers Static Assets/embedded SPA + one D1 database per environment (EU jurisdiction). Google Wallet REST API as the only outbound provider (mock adapter on staging). Optional Clerk (US) for owner/staff sign-in. Customers have no account: a 32-byte card token generated in their browser is the only credential for their card.

## Principals and trust levels
| Principal | Credential | May do |
|---|---|---|
| Anonymous visitor | none | landing, join page for a known join code, privacy page |
| Customer | card token (in `localStorage`, sent in JSON body only) | view own card, save to wallet, open shop booking link, delete own card |
| Staff | session cookie + `tenant_users(role=staff, location)` | look up card by code, record paid visit, undo own-location visit ≤30 min, redeem reward |
| Owner | session cookie + `tenant_users(role=owner)` | everything for their shop: program, status, locations, staff/invites, activity, audit, export, delete member, wallet retry/process |
| Operator (Ram) | Cloudflare account, wrangler secrets, GitHub | deploy, D1 export, secrets |
| Google Wallet | service account (ours) | receives class/object bodies |

## Assets
1. Stamp balances and reward state (money-like value for the shop).
2. Card tokens (bearer credentials for a card) and member codes (barcode; lets staff find a card).
3. Owner/staff credentials and sessions.
4. Google service-account private key (can issue/alter passes for the issuer).
5. Shop business records (visits, redemptions, audit) — personal data under GDPR.
6. Availability of the shared issuer quota and D1 daily free-plan limits.

## Attacker goals → controls → evidence
| # | Threat (from the brief) | Control | Evidence |
|---|---|---|---|
| T1 | **Untrusted QR URLs** (fake QR stuck over the shop's) | Join QR carries only an opaque join code; join page shows shop name+logo first; no credentials ever requested from customers; booking links `https:` only | `src/worker/routes/public.ts`; live test "counter QR never awards" |
| T2 | **Compromised/rogue staff** | Staff cannot change program, staff, exports, or reverse redemptions; undo limited to 30 min and own location; every action audited with actor | live test "staff cannot do owner actions" (11 routes → 403); `ledger.ts` audit rows |
| T3 | **Cross-shop exposure** | `requireRole` on every `/api/t/:tid/*`; `tenant_id` in every query; composite FKs; 404 for foreign ids | live cross-tenant tests; HP-SEC-01 found and fixed; Semgrep tenant rule in CI |
| T4 | **Duplicate claims** (double stamp, double redeem) | `UNIQUE(tenant_id, location_id, checkout_ref)`, `UNIQUE(tenant_id, redemption_ref)`, guarded single-batch transitions, Idempotency-Key | integration tests (concurrent submits, replays); live duplicate-checkout test |
| T5 | **Unauthorized reversal/redemption** | redemption reverse = owner only; visit reverse checks stamps not already spent; reversal ids unique | `ledger.ts`; integration tests |
| T6 | **Lost/leaked keys** | Google key only as wrangler secret, never in repo/bundle/logs; endpoint overrides ignored in prod (HP-SEC-03); rotation runbook | gitleaks CI; live bundle scan; `docs/runbooks/INCIDENT-AND-KEY-ROTATION.md` |
| T7 | Customer link used as staff authority | Card token is never accepted by merchant routes | live test (body, Bearer, forged cookie → 401) |
| T8 | CSRF / clickjacking | Origin check on every unsafe method, JSON-only bodies, no CORS, `frame-ancestors 'none'` | live CSRF test; headers test |
| T9 | XSS stealing card tokens from `localStorage` | CSP `script-src 'self'`, no `dangerouslySetInnerHTML`, `<`/`>` rejected in program text, logos raster-only and sandboxed | Semgrep; headers test |
| T10 | Account takeover of owners | PBKDF2, 10-char minimum, Turnstile on sign-in/sign-up (production fails closed without a real key), edge + D1 login rate limits, session rotation on sign-in/password change, `__Host-` cookie | HP-SEC-07/08 open items |
| T11 | Resource exhaustion of free plan | Workers Rate Limiting bindings (RL_AUTH/RL_JOIN/RL_STAMP) in front of D1 rate limits per IP/user; Turnstile on join; body caps, logo cap | HP-SEC-04 fixed; no load test run |

## Wanted (report these)
Any cross-tenant read or write; any way to change a stamp balance without a staff/owner session of that shop; any path where a card token or join code grants more than its stated rights; secrets in repo/bundle/logs; Wallet balance going backwards (stale overwrite).

## Not wanted
Missing best-practice headers with no reachable effect; self-impact by an owner on their own shop; staging-only mock behaviour unless it crosses tenants.

## Validation
Reproduce with synthetic tenants only: `npm test` (local D1) or `node --test tests/security/staging-live.test.mjs` against staging. Never against production or real shops.
