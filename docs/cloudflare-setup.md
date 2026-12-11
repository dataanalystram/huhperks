# Cloudflare setup — HuhPerks

Account `3a319edacac176a5c9a271bd951a6af8` (workers.dev subdomain `somarajuramprasadie`). **Workers Free plan only.** Nothing here needed a payment method. Checked and updated 11 Dec 2026.

**Not done, by rule:** no production Worker, no DNS change, no route / custom domain, no `wrangler secret put --env production` (that would create the production Worker), nothing on `huhbyteai.com`.

## 1. Resources

| Resource | Env | Id / name | Purpose | Free plan |
|---|---|---|---|---|
| Worker `huhperks-staging` | staging | `huhperks-staging.somarajuramprasadie.workers.dev` (version ids: see `PROGRESS.md`) | Staging app, synthetic data only, `WALLET_MODE=mock` | Free (100k req/day) |
| Worker `huhperks-production` | production | **not created** | Will serve `perks.huhbyteai.com` after approval | Free |
| D1 `huhperks-staging` | staging | `3ad36d54-f43b-4876-b3aa-9197953dc6b7` (jurisdiction **eu**) | Staging database | Free (5 GB, 5M rows read/day) |
| D1 `huhperks-production` | production | `c226cf3f-0c16-4030-b12a-fd4bef9d9625` (jurisdiction **eu**, region EEUR) | Production database. Created empty 11 Dec 2026, migration `0001_init.sql` applied. No Worker bound yet; no data. | Free |
| D1 `huhperks-local` | local | `00000000-…` placeholder (Miniflare file in `.wrangler/`) | Local dev only | n/a |
| Rate limiting binding `RL_AUTH` | local / staging / production | namespace `1001` / `2001` / `3001` | Sign-up + sign-in: 10 per 60 s per hashed IP | Free (Workers Rate Limiting binding is on all plans) |
| Rate limiting binding `RL_JOIN` | local / staging / production | namespace `1002` / `2002` / `3002` | Customer join: 20 per 60 s per hashed IP | Free |
| Rate limiting binding `RL_STAMP` | local / staging / production | namespace `1003` / `2003` / `3003` | Stamp + redeem: 60 per 60 s per staff user | Free |
| Turnstile | local + staging | Cloudflare **test** site key `1x00000000000000000000AA`, test secret `1x0000000000000000000000000000000AA` (public, documented values) | Bot check on sign-up, sign-in, join | Free |
| Turnstile | production | **not created** — needs a widget for `perks.huhbyteai.com` | Real bot check | Free (managed mode, up to 20 widgets) |
| Cron trigger `*/5 * * * *` | staging (+ production on deploy) | — | Wallet outbox retries, pruning of rate-limit / idempotency / session rows | Free (5 crons per account on Free) |
| Workers Logs | all | `observability.logs.invocation_logs=false` | Console logs only (no tokens or member codes); request/invocation logs **off** (invite tokens sit in URL paths, HP-SEC-06); query strings redacted | Free (200k log events/day) |

The existing `huhbyte-landing`, `huhqueue-proxy`, the `huhbyteai.com waitlist` Turnstile widget and the other D1 databases belong to other projects and were not touched.

### Defence in depth on limits
The rate-limiting bindings are per-colo and eventually consistent, so they are a cheap first gate against bursts. The D1 fixed-window limits (`src/worker/http/ratelimit.ts`: sign-up 5/h, sign-in 10/15 min, join 20/10 min, staff writes 120/min, …) still run behind them as the durable, global limit. If a deploy ever rejected the `ratelimits` field, removing it leaves the D1 limits in charge (code treats a missing binding as "skip this gate").

### Turnstile behaviour
- Browser: `src/web/lib/turnstile.ts` renders the widget (`appearance: interaction-only`) on the sign-up/sign-in form and the join page; the token goes in the JSON body as `turnstileToken`, single-use, widget reset after each submit.
- Worker: `src/worker/http/turnstile.ts` calls Siteverify before any other work in the handler. No header, query flag or env switch skips it.
- With a real widget the Worker also checks `hostname == APP_ORIGIN host` and `action` (`signup` / `login` / `join`).
- Production **fails closed**: a missing secret, or one of Cloudflare's test secrets, makes sign-up / sign-in / join answer `503 HUMAN_CHECK_UNAVAILABLE`, and `/api/config` hides the site key.
- Staging keeps the always-pass test keys so `tests/security/staging-live.test.mjs` can run unattended against the real Siteverify endpoint. Staging therefore has **no real bot protection** — it is synthetic-data only.

