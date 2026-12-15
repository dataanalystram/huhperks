# HuhPerks

HuhPerks by Huhbyte: Android-first Google Wallet stamp cards for independent shops. A Cloudflare Worker (Hono + D1)
serves a React app; shops design a card, customers join from a QR code and save the card to Google Wallet.

**Agents and new contributors: read [`AGENTS.md`](AGENTS.md) first** (architecture map, commands, gates, hard rules).
Docs index: [`docs/README.md`](docs/README.md).

## Run it locally in one step

You need **Node 22** (22.19 or newer) and git. Then:

```sh
git clone https://github.com/dataanalystram/huhperks.git && cd huhperks
npm run setup        # install, local secrets, build, local database, demo shop — prints the URLs and sign-in
npm run dev:local    # start the app on http://localhost:8788 (Ctrl+C to stop)
```

That's it. Sign in at http://localhost:8788/signin with the **demo owner** email and password `npm run setup` printed
(the password is random, made on your machine, and kept in `.wrangler/huhperks-demo.json`). The demo shop is
**Open Shelf Books** with five made-up customers; Niamh's card is full, so you can try giving a reward at the counter.

Or skip your machine entirely: [![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/dataanalystram/huhperks?quickstart=1)
— the codespace runs `npm run setup` once and starts the app; the HuhPerks app port (8788) opens in your browser.

| Command | What it does |
|---|---|
| `npm run setup` | One-time (and safe to re-run): checks Node, `npm ci`, creates `.dev.vars` with random local-only secrets, builds the web app, applies the local D1 migrations, seeds the demo shop. Flags: `--reset-db` (fresh local database), `--skip-install`, `--no-seed`. |
| `npm run dev:local` | Builds the web app, applies any new migrations, runs the Worker on :8788, prints the URLs. `--no-build` to skip the build, `--watch` to rebuild the web app on every change. |
| `npm run doctor` | Read-only check of Node, dependencies, `.dev.vars`, build, local D1, port 8788, the network call Turnstile needs, Playwright. Prints a fix for each problem. |
| `npm run seed:demo` | Seeds (or re-uses) the demo shop against the running app. |
| `npm run e2e:smoke` | Short Playwright check against the running app (needs `npx playwright install chromium` once). |
| `npm run proto` | Serves the `chatgpt/` prototype (the design reference the card code is ported from) on http://localhost:4173. |

Everything runs on your machine: a local D1 (SQLite under `.wrangler/`), the simulated Wallet (no Google calls) and
Cloudflare's public always-pass Turnstile **test** keys from `wrangler.jsonc`. The one outside call is that Turnstile
test check, so sign-in needs an internet connection. Real Google Wallet keys are optional (see below).
Port 8787 is deliberately left free; HuhPerks uses 8788 (`PORT=8790 npm run dev:local` for another).

Something wrong? `npm run doctor`. Fresh start: `npm run setup -- --reset-db`.

### Manual steps (what `npm run setup` does)

```sh
npm ci                                            # exact versions from package-lock.json
cp .dev.vars.example .dev.vars                    # then fill the two empty secrets with long random values
npm run build                                     # the Worker serves dist/client
npx wrangler d1 migrations apply DB --local       # same as: npm run db:migrate:local
npx wrangler dev --port 8788 --var APP_ORIGIN:http://localhost:8788   # same as: npm run worker:dev
```

After changing front-end code run `npm run build` again (wrangler dev reloads the Worker by itself), or use
`npm run dev:local -- --watch`. After pulling new migrations, `npm run dev:local` applies them on start.

### Environment variables (names only)

Local defaults live in `wrangler.jsonc` `vars` and need nothing from you. Secrets and overrides go in `.dev.vars`
(created by `npm run setup` from `.dev.vars.example`; git-ignored, never commit it):

| Name | What it does locally |
|---|---|
| `APP_ORIGIN` | Public origin used in links and QR codes. `dev:local` passes `http://localhost:8788` (the forwarded https URL in Codespaces). |
| `APP_ENV` | `local` |
| `WALLET_MODE` | `mock` (simulated Wallet). `auto` needs the three Google variables below. |
| `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SA_EMAIL`, `GOOGLE_WALLET_SA_KEY` | Only for real Google Wallet passes (secrets; see `docs/GOOGLE-WALLET-SETUP.md`). |
| `SIGNUP_ENABLED` | `true` locally. |
| `AUTH_PROVIDER`, `CLERK_PUBLISHABLE_KEY`, `CLERK_JWT_KEY`, `CLERK_ISSUER` | Optional Clerk sign-in (off by default; native email + password). |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Human check; local uses Cloudflare's public test keys. |
| `APPLE_WALLET_ENABLED` | `false` (Apple Wallet needs an Apple developer account). |
| `WEBHOOK_SIGNING_MASTER`, `IP_HASH_PEPPER` | Secrets; `npm run setup` writes random local-only values to `.dev.vars`. |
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

On a machine without Playwright's browsers run `npx playwright install chromium` once. Where the Playwright CDN is blocked the
browser comes from a system package: set `CHROMIUM_PATH`, `LD_LIBRARY_PATH` and `NO_PROXY=localhost` as in
`playwright.config.ts`.

### Useful scripts

- `node scripts/backgrounds.mjs` re-encodes the designer background photos listed in `src/themes/backgrounds.json`.
- `node scripts/wallet-themes.mjs` re-renders the pre-rendered Wallet themes listed in `src/themes/wallet-themes.json`.
- `node scripts/check-theme-urls.mjs` checks every published Wallet artwork URL still answers (run after a staging deploy).

Staging and production deploys are in `docs/RUNBOOK-deploy.md` (production needs Ram's approval).
