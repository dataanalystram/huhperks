# v2 rebuild (branch build/v2-arcade) — checklist

Direction (Ram, 12 Dec 03:43): arcade look only on the public landing; the signed-in app, card studio, wizard and customer pages follow the reference product's layout and UX in a neutral, token-driven HuhPerks theme (`src/web/app/theme.css`). Schema first, then tab by tab, each finished and tested before the next.

- [x] Data model v2: `migrations/0002_v2_modules.sql`, `docs/data-model-v2.md`, zod schemas `src/shared/schemas/*`, tests (unit 16, integration 5)
- [x] v2 API (`src/worker/routes/v2.ts` + merchant.ts changes) + OpenAPI + 14 integration tests
- [x] App shell: neutral theme tokens, top nav Today/Customers/Messages/Card/Shop + "Stamp a card", phone bottom nav with Stamp button
- [x] Today (`/app`) — e2e `e2e/v2.spec.ts` "Today"
- [x] Stamp a card (`/app/stamp`) — find, +1/+2/+3, regular banner, cooldown "Stamp again", reward / spin, undo — e2e "Stamp" ×2
- [x] Customers list + detail — e2e "Customers"
- [x] Messages (drafts only; sending off until Wallet live mode) — e2e "Messages"
- [x] Card hub + designer (8 kinds, all parts) + What they earn + When it is full + Join page + Posters — e2e: one per kind (8) + parts + sub-pages
- [x] Numbers — e2e "Numbers"
- [x] Shop hub + Shop details, Reviews, Counter tablet, Bring a friend, Team, Locations, Account, Plan — e2e "Shop hub and every sub-page"
- [ ] Public join / card pages in the shop's design
- [ ] Signed-out onboarding wizard (12 steps per kind)
- [ ] Arcade landing (prototype port)
- [ ] Tests, sloplint, screenshots, staging redeploy, live security suite

Reused from the ChatGPT prototype (`chatgpt/` on main @ 8713086): stamp symbol paths (`app.js stampSymbols`), background line art (`card-design.js cardPatternPaths`), WCAG ink pick (`cardTextInk` = `inkOn`), 6 of the 20 card background WebPs (Ram's own art), kind list / coverflow interaction model (`card-kind.js`), money-in-cents rule (`program-rules.js`).

# HuhPerks build progress

Branch `build/v1` → draft PR to `main` (never merged by the agent).

## 2026-12-11
- 16:45 GMT Repo `dataanalystram/huhperks` (private) created. Form & Fringe prototype search: no repo, code or workspace file found under dataanalystram / laxmanprasadsomaraju (repo names, code search for `walletobjects`, `loyaltyObject`, "Form & Fringe", memory). Gap documented in docs/OPEN-ISSUES.md; built from the brief.
- 17:05 Phase 1 done: D1 schema (migrations/0001_init.sql), shared rules engine, program validation, ledger (visit/undo/redeem/redeem-undo) as single D1 batches with guarded statements, versioned wallet outbox with leases + bounded retry, Google Wallet adapter (Class/Object, RS256 save JWT, token cache, error classification) and D1-backed mock adapter with fault injection. 39 unit + 27 D1 integration tests green.
- Phase 2 (`6ebeec3`): Hono API — sessions, roles, invites, CSRF/origin guard, D1 rate limits, idempotency keys, secure headers, logo validation, export, OpenAPI + parity test. Google adapter exercised inside the Worker with Google endpoints intercepted (`67cd83e`; mocks, not live Google).
- Phase 4 UI (`5394ddf` → `f9e2414`): landing, template picker, brand/reward editor with Google/web/Apple("design preview") previews, launch checklist, customer join/card, staff counter, owner dashboard on the Astryx HuhPerks theme; several visual-review passes; Playwright flow + edge specs (desktop, Pixel 7, iPhone 14 viewport in Chromium).
- Auth ADR-001 (`ff1057f`): native email+password default, Clerk adapter behind a flag (off). Staging on `huhperks-staging.somarajuramprasadie.workers.dev` with EU D1, embedded-asset deploy (`wrangler.embedded.jsonc`, sandbox cannot upload Static Assets).
- Security track merged (`437ad1c`): audit + fixes HP-SEC-01/03/04/05, CI (`ci`, `security`, manual `staging-security`), threat model, privacy drafts, runbooks, evidence matrix, CTA inventory.
- 19:10 GMT `1e21cfd` landing desktop hero padding (clears sloplint REFLEX 44c "hero past the 1440×900 fold").
- 19:20 Cloudflare setup (`85ff81a`, details in `docs/cloudflare-setup.md`):
  - Production D1 `huhperks-production` created, **EU**, id `c226cf3f-0c16-4030-b12a-fd4bef9d9625`, `0001_init.sql` applied. No production Worker, no secrets, no route/DNS.
  - Workers Rate Limiting bindings `RL_AUTH` (sign-up/sign-in 10/60 s/IP), `RL_JOIN` (20/60 s/IP), `RL_STAMP` (60/60 s/user) per env (namespaces 1001-3 local, 2001-3 staging, 3001-3 production); accepted on the Free plan; D1 limits still behind them.
  - Turnstile on sign-up, sign-in, join. local/staging/CI: Cloudflare's always-pass test keys; production fails closed without a real key and refuses test keys. No bypass header/flag.
  - Workers Logs: invocation logs off, console logs on, query strings redacted (HP-SEC-06). Branded HTML 404/500. `compatibility_date` 2026-12-01.
  - Skipped: Cloudflare Access (may need a card), anything paid.
- 19:35 Staging redeployed (embedded config) — version `92606e67-9662-48e9-b383-d97ff6d9bb46`; live security suite 16/16 against it.
- 19:50 Fix: the owner sign-up/sign-in form sent **two** requests per press (Astryx `clickAction` + form `onSubmit`); harmless before, but Turnstile tokens are single-use. Now one request per press (e2e asserts exactly one `/api/auth/signup`).
- 20:05 Staging redeployed — **current version `85688bf4-0da6-4ab0-a139-f23e4bc2ff31`**. Live security suite **16/16** (now also asserts a join without a Turnstile token is refused). Staging UI smoke through the proxy with the **real** Turnstile widget (test site key): landing, create, sign-up, dashboard, phone join, phone counter 0→1, branded 404 — 10/10 PASS, no page errors.
- Tests: typecheck clean; vitest **117/117** (39 unit + 78 D1 integration, incl. new `edge-security.test.ts`); Playwright with `SHOTS=1` **10 passed, 2 skipped** (re-run after the sign-up fix: same) (keyboard test is desktop-only) across desktop / Pixel 7 / iPhone 14 viewport, against local `wrangler dev` on :8788.
- sloplint (hallmark `04977e1`, render tier, 19 URLs in 5 groups, run before the sign-up fix, which has no visual change): **0 FAIL, 1 REFLEX, 6 WARN**. REFLEX = 39b on `/create` template tiles (pre-existing, OPEN-ISSUES T5). WARN = F19 four font weights (×3), F26 heading stub at 375 px (×3). Landing REFLEX 44c is gone; staff counter clean.
- Still blocked (unchanged): no Google issuer credentials → no live Google Wallet / Android acceptance (mocks only, never claimed verified); production deploy + `perks.huhbyteai.com` wait for Ram's approval; legal review of privacy drafts.
