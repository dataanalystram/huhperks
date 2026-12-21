# Deploy and rollback runbook — `perks.huhbyteai.com`

**Nothing in this file has been executed for production.** Resource ids, Turnstile and rate-limit setup: `cloudflare-setup.md` (production D1 `huhperks-production` = `c226cf3f-0c16-4030-b12a-fd4bef9d9625`, EU, created and migrated 11 Dec 2026 — step 1 below is done; no Worker exists yet). Production deploy and every DNS change need Ram's explicit approval. Staging (`huhperks-staging.somarajuramprasadie.workers.dev`) is the only deployed environment.

Facts checked 11 Dec 2026: `huhbyteai.com` is on Cloudflare nameservers (`art.ns.cloudflare.com`, `danica.ns.cloudflare.com`); `perks.huhbyteai.com` does not exist yet (NXDOMAIN). Nothing below touches the apex, email records (MX/SPF/DKIM/DMARC), nameservers, or existing routes.

## 0. Pre-flight (all must be true)
- [ ] `docs/RELEASE-CHECKLIST.md` complete; CI (`ci`, `security`) green on the commit; `staging-security` run green on staging with that commit.
- [ ] Ram approved: production D1 creation, the custom domain, Google issuer secrets, and `SIGNUP_ENABLED` value.
- [ ] Encrypted backup procedure tested (`docs/runbooks/BACKUP-RESTORE.md`).
- [ ] Workers **Free** plan confirmed (no payment method needed for anything below).

## 1. Create production D1 (EU) — needs approval
```bash
npx wrangler d1 create huhperks-production --jurisdiction eu
# copy the printed database_id into wrangler.jsonc env.production.d1_databases[0].database_id (replace CREATE_ON_APPROVAL)
npx wrangler d1 migrations apply huhperks-production --remote --env production
```

## 2. Secrets (never in repo, never in chat) — needs approval
`wrangler secret put` creates the Worker if it does not exist, so run this only after the first approved production deploy (see `cloudflare-setup.md` §2).
```bash
npx wrangler secret put TURNSTILE_SECRET_KEY    --env production   # real widget only; test keys are refused in production
npx wrangler secret put GOOGLE_WALLET_ISSUER_ID --env production
npx wrangler secret put GOOGLE_WALLET_SA_EMAIL  --env production
npx wrangler secret put GOOGLE_WALLET_SA_KEY    --env production   # paste PKCS#8 PEM from the JSON key, then delete the local JSON file
```
Do **not** set `GOOGLE_WALLET_API_BASE` / `GOOGLE_OAUTH_TOKEN_URL` in production (ignored there since HP-SEC-03 anyway).

## 3. DNS / custom domain — for Ram to approve, not executed
`wrangler.jsonc` declares `routes: [{ pattern: "perks.huhbyteai.com", custom_domain: true }]`. On `wrangler deploy --env production`, Cloudflare **creates one proxied DNS record for `perks` only** in the `huhbyteai.com` zone and issues an edge certificate. No other record changes.

Approval request to Ram (copy as is):
> Create Workers Custom Domain `perks.huhbyteai.com` → Worker `huhperks-production`. Adds one proxied record `perks` (managed by Workers). Does not change apex, `www`, MX/SPF/DKIM/DMARC, nameservers or existing routes. Rollback: delete the custom domain in Workers → Settings → Domains & Routes (record is removed with it).

Alternative if Ram prefers to add the record by hand: Dashboard → huhbyteai.com → Workers Routes is NOT needed; use Workers & Pages → huhperks-production → Settings → Domains & Routes → Add → Custom domain → `perks.huhbyteai.com`.

Checks after DNS: `https://perks.huhbyteai.com/healthz` returns `{"ok":true,"env":"production","walletMode":"google"}`; HTTPS only (HSTS header present); SSL/TLS mode for the zone stays as Ram has it (custom domains always use Full (strict) to the Worker).

## 4. Canonical origin and Wallet origin
- `APP_ORIGIN=https://perks.huhbyteai.com` (already in `env.production.vars`). The origin guard, cookies (`__Host-`), pass links (`/privacy`, `/media/*`) and the Save-to-Wallet JWT `origins` all use it — no other origin will work.
- Google Pay & Wallet Console: no origin allow-list is required for Save links signed by the service account, but the JWT `origins` claim must equal `APP_ORIGIN` (code does this).
- workers.dev for production stays **off** (`workers_dev: false`) so there is one canonical origin.

## 5. Deploy
```bash
git checkout <approved commit>
npm ci && npm run typecheck && npm test
npm run build
npx wrangler deploy --env production          # Static Assets config (wrangler.jsonc)
npx wrangler deployments list --env production # note the new version id
```
Smoke (no real customer): `/healthz`, `/` headers, `/api/config` shows `walletMode: google`, sign-in page loads. Run `staging-security` style checks only against staging; production gets read-only smoke checks.