### Other settings
- `compatibility_date: 2026-12-01` (newest date the pinned `workerd 1.20261201` supports), `nodejs_compat`.
- Branded HTML 404 / 500 pages for non-API paths (`src/worker/http/error-page.ts`); API errors stay JSON.
- `preview_urls: false` on staging and production; `workers_dev: false` on production (one canonical origin).
- CSP widened only for `https://challenges.cloudflare.com` (script-src + frame-src), in the Worker and in `public/_headers`.

### Skipped
| Item | Why |
|---|---|
| Cloudflare Access / Zero Trust | Can ask for a payment method on sign-up; not needed (owner auth is in-app). |
| Workers Paid features (Queues, Durable Objects beyond free, Logpush, higher CPU) | Paid / not needed for the pilot. |
| Static Assets upload from the sandbox | Not paid — the sandbox proxy breaks the assets-upload JWT (401). Staging uses `wrangler.embedded.jsonc` (SPA embedded in the Worker bundle). Production should use the normal Static Assets config from a normal machine or CI. |

## 2. Production deploy — exact steps, NOT executed (needs Ram's approval)

Run from a normal machine or CI with a Cloudflare API token scoped to this account (Workers Scripts:Edit, D1:Edit, Turnstile:Edit, and Zone `huhbyteai.com` → Workers Routes:Edit + DNS:Edit only for the custom domain step).

1. **Pre-flight**: `docs/RELEASE-CHECKLIST.md` complete; CI green; `staging-security` green on the same commit; `npm ci && npm run typecheck && npm test`.
2. **Production D1** — already exists (`c226cf3f-0c16-4030-b12a-fd4bef9d9625`, EU) with migrations applied. Before deploy, re-run to pick up any newer migration:
   ```bash
   npx wrangler d1 migrations apply huhperks-production --remote --env production
   ```
3. **Turnstile widget** (free): Dashboard → Turnstile → Add widget → name `huhperks-production`, hostname `perks.huhbyteai.com` only, mode **Managed**, pre-clearance off. Put the **site key** (public) in `wrangler.jsonc` → `env.production.vars.TURNSTILE_SITE_KEY`, commit.
4. **Deploy the Worker first, without secrets** (this creates `huhperks-production`; sign-up/sign-in/join answer 503 until step 5, by design):
   ```bash
   npm run build
   npx wrangler deploy --env production        # Static Assets config (wrangler.jsonc)
   ```
   Note: `routes` in `env.production` contains the custom domain, so this same command also performs step 6. If Ram wants to approve the domain separately, temporarily remove the `routes` entry for this first deploy.
5. **Secrets** (never in repo/chat; paste at the prompt):
   ```bash
   npx wrangler secret put TURNSTILE_SECRET_KEY    --env production
   npx wrangler secret put GOOGLE_WALLET_ISSUER_ID --env production
   npx wrangler secret put GOOGLE_WALLET_SA_EMAIL  --env production
   npx wrangler secret put GOOGLE_WALLET_SA_KEY    --env production
   ```
6. **Custom domain `perks.huhbyteai.com`** (pending Ram's approval): with `routes: [{ "pattern": "perks.huhbyteai.com", "custom_domain": true }]` the deploy creates exactly one proxied record `perks` in the `huhbyteai.com` zone plus an edge certificate. Apex, `www`, MX/SPF/DKIM/DMARC, nameservers and existing routes are untouched. Dashboard alternative: Workers & Pages → `huhperks-production` → Settings → Domains & Routes → Add → Custom domain.
7. **Smoke (read-only)**: `curl https://perks.huhbyteai.com/healthz` → `{"ok":true,"env":"production","walletMode":"google"}`; `/api/config` shows a non-null `turnstileSiteKey`; HSTS + CSP headers present; sign-in page renders the widget. No synthetic data on production.
8. **Rollback**: `npx wrangler rollback --env production`; remove the custom domain (record goes with it); D1 restore per `runbooks/BACKUP-RESTORE.md` into a new database.

See also `RUNBOOK-deploy.md` (full runbook) and `FREE-PLAN-AND-COSTS.md`.

## 3. Staging deploy (what the agent runs)
```bash
npm run build && node scripts/embed-assets.mjs
npx wrangler deploy -c wrangler.embedded.jsonc --env staging
npx wrangler d1 migrations apply huhperks-staging --remote --env staging   # if a new migration exists
STAGING_URL=https://huhperks-staging.somarajuramprasadie.workers.dev node --test tests/security/staging-live.test.mjs
```
