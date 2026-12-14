# huhperks
HuhPerks by Huhbyte: Android-first Google Wallet stamp cards for independent shops (private)

## Run locally

Needs Node 20+ and npm. Everything below runs on your machine only: a local D1 (SQLite under `.wrangler/`), the
mock Wallet (no Google calls) and Cloudflare's public always-pass Turnstile test keys from `wrangler.jsonc`.

```sh
git clone https://github.com/dataanalystram/huhperks.git && cd huhperks
git checkout build/v3.2-fixes            # or the branch you are testing
npm ci                                   # exact versions from package-lock.json

# 1. Local database: applies every file in migrations/ (0001 … 0009) to the local D1 named DB
npx wrangler d1 migrations apply DB --local          # same as: npm run db:migrate:local

# 2. Build the web app (the Worker serves dist/client)
npm run build

# 3. Start the Worker on port 8788 (keep 8787 free)
npx wrangler dev --port 8788 --var APP_ORIGIN:http://localhost:8788   # same as: npm run worker:dev
```

Open http://localhost:8788, choose **Make your card**, sign up with any email and password (sign-up is on locally),
then open your join link from **Today** on a phone-sized window to join as a customer.

After changing front-end code run `npm run build` again (wrangler dev reloads the Worker by itself). After pulling new
migrations run step 1 again; it only applies the new files.

### Environment variables (names only)

Local defaults live in `wrangler.jsonc` `vars` and need nothing from you. To override one, put it in `.dev.vars`
(git-ignored; never commit it):

| Name | What it does locally |
|---|---|
| `APP_ORIGIN` | Public origin used in links and QR codes. Pass `http://localhost:8788` (as above). |
| `APP_ENV` | `local` |
| `WALLET_MODE` | `mock` (simulated Wallet). `auto` needs the three Google variables below. |
| `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SA_EMAIL`, `GOOGLE_WALLET_SA_KEY` | Only for real Google Wallet passes (secrets; see `docs/GOOGLE-WALLET-SETUP.md`). |
| `SIGNUP_ENABLED` | `true` locally. |
| `AUTH_PROVIDER`, `CLERK_PUBLISHABLE_KEY`, `CLERK_JWT_KEY`, `CLERK_ISSUER` | Optional Clerk sign-in (off by default; native email + password). |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Human check; local uses Cloudflare's public test keys. |
| `APPLE_WALLET_ENABLED` | `false` (Apple Wallet needs an Apple developer account). |
| `WALLET_HERO_MOTION_TENANTS` | Optional staging-only animated hero test. |

### Tests

```sh
npm run typecheck                 # TypeScript, no emit
npx vitest run                    # unit + integration (Workers runtime, in-memory D1 with all migrations)
npm run test:unit                 # unit only
npm run test:int                  # integration only

# End to end (Playwright) against the dev server on 8788: desktop, Pixel 7 and iPhone 14 sized projects
E2E_BASE_URL=http://localhost:8788 npx playwright test
E2E_BASE_URL=http://localhost:8788 npx playwright test --project=phone
```

On a machine without Playwright's browsers run `npx playwright install chromium` once. In the Hark sandbox the
browsers come from cached packages: set `CHROMIUM_PATH`, `LD_LIBRARY_PATH` and `NO_PROXY=localhost` as in
`playwright.config.ts`.

### Useful scripts

- `node scripts/backgrounds.mjs` re-encodes the designer background photos listed in `src/themes/backgrounds.json`.
- `node scripts/wallet-themes.mjs` re-renders the pre-rendered Wallet themes listed in `src/themes/wallet-themes.json`.
- `node scripts/check-theme-urls.mjs` checks every published Wallet artwork URL still answers (run after a staging deploy).

Staging and production deploys are in `docs/RUNBOOK-deploy.md` (production needs Ram's approval).