## 6. Rollback
- **Code:** `npx wrangler rollback --env production` (previous version) or `npx wrangler rollback <version-id> --env production`. Free plan keeps the 100 most recent versions.
- **Schema:** migrations are additive by policy. If a migration must be undone, restore from the pre-deploy encrypted export into a **new** D1 and switch the binding (see BACKUP-RESTORE); never hand-edit production.
- **Domain:** remove the custom domain (step 3 rollback). Customers' existing Wallet passes keep working offline; links in them will 404 until restored.
- **Wallet:** pausing (`status=paused`) stops new joins; balances keep updating.

## 7. Staging deploy (already in use)
Staging uses **Workers Static Assets** (`wrangler.jsonc`, `assets.directory ./dist/client`) since ROADMAP-2 Phase 0b
(16 Dec 2026). Only Worker code counts against the 3 MiB Free limit (~270 KiB gzip; CI fails above 1 MiB).

| Where you deploy from | Command |
|---|---|
| A laptop or CI (normal network) | `npm run deploy:staging` (build + `wrangler deploy --env staging`) |
| A sandbox whose proxy injects the Cloudflare token | `npm run deploy:staging:sandbox` (build + `scripts/assets-preupload.mjs` + `wrangler deploy --env staging`) |
| Fallback: assets cannot be uploaded at all | `npm run deploy:staging:embedded` (embeds dist/client in the script, `wrangler.embedded.jsonc`; ~3050 KiB of 3072, so it will stop fitting soon) |

Why the sandbox needs a pre-upload: wrangler uploads asset files with a short-lived upload JWT, and an auth-injecting
proxy overwrites that header with the API token, so the upload answers 401. `assets-preupload.mjs` opens the upload
session through the proxy and sends the files directly with the JWT; wrangler's own session then finds nothing to
upload and deploys normally. It prints no secrets.

Page URLs: `not_found_handling` is `none`, so files are served by Cloudflare and every other GET reaches the Worker, which
returns the app shell with 200 for a known page (`src/shared/routes.ts`) and 404 for anything else. A missing
`/assets/*` or `/brand/*` file is a 404, never the HTML shell. Security headers: `public/_headers` for files, the Worker's
`secureHeaders` for everything it answers. Staging uses `WALLET_MODE=auto` with the separately scoped **demo issuer**
key (real Google Wallet, allow-listed test accounts only).

After every staging deploy run `node scripts/check-theme-urls.mjs`: every Wallet artwork URL ever published must still answer 200 image/png (saved passes keep their old URL). Never delete a theme id from `scripts/wallet-themes.mjs` while passes may use it.

## 8. Wallet hero v5 (roadmap3): a deploy never re-draws passes already saved
From roadmap3 every stamp-like card (stamps, spin) gets the v5 hero, the editor preview band drawn by the Worker
(`google.ts heroTheme()` returns no theme art for them). Passes already in customers' wallets keep the picture they
have until something re-pushes their object. **Deploying re-pushes nothing:**

- A Worker deploy runs no code against saved passes (there is no deploy hook) and `BODY_VERSION` stays at 4, so no
  class is forced to re-push.
- The 5-minute cron (`runMaintenance`) only advances refreshes a publish already started (`tenant_settings` section
  `wallet_refresh`) and pushes outbox jobs that are already queued. Automatic messages and campaigns use `addMessage`
  and never touch the hero.

A saved pass moves to the v5 hero only when, for that pass:

1. a stamp lands (counter, bonus or welcome stamp, Challenge check-in): its normal `wallet_sync` job carries the new hero;
2. the owner publishes a change to something the pass draws (`objectSignature` differs: colours, pattern, photo, stamp
   edge, halfway gift, face, stamp count...), which starts the bounded per-shop refresh. A publish that changes nothing
   the pass draws (terms only, or Done with no change) does not refresh passes;
3. the customer taps "Add to Google Wallet" again (`prepareSave` upserts the object with the current state);
4. the owner switches the card kind (card-switch carries balances and queues a sync).

The Wallet class body also changes shape (v5 hero URL at stamp 0; the Original artwork header `#151515`; the halfway
gift on the Reward line). Its stored hash no longer matches, so the class is re-PATCHed lazily, on the next of the
events above or a Shop details edit, never on deploy. The object's own hero overrides the class hero, so the class
re-push alone does not change the picture a customer sees.

Check before and after a deploy (read-only): `SELECT count(*) FROM tenant_settings WHERE section = 'wallet_refresh'`
and `SELECT status, count(*) FROM outbox GROUP BY status` should not jump because of the deploy itself.
