# AGENTS.md — HuhPerks

Guidance for AI coding agents (Claude Code, Codex, Cursor, Gemini) and human contributors. `CLAUDE.md` is an exact
copy of this file (`npm run agents:sync` rewrites it; CI fails when they differ). Read this first, then
[`docs/README.md`](docs/README.md) for everything else.

## 1. The product

**HuhPerks by Huhbyte** is a digital loyalty card for small independent shops (cafés, barbers, salons, bookshops) in
the EU, Android-first. An owner designs a card in the browser; customers scan a QR code at the counter, join on a
public page with no account, and save the card to **Google Wallet** (Apple Wallet is planned and off by default). Staff
stamp cards at the counter (camera scan or typed code); a full card shows a reward moment and is redeemed once.
Nine card kinds: stamps, challenge, spin, points, levels, prepaid, membership, visit pack, coupon.

- Runs entirely on **Cloudflare's free plan**: one Worker (Hono API + the built React app as static assets), D1 (SQLite,
  EU jurisdiction), Workers rate limiting, Turnstile. No paid services.
- Wallet modes: `mock` (simulated, the default locally and in tests), `google` (real passes; needs issuer secrets),
  `auto` (google when its secrets exist, otherwise mock; never mock in production).
- Environments: **local** (`wrangler dev`, local D1), **staging** (workers.dev, synthetic data only), **production**
  (`perks.huhbyteai.com`, NOT deployed; needs Ram's approval).
- The visual source of truth is Ram's prototype in `chatgpt/` (`npm run proto` serves it on :4173). Card faces, the
  reward moment, the kind showcase and the join page are **ported** from its code, not redrawn.

## 2. Run it

```sh
npm run setup        # Node check, npm ci, .dev.vars (random local secrets), build, local D1 migrations, demo shop
npm run dev:local    # http://localhost:8788  — prints the demo owner sign-in and the customer URLs
npm run doctor       # diagnoses the usual problems, with a fix for each
```

Node **22** (≥ 22.19; `.nvmrc`). Port **8788** only: 8787 is wrangler's default and belongs to other tools.
Demo data: shop **Open Shelf Books** (retail, 7 bag stamps, "Free accessory") and five synthetic customers. The demo
owner's password is random per machine and lives in `.wrangler/huhperks-demo.json` (git-ignored).
Fresh database: `npm run setup -- --reset-db`. Codespaces: `.devcontainer/` does all of the above on open.

## 3. Architecture map

```
src/
  worker/                      Cloudflare Worker (Hono). Entry: index.ts (routes, healthz, cron `scheduled`)
    routes/   auth.ts          sign-up/in/out, invites, password, recovery codes, account delete
              merchant.ts      /api/shops + /api/t/:tid/* core: programme, status, lookup, visits (stamps), rewards
              v2.ts            Today, Customers (CRM), Numbers, settings sections, automations, campaigns, team
              v5.ts            domain events (outbox), webhooks, integrations, own-photo media
              public.ts        customer side: join, my card, save to Wallet, delete, self-redeem (card token in body only)
              station.ts       counter tablet + rotating 20-second code
              apple.ts         Apple PassKit web service (404 unless APPLE_WALLET_ENABLED)
    services/                  business logic: programs, ledger (stamps/rewards), challenge(+jobs), wallet-save,
                               wallet-messages, wallet-auto, auto-run, outbox, webhooks, referrals, gifts, offers,
                               join-links, audience, report, export, retention, shop-delete, media, assets, schema
    wallet/                    provider.ts/index.ts (mode switch), google.ts (classes/objects, JWT save links),
                               mock.ts (simulated), hero-gen.ts (Google hero PNG drawn in the Worker from card-scene),
                               themes.generated.ts + theme-history.json (published artwork; folders are never pruned)
    http/                      security.ts (origin guard, headers), session.ts (cookies, requireRole),
                               ratelimit.ts, turnstile.ts, idempotency.ts
    auth/adapter.ts            native email+password (default) or Clerk
  web/                         React 19 SPA (Vite, Astryx design system), built to dist/client
    main.tsx, lib/router.tsx   top-level routes; app/AppRoutes.tsx = signed-in /app/* routes
    pages/                     Landing, Customer (/j/<code> join + /card), Station, Misc (signin, privacy, …)
    app/pages/                 Today, Stamp (counter), Customers, Messages, Card (hub + designer), CardPages
                               (programs, reward, join page, poster), Numbers, Shop, ProgramSetup (setup stepper)
    app/desk/                  THE PORTED PROTOTYPE CODE (see §4): studio.tsx, protoProgramme.ts, protoMoment.ts,
                               protoKinds.ts, protoJoin.ts, ProgrammeFrame/Scope.tsx, proto.css (prototype CSS
                               scoped under .hp-desk), programme-demo.json
    lib/hp-ids.ts              applies data-hp-id to every interactive element (rule in shared/ui-ids.ts)
  shared/                      pure TS used by Worker, web and tests
    proto-card.ts              the prototype's card face (renderStampArt, patterns, QR) — ported
    card-scene.ts              one scene for the Google hero (hero-gen) and the web CardScene previews
    card-model.ts              kinds, place-type defaults, designer parts, sample shops (incl. Open Shelf Books)
    rules.ts, challenge.ts     stamp/reward engine, challenge engine (shop-local days)
    schemas/                   zod schemas: programs, design, settings
    routes.ts                  every page URL (router, Worker 404s, deep-link test)
    ui-ids.ts, ids.ts          data-hp-id scheme; public id prefixes
    wallet-rules.ts            Google's pass limits (title lengths, message caps)
  themes/                      Wallet theme + background sources (scripts/wallet-themes.mjs, backgrounds.mjs)
migrations/                    D1 SQL, 0001 … 0015, applied in order (local: npm run db:migrate:local)
tests/unit, tests/integration  Vitest; integration runs in workerd with an in-memory D1 and every migration
tests/security                 live staging security tests (manual workflow) + restore drill
e2e/                           Playwright specs (desktop 1280, Pixel 7, iPhone 14 viewport); smoke.spec.ts = setup smoke
scripts/                       setup.mjs, dev-local.mjs, doctor.mjs, seed-demo.mjs, serve-proto.mjs, worker-size.mjs,
                               card-parity.mjs (parity gate), check-theme-urls.mjs, embed-assets.mjs, staging-e2e-*.mjs
chatgpt/                       Ram's prototype (static dist/ + its own tests). Reference only; do not edit casually
docs/                          see docs/README.md; docs/ARCHITECTURE.md is the longer version of this map
```

Request path: browser → Worker `index.ts` → `secureHeaders` + `originGuard` → `loadSession` → route →
`requireRole(...)` (resolves the caller's role for `:tid`) → service → D1 with `tenant_id` bound in every statement →
outbox / wallet provider. Static files come from Workers Static Assets (`dist/client`), SPA fallback for page URLs.

## 4. Card code: port, never redraw

The card faces in the app must look exactly like the prototype. The rule: **port the `chatgpt/dist` code** (markup,
class names, geometry, SVG paths, CSS, keyframes) and change only the data plumbing. Each ported file names the
prototype functions it came from in its header (e.g. `protoProgramme.ts` ← `program-studio.js programmeWallet`,
`protoMoment.ts` ← `desk.js celebrationOptions/fullParticles/arcadeFinale`, `proto-card.ts` ← `app.js renderStampArt`).
Owner decision (2026-12-19): card faces and the reward moment stay ported exactly; the page around them (layout, forms,
the phone frame: `src/web/components/DevicePhone.tsx`) may be redesigned, and parity measures the screen inside the frame.

**Parity gate:** `npm run parity` (`scripts/card-parity.mjs`) serves `chatgpt/dist`, seeds the Open Shelf Books demo
card on both sides, screenshots the same crop at 1440×900 and 390×844, and fails any surface with **more than 3 %**
differing pixels. Needs the app running on :8788 and Playwright Chromium. Run it for any change that touches a card,
the designer, the reward moment, the kind showcase or the join page.
It measures ported content only: phone surfaces compare the prototype's phone screen with our DevicePhone screen
(the frame is ours), and our own layers on top (the reward page's effect gallery, its Wallet alert) are `info` rows or
hidden for the capture.
The join page around the card is redesigned (owner decision), so its `join-*` rows are `info` too; the card faces on it
are gated by the `card-*` rows and the page by `e2e/join-success.spec.ts` and `e2e/join-widgets.spec.ts`.
Owner decision (2026-12-19, reward): every stamp and spin card plays a Reward Studio celebration (`src/web/premium`);
the classic moment is no longer offered, and a card without a published studio plays its classic effect's studio twin
(`effectiveStudio`, read path only). Parity on `/app/reward` gates only the ported Wallet pass (`reward-card/google/apple`).

Owner decision (2026-12-21): keep the newer local card, Wallet preview and merchant layouts for the
December release. The older prototype remains a comparison tool, not the release baseline on screens
that have intentionally changed. Do not change the legacy pixel threshold to make those differences
disappear. Verify the current design in the browser: both Wallet variants, nine kinds, responsive fit,
unclipped controls and QR, saved-artwork consistency, and the customer join flow. The reward Wallet pass
comparisons still use the original 3% threshold.

## 5. Gates every change must pass

| Gate | Command | Pass |
|---|---|---|
| Types | `npm run typecheck` | 0 errors |
| Unit + integration | `npm test` (`npm run test:unit`, `npm run test:int`) | all green |
| End to end | `npm run dev:local`, then `E2E_BASE_URL=http://localhost:8788 npx playwright test` | desktop, phone (Pixel 7), iphone projects green |
| Setup smoke | `npm run e2e:smoke` | green (CI `setup-smoke` runs `npm run setup` on a clean runner first) |
| Current card design | `e2e/card-editor-wallet.spec.ts`, `e2e/design-1.spec.ts`, `e2e/kind-picker-preview.spec.ts`, `e2e/card-artwork-parity.spec.ts`, and the customer and Join browser tests | all green |
| Legacy reward Wallet parity | `ONLY=reward-card,reward-google,reward-apple npm run parity` | every selected surface ≤ 3 % |
| Theme URLs | `node scripts/check-theme-urls.mjs` (after a staging deploy) | every published artwork URL answers |
| Worker size | `npm run size` (Static Assets; `npm run size:embedded` for the sandbox fallback) | Worker code gzip < 1 MiB (Free allows 3 MiB); embedded < 3072 KiB |
| Secrets | gitleaks (`security` workflow; locally `gitleaks git --pre-commit --staged`) | no findings |
| Security | `security` workflow: gitleaks, npm audit (prod), osv-scanner, Semgrep | green |

Run one heavy job at a time on small machines (a Worker + Chromium needs ~1 GB RAM). Never commit `test-results/`
changes from a local run (`git restore --source=HEAD test-results`).

## 6. Hard rules

1. **Public repo.** Never commit secrets, keys, `.dev.vars`, real emails, sign-in details for any environment, real
   Wallet pass or object IDs, customer data, or the name of any competitor or reference product. Use
   `owner@example.com`-style synthetic data and placeholders such as `HPEXAMPLE001`.
2. **`data-hp-id` on every interactive element** (`src/shared/ui-ids.ts`; typed constants for key elements, the
   derived rule for the rest). Tests and analytics select by it. See `docs/ANALYTICS-IDS.md`.
3. **Cards use the `system-ui` font stack** (as the prototype does); no web fonts on card faces.
4. **ISO dates** (`YYYY-MM-DD`) in data, APIs and logs; shop-local calendar days via `src/shared/tz.ts`. User-facing
   text formats dates for people.
5. **EU only**: D1 in the EU jurisdiction, no non-EU processors, no third-party analytics.
6. **Free services only.** Nothing that needs a payment method (Cloudflare Free, GitHub Free, free scanners).
7. **Port the `chatgpt/` card code, never redraw it** (§4).
8. **Never touch production**: no `--env production` deploys, secrets, D1 writes or DNS. Staging only, synthetic data.
9. Tenant isolation: every query binds the caller's `tenant_id`; a foreign id is a 404, never a 403.
10. Customer card tokens travel in request bodies or URL fragments, never paths or query strings (they'd hit logs).

## 7. Branches

- `main` — only Ram merges into it. No workflow deploys from `main`.
- `build/v1` — the integration branch. Finished work merges here (CI must be green); staging deploys come from it.
- `wip/*`, `feat/*` — working branches cut from `build/v1` (or the wip branch they continue). Open a PR into `build/v1`.
- `dependabot/*` — automated updates; merge only with green CI.
Commit small, with messages that say what changed and why. Never force-push shared branches.

## 8. Where to look

- Product + decisions: `docs/BRIEF.md`, `docs/OPEN-ISSUES.md` (decisions D1–D7, known gaps).
- Data: `docs/DATA-MODEL.md`, `docs/data-model-v5.md`. API: `docs/ROUTE-CONTRACTS.md`, `/openapi.json`.
- Wallet: `docs/GOOGLE-WALLET-SETUP.md`, `docs/APPLE-WALLET-PLAN.md`. Security: `docs/security/`.
- Deploys: `docs/RUNBOOK-deploy.md` (staging: `npm run deploy:staging`, or `deploy:staging:sandbox` behind a token-injecting proxy; production steps need approval). Things only Ram can do: `docs/RAM-ACTIONS.md`.

## 9. Astryx design system (generated block)

The block below is managed by `npx astryx init`; keep the markers.

<!-- ASTRYX:START -->
Astryx v0.7.23 · 178 components
CLI: run every command as `npx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->

## Issued Wallet regression gate

Do not change the in-app Card Hub, editor, counter, or preview to match a Google Wallet regression. Keep their approved design and correct the issued payload. On every Wallet change, verify the issued pass, not just the React preview:

- Google Wallet Challenge uses the compact artwork band plus real native Day/Today/Streak fields. Weeks shows the streak and weekday grid; cover Weeks, Calendar, Count, Ring and Stamps at 0, in progress, and complete. Keep prior immutable URLs valid; do not make the tall v5 legacy image the default for new or refreshed passes.
- Verify Stamps and Spin too, including the halfway gift, shop colours, logo, and the wheel where applicable. A release must test both a new pass and an existing test pass refreshed in place with the same QR. Compare saved Android passes, not desktop screenshots alone. Google controls its native typography, field positions and device layout. Report device verification separately.
- NFC sign-up tags are not Wallet tap-to-redeem. Do not mark the latter ready without a configured Google Smart Tap redemption issuer, a compatible terminal and a physical tap test. Keep QR fallback. Make no changes to Apple Wallet as part of Google-only work.
