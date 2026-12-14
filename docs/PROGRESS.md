# design-2 (branch build/design-2) — 14 Dec 2026

PR `build/design-2` → `build/v1`. Staging only; production Worker, production D1, `perks.huhbyteai.com`, DNS and `main` untouched.

Scope:
- [x] P7 card-type setup stepper `/app/card/setup/<kind>/<step>` for every kind but Stamps; a numbered step (`/1`) opens the named step at that position (route table, app router and page)
- [x] P8 Challenge kind (migration 0014): config, rules engine, counter check-in / claim API, nightly pass (rest days, broken streaks) and evening reminder
- [x] P9/P11/P12 five Challenge day layouts on the pass hero, counter and customer card; first Google save carries the day-layout hero
- [x] P10/P13 desktop viewport fit for the card hub, studio, kind picker and stepper; brotli embedded assets
- [x] Kind picker: nine kinds round the ring (a fixed 8 put Coupon over Stamps in the middle once the Challenge was added); on desktop fit the shop name gets the head's whole row

## design-2 verification (14 Dec 2026, final gates 18:10–19:45 GMT)
- CI cause and fix: the last three integration files failed on CI with "Maximum call stack size exceeded" in workerd. `@cloudflare/vitest-pool-workers` 0.10.x wraps the SELF entrypoint wrapper's prototype in one more Proxy on every `SELF.fetch` (`createProxyPrototypeClass`); with `singleWorker` the chain grows over the whole run, and `challenge.test.ts` pushed the request count past the stack limit. `tests/integration/client.ts` now calls the Worker's `fetch` handler directly with `createExecutionContext` + `waitOnExecutionContext` (same handler, waitUntil work finishes before the next call). Integration run 687 s → ~30 s; no test skipped
- Vitest **404/404** locally (401 + 3 new stepper URL tests); CI green on the final head (typecheck + unit + integration + build, Playwright desktop + phone)
- Playwright local against the final build: design-2 spec desktop **4/4**, Pixel 7 **3 + 1 skip**, iPhone 14 **3 + 1 skip**; v2 + design-1 specs desktop **28/28**, Pixel 7 **27 + 1 skip**, iPhone 14 **27 + 1 skip**; v5 deep links 3/3 on each project
- Staging: deployed from the final app code, **2955.17 KiB gzip** (under 3 MiB); check-theme-urls **42/42**; staging-e2e-v3 **17/17**; live security suite run alone **43/43**
- sloplint owner group **0 FAIL** over 22 URLs (adds `/app/card/design/kind` and the stepper). Fixed on the way: 73 on the kind picker (two cards in the middle; the shop name cut under the figure), 49a wallet toggle labels wrapping at 320 px
- tapaudit at **360 and 390** over 15 app routes incl. the stepper: wallet toggle buttons now 44 px; remaining: the coverflow's aria-hidden side card shows a 38×189 px sliver at 360 (decorative, prev/next buttons are the controls). The audit now reads `color(srgb …)` colours (two false contrast hits before)
- Ram's barber pass HP8F6RARNAAZ: unchanged after the redeploys (read-only: 1 stamp, hero 200 PNG)
- Screenshots 1280×800, 1440×900, 390×844 (outside the repo, `work/design-2/shots/final/`): no page scroll on the hub, designer, kind picker or steppers on desktop, no sideways overflow, no "after 0", no nested phone frame in the studio
- [ ] Open: counter list shows "0/7 stamps" for a Challenge card (should read the day); customer card says "finishing on 2026-12-20" (ISO date); the counter's selected-customer pass sits in a phone frame on phones; counter and customer card still scroll on desktop (outside the fit scope)

# v5 foundations (branch build/v5-foundations) — 14 Dec 2026

PR `build/v5-foundations` → `build/v1`. Staging only; production Worker, production D1, `perks.huhbyteai.com`, DNS and `main` untouched.

Scope (details in `docs/OPEN-ISSUES.md` DECIDED D1–D7, `docs/data-model-v5.md`, `docs/data-residency.md`, `docs/RAM-ACTIONS.md`):
- [x] D2 stamp cooldown owner-controlled: Off, or a custom wait (minutes/hours, up to 7 days), 4 h default for new shops only; owner/manager "Stamp again" audited as `visit.cooldown_override`; idempotent retries
- [x] D5 own photos in EU D1 (`media` + chunks, ≤ 200 KB, magic bytes), no R2/KV
- [x] Public ids, events/outbox/webhooks, integrations, schema_version; data-hp-id registry; deep-link URLs with real 404 page
- [x] Shop close (export first), account deletion, recovery codes, retention cron; Apple Wallet built behind missing keys (routes off on staging)

## v5 verification (14 Dec 2026, final gates 12:00–13:15 GMT)
- Staging: version `8f93d395`, deployed from `ddc1d69`, **3048.15 KiB gzip** (under 3 MiB). Earlier v5 deploy `18b6df30` (3048.16 KiB)
- Vitest **361/361**
- Playwright: desktop **56 passed / 4 skipped** and Pixel 7 **55/5** on `13776ec` (the only later app change is one CSS border colour; CI Playwright desktop + phone re-ran on the final head), iPhone 14 **53/7, 0 fail** on `ddc1d69` (one test hit a local workerd OOM-kill mid-run — sandbox memory, not the app — and passed on rerun after a dev-server restart)
- Live security suite against staging, run alone: **43/43 pass** on `18b6df30`; rerun alone on `8f93d395`: **43/43 pass**
- check-theme-urls **42/42** after the redeploy; staging-e2e-v3 **17/17**
- sloplint **0 FAIL** over 24 URLs (landing, customer, staff, 19 owner pages incl. `/app/settings/counter|photos|close`). Fixed on the way: the join-link affix field edge was 1.88:1 (F40); now uses the field edge colour
- tapaudit clean at **360 and 390** over 22 app routes (audit now treats a file input inside a ≥ 44 px label button like a checkbox inside its label)
- Live cooldown/photo checks on staging (`work/v5-live-checks.json`, no secrets):
  - Test shop (UI, owner): Off → two stamps both counted (1/8, 2/8); 30 min → refused with the "Stamp again anyway? …" message; owner Stamp again → 3/8; photo 5.7 KB saved and listed; cooldown set back to **4 hours** (it was Off before the check)
  - Synthetic staging shop (API): Off 201/201; 30 min 409 `COOLDOWN`; override 201 and audited (`visit.cooldown_override`); same idempotency key + checkout sent twice → one stamp (4 recorded visits from 5 successful calls); 5.7 KB photo 201, 210 KB 413
- Ram's barber pass HP8F6RARNAAZ: unchanged after the redeploy (read-only: 1 stamp, hero 200 PNG)
- [ ] Open: the override is audited server-side, but the owner UI shows it as a plain stamp although the counter copy says "It will be noted in your activity log" (customer timeline only badges double days). Not changed in this pass (no new features)
- [ ] Nothing from v5 checked on a phone; Apple Wallet needs Ram's Apple keys

# v4 chatgpt/ port (branch build/v4-chatgpt) — 14 Dec 2026

PR `build/v4-chatgpt` → `build/v1`. Staging only; production Worker, production D1, `perks.huhbyteai.com` and DNS untouched. Never merged to `main`.

Ported from Ram's `chatgpt/` prototype (synced to `91fe8c2`), wired to real data:
- [x] Shared nav on every tab (wordmark, pill tabs Today/Counter/Customers/Messages/Your card/Numbers/Shop, Open counter; phone quick row + More); `e2e/v4-nav.spec.ts` asserts identical markup on 13 tabs
- [x] Today (arcade desk, painted join QR, card shelf, numbers); arcade landing (copy in `src/themes/landing.json`)
- [x] Card studio (Apple/Google phone frames, stamp art with tap-to-preview, bento tiles, embossed stamp stage); Google preview shows the same hero the pass gets
- [x] Card hub, reward editor (nine effects, tokens, thank-you stamps), Shop hub, Numbers report, Customers directory (quick groups, sort, pagination)
- [x] Counter in the prototype layout (scan, tablet row, Rehearse a visit, selected-customer panel with the real pass preview)
- [x] Messages composer (audiences, offer, schedule, "Hide this message after"), paginated history, withdraw a sent message (migration 0011)
- [x] Automatic messages: birthday, slipping away, win-back, review ask; the scheduler reserves each send before any provider write (migration 0010) and never replays
- [x] Messages respect consent per pass (`ff93f73`); onboarding wizard + sticker template gallery with live phone preview
- [x] Security round 5–7: authorization matrix test, HP-SEC-15…19 fixed, live suite covers every v4 route (`docs/security/audit-2026-12-14.md`)

## v4 verification (14 Dec 2026)
- Staging: version `1c57e71c`, deployed from `966b7d1`, 3018.72 KiB gzip (under 3 MiB). Later commits are tests and docs only
- Vitest (`--testTimeout=20000`): **315/315** (35 files)
- Playwright on `966b7d1`: desktop **49 passed / 3 skipped**, Pixel 7 **48/4**, iPhone 14 **46/6**
- staging-e2e-v3: **17/17**
- Live security suite against staging: **33/33 pass (run alone, 24 min with 429 waits, suite at `c69a953`)**; Wallet save JWT tampering (claims edit, wrong key, alg=none, another shop's object): **pass: genuine link verifies against the issuer certificates; 5 tampered forms refused (another shop's object id, origins edited, iat edited, wrong key, alg=none); body fields steering the link to shop B ignored**
- check-theme-urls **42/42**; sloplint **0 FAIL**; tapaudit clean at 360 and 390
- gitleaks **0 leaks** and Semgrep **0 findings** (both were red on the branch with reviewed false positives; allow-listed / rule-named `nosemgrep`, comment-only)
- Ram's barber pass: unchanged (read-only check)
- [ ] Nothing from v4 has been checked on a phone; Google Wallet results are API readback only (not verified on a device)

## v4 open decisions (Ram) — details in `docs/OPEN-ISSUES.md`
- D1 Wallet renderer: generated hero vs pre-rendered `chatgpt/wallet-layering` themes (now: both)
- D2 4-hour stamp cooldown default (now: 4 h)
- D3 Manager and birthday scope
- D4 Google publishing access (not requested; demo issuer)
- D5 Storage for owners' own photo upload (not built)
- D6 Apple developer account (paid; Apple Wallet is a preview only)
- D7 Did the GIF hero animate on Ram's phone? (unconfirmed)
- D8 A non-marketing message to everyone (not built; every campaign needs consent)

# v3 real Google Wallet (branch build/v3-real-wallet) — 12 Dec 2026

Draft PR `build/v3-real-wallet` → `build/v2-arcade` (never merged by the agent).

- [x] Real Google Wallet mode on staging (demo issuer, `WALLET_MODE=auto`), class per shop+program, object per member, messages
- [x] **First real-device save (Ram, Android, 12 Dec): the pass saved and showed 1/8. Verified: save + class/object render only.**
- [x] Pass follows Google's loyalty guidance (brand guidelines + loyalty template): checklist R1–R19 in `docs/GOOGLE-WALLET-SETUP.md` §8, one unit test per rule (`tests/unit/wallet-guidelines.test.ts`). Against the previous builder 15 of the 19 failed (R1, R2, R4–R8, R12–R19); all 19 pass now
- [x] Stamp artwork from the shared renderer `chatgpt/wallet-layering` (from `main` @ `74f3379`, not merged): one versioned 1032×812 PNG per balance, no text, `object.heroImage` PATCHed with `loyaltyPoints` on every stamp/redeem
- [x] Title: `programName` = card name or "Free cut after 8"; `issuerName` = shop. First name only with consent. Card code once (under the QR). "Rewards" only when > 0 (cleared with `null` on PATCH — confirmed by Google readback)
- [x] Messages composer: live counter for Google's notification limits (< 80, collapsed < 40), API rejects longer; class/object keep 3 messages
- [x] Retry safety: same idempotency key or a double-tap with new keys → no extra stamp, no second PATCH, same object, same QR (integration test + live staging smoke)
- [x] Ram's saved staging pass re-patched in place (same object, `hasUsers: true`), confirmed by Google GET readback
- [ ] Device check of the new layout, a live stamp on the phone, retry, undo (O1/W8)
- [ ] Hero GIF motion on a real device is **still unconfirmed** (OPEN-ISSUES W11); previews show still pictures only

# v3.2 (branch build/v3.2-fixes) — 13 Dec 2026

Draft PR `build/v3.2-fixes` → `build/v1` (never merged by the agent). Staging only; production Worker, production D1, `perks.huhbyteai.com` and DNS untouched.

Built in v3.2:
- [x] Manager role (migration 0005); per-person staff permissions enforced
- [x] Automatic birthday / slipping-away / win-back messages sent by the cron (consent, send hour + quiet hours in the shop time zone, weekly cap, de-dup)
- [x] Counter tablet self-stamp (migration 0006, 20-second HMAC code, `/station` + `/s`), polished: screen kept awake (Wake Lock), countdown bar, "Stop using this tablet" asks first
- [x] Bring a friend end to end (migration 0007), sources (`?src=poster|website`), Friends page numbers
- [x] Halfway gift end to end (migration 0008); logo fills the header seal and unlocks "Your logo" stamps
- [x] Custom join link `/j/<slug>` (migration 0009)
- [x] Tracked offers (one use per card until the last day, "Mark used" at the counter)
- [x] Buttons for your website on the join page
- [x] Hardcoding removed: Wallet theme table and designer backgrounds are data (`src/themes/*.json`), shop time zone + currency per shop
- [x] Prototype background designer: 9 line patterns + photo gallery + four looks; generated Wallet hero draws the chosen pattern (`/brand/wallet/gen/v2/`)
- [x] Onboarding template gallery as step 1, Save & exit on every step
- [x] Phone layout: 37 routes swept at 360/390/412 (`e2e/phone-layout.spec.ts`); Background step no longer 1,250 px wide; pattern thumbnails show their art
- [x] G10 Google review ask: a happy regular (stars ≥ "Happy means", visits ≥ "After how many visits", switched on, https link) is asked once after the private rating; Reviews page shows real "Asked for Google this month" and average answer time
- [x] "From your logo" colour pairs on the Colours step (dominant logo colours, paired at ≥ 3:1 contrast)
- [x] Embedded (sandbox) deploy keeps text assets as text: staging Worker 3,001 → 2,731 KiB gzip

## v3.2 verification (13 Dec 2026, 00:50–03:00 GMT)
- typecheck clean; Vitest **265/265** (130 unit + 135 integration, 32 files)
- Playwright (local `wrangler dev` :8788, head `@@HEAD@@`): @@PW@@
- Live security suite against staging: **16/16**
- `scripts/staging-e2e-v3.mjs` (REUSE_OWNER=1, synthetic "HuhPerks E2E Barbers", real Google Wallet demo issuer): **17/17 steps** — publish, save link + welcome note, stamp → same object PATCHed (Google GET), same-key retry + double-tap (no extra stamp), undo, full card (Rewards 1, reward-ready message), no duplicate messages on re-sync, redeem → reset, messages (send now, schedule + cancel, quiet hours, Google's 3-alert limit, 80 chars refused), location set/moved/cleared; card left full 8/8
- sloplint: @@SLOP@@
- Staging: version **`@@VER@@`** (embedded config), upload @@UP@@; `scripts/check-theme-urls.mjs` **42/42 OK**; no new migrations pending on staging (0005–0009 already applied)
- Ram's saved barber pass (card code ending …NAAZ), read-only: staging D1 member active, 1 stamp, 1 visit (unchanged); hero `barber-navy-8-0ce224d8/huhperks-rings-01.png` → 200 image/png
- Phone screenshots (synthetic shop, simulated Wallet): `work/shots-v32/phone-final/{360,390,412}/` (outside the repo) — onboarding `/create` steps, designer parts, `/app`, `/app/stamp`, `/card`
- Pattern thumbnails on the Background step re-checked by eye at 360/390/412: every pattern draws its lines; Original artwork shows its cream rings on near-black

## v3 verification (12 Dec 2026, 13:30–15:00 GMT)
- `node chatgpt/wallet-layering/test.mjs`: PASS ("shared background, all ten balances, badge, and an artwork-only PATCH payload.")
- typecheck clean; Vitest **201/201** (95 unit + 106 integration)
- Playwright (local `wrangler dev` :8788): desktop **34 passed**; Pixel 7 **32 passed, 2 skipped**; iPhone 14 viewport **32 passed, 2 skipped** (skips = desktop-only keyboard checks). The Messages e2e now checks the notification counter; its old "Send it then stays disabled" assertion predates v3 mock sending and was updated
- sloplint: hallmark render tier, 14 URLs (landing, join, card, invite, staff counter, 9 app routes incl. Messages): **0 FAIL**, 19 REFLEX, 20 WARN
- Staging: version **`d4e7b91b-addd-4119-aa6f-a608331d09ac`**, Worker upload 4626.35 KiB / **gzip 2190.91 KiB** (Free limit 3 MB). With the artwork embedded and Clerk still in, the bundle measured 3002.13 KiB gzip, so the embed script now leaves out the unused Clerk chunk (`EMBED_CLERK=1` puts it back).
- Live staging smoke (`scripts/staging-wallet-smoke.mjs`, synthetic coffee shop, test data): class `programName="Free coffee after 9"`, template present, 2 text modules; object hero `huhperks-rings-00.png` → stamp → `1/9` + `huhperks-rings-01.png` (Google GET); same-key retry + double-tap: still 1, no wallet job, barcode unchanged; 9/9 shows `Rewards 1`, redeem → `0/9`, Rewards absent, hero 00, barcode unchanged.
- Ram's pass (`…_mbr_syyYloij4cse7Lv7fxJ9CA`), Google GET after the re-patch: `Stamps 1/8`, hero `barber-navy-8-69726b81/huhperks-rings-01.png`, no accountName (no consented name), accountId = barcode = alternateText = card code, no object text modules, no Rewards field; class `programName="Free cut after 8"`, `issuerName="HuhPerks Test Barbers"`, `#1b2a41`, badge logo, text modules Reward + Terms, links Find Us + Privacy, `classTemplateInfo` with card/details/list overrides, no `accountIdLabel`.

## v3.1 finish verification (12 Dec 2026, 16:15–17:30 GMT)
- Fixes in this round: the 15 semgrep findings from CI (crypto RNG instead of `Math.random` for the spin and synthetic ids; the 11 `huhperks-sql-template-interpolation` hits in v2 routes / wallet messages / mock adapter were reviewed: only constant SQL fragments are interpolated and every value is a `?` binding, so each carries a reasoned `nosemgrep`), the Wizard save race (a pending debounced draft write could put the draft back after save; seen in CI `edges.spec.ts`), stable Wallet artwork URLs (Worker serves `/brand/wallet/themes/*` first, older theme folders answer from the current one), zod 3.25.76 → 4.6.7 (GHSA-mrhx-c7xc-m3w5, blocking `npm audit --omit=dev`), and the phone card-designer tiles (gift/kind icon no longer runs into the tile title at ≤ 420 px).
- Staging: version **`b81357d3-9228-400c-92a8-1cad006c1f95`** (embedded config), upload 5665.27 KiB / **gzip 2566.64 KiB** (Free limit 3 MB). `scripts/check-theme-urls.mjs` **42/42 OK** for all 4 published theme folders, including the old `barber-navy-8-69726b81`. Ram's pass hero `barber-navy-8-0ce224d8/huhperks-rings-01.png` → 200 image/png.
- typecheck clean; Vitest **212/212** (18 files).
- Playwright (local `wrangler dev` :8788): desktop **36 passed, 1 skipped**; Pixel 7 **34 passed, 3 skipped**; iPhone 14 viewport **34 passed, 3 skipped** (skips = desktop-only keyboard checks + the screenshot spec, which runs only with `SHOTS_DIR`). On desktop `flow.spec.ts` "owner makes a card in the wizard" failed once with "Please complete the quick check" (the local Worker's real Siteverify call) and passed on the single retry.
- Live security suite against staging **16/16** (before and after the last deploy). `npm audit --omit=dev`: 0. Full `npm audit`: 10 dev-only (vitest/tinypool/wrangler/miniflare chain, report-only per policy; osv-scanner 2.2.2 with `osv-scanner.toml`: no issues). Semgrep (CI rule set, 257 applicable rules): **0 findings**.
- sloplint (hallmark, render tier, 15 URLs: landing, join, card, invite, staff counter, 10 app routes): **0 FAIL**, 18 REFLEX, 21 WARN.
- Screenshots (synthetic, simulated Wallet): `work/shots-v3/{desktop,phone,iphone}-*.png` (outside the repo).
- Not touched: production Worker, production D1, `perks.huhbyteai.com`, DNS.

# v2 rebuild (branch build/v2-arcade) — checklist

Direction (Ram, 12 Dec 03:43): arcade look only on the public landing; the signed-in app, card studio, wizard and customer pages follow the reference product's layout and UX in a neutral, token-driven HuhPerks theme (`src/web/app/theme.css`). Schema first, then tab by tab, each finished and tested before the next. Draft PR `build/v2-arcade` → `build/v1`: https://github.com/dataanalystram/huhperks/pull/3 (never merged by the agent).

- [x] Data model v2: `migrations/0002_v2_modules.sql`, `docs/data-model-v2.md`, zod schemas `src/shared/schemas/*`, tests (unit 16, integration 6)
- [x] v2 API (`src/worker/routes/v2.ts` + merchant.ts changes) + OpenAPI + 14 integration tests
- [x] App shell: neutral theme tokens, top nav Today/Customers/Messages/Card/Shop + "Stamp a card", phone bottom nav with Stamp button, one global skip link (e2e)
- [x] Today, Stamp a card, Customers, Messages (drafts only), Card hub + designer (8 kinds), Numbers, Shop hub + sub-pages — e2e in `e2e/v2.spec.ts`
- [x] Public join / card pages in the shop's design (`1dada52`, `1b8ecac`)
- [x] Signed-out onboarding wizard (`/create/<step>`, per-kind steps) (`ebb8ccd`)
- [x] Arcade landing (prototype port) (`1b8ecac`)
- [x] sloplint 0 FAIL (`075c43c`), screenshots (`d3bcd4c`), staging migrated + redeployed, staging smoke + live security suite (`cffc7b3`)
- [ ] Physical Android / live Google Wallet acceptance — blocked on issuer credentials (O1); everything Wallet-side is the **mock** adapter
- [ ] Ram's review of the draft PR and the open decisions in `docs/OPEN-ISSUES.md` (V-section)

## v2 per-screen status (12 Dec 2026)
Legend: **Done** = built, wired to the API, covered by e2e on desktop + Pixel 7 + iPhone 14 (Chromium viewports); **Partial** = works but has a listed gap; **Mock** = depends on a simulated provider. Screenshots: `test-results/shots-v2/{1280,390}-<name>.png`.

| Screen | Route | Status | e2e | Notes |
|---|---|---|---|---|
| Landing (arcade) | `/` | Done | flow: CTA, keyboard skip link | Cards on the page are illustrations |
| Onboarding wizard | `/create/<step>` | Done | v2: Stamps, Spin, Points, Coupon end to end + sign-up | Default 4-hour stamp cooldown (V2); custom join link text not supported (V7) |
| Sign in / sign up | `/signin` | Done | flow, edges | Native email+password; Clerk adapter off |
| Today | `/app` | Done | v2 "Today", skip link | |
| Stamp a card | `/app/stamp` | Done (stamps) | v2 "Stamp" ×2 | Counter flows for non-stamp kinds not built (V8) |
| Customers list + detail | `/app/customers[/id]` | Done | v2 "Customers" | Export = "Download the list" |
| Messages | `/app/campaigns` | Partial | v2 "Messages" | Drafts + automations only; sending is off until Wallet live mode |
| Card hub | `/app/card` | Done | v2 sub-pages | |
| Card designer (8 kinds) | `/app/card/design?part=` | Done | v2 one per kind + parts | Own photo upload "coming soon" (V6); prepaid needs legal check (V5) |
| What they earn / When it is full | `/app/reward`, `/app/programs` | Done | v2 sub-pages | |
| Join page settings | `/app/join-page` | Partial | v2 sub-pages | Custom join link text not supported (V7) |
| Posters + story image | `/app/poster` | Done | v2 sub-pages | |
| Numbers | `/app/numbers` | Done | v2 "Numbers" | Money figures are estimates from paid visits |
| Shop hub, Shop details, Reviews | `/app/shop`, `/app/settings`, `/app/feedback` | Done | v2 "Shop hub" | |
| Counter tablet | `/app/station` | Partial | v2 "Shop hub" | Self-stamp mode partial (V9) |
| Bring a friend | `/app/friends` | Partial | v2 "Shop hub" | Invites partial (V9) |
| Team | `/app/team` | Partial | v2 "Shop hub" | Manager role is UI only, not in DB (V4) |
| Locations, Account, Plan | `/app/locations`, `/app/account`, `/app/billing` | Done | v2 "Shop hub" | Plan = free pilot, no billing |
| Public join page | `/j/<code>` | Done | v2 "Public join page", flow | Details without consent → 400 (V3) |
| Public card page | `/card#<token>` | Mock | flow | "Save to simulated wallet (test)"; Google Wallet button only in live mode |
| Privacy, Credits | `/privacy`, `/credits` | Done | flow | Privacy text is a draft pending legal review (O2) |
| Audit view, JSON export, wallet-failure simulation | — | Missing in v2 UI | API + v1 tests only | V1 |

## v2 verification (12 Dec 2026, 06:00–07:00 GMT)
- typecheck clean; Vitest **153/153** (55 unit + 98 D1 integration, 15 files).
- Playwright (local `wrangler dev` :8788): desktop **29 passed**; Pixel 7 **27 passed, 2 skipped**; iPhone 14 viewport **27 passed, 2 skipped** (skips = desktop-only keyboard checks). Pixel 7 / iPhone 14 ran on the build before the duplicate app skip link was removed (no visual or phone-path change); desktop re-ran after it.
- sloplint (hallmark, render tier, 13 URLs: landing, join, card, invite, 9 app routes): **0 FAIL, 17 REFLEX, 19 WARN** (was 2 FAIL: "STAMPS" 2.59:1 on the customer card; 158 words on one landing screen).
- Screenshots: 34 routes × 1280/390 in `test-results/shots-v2/`.
- Staging: `0002_v2_modules.sql` applied to `huhperks-staging` only (backup taken before); 19/19 new tables and 7 mirror triggers present. Deployed with `wrangler.embedded.jsonc` → version **`fb79d550-1ecb-4417-a799-122269063ebd`**; Worker upload 5041.82 KiB / **gzip 1902.91 KiB** (Free limit 3 MB; the Static Assets config would be 81 KiB gzip). Staging smoke `scripts/staging-smoke-v2.mjs` **13/13** (landing, `/app` sign-in, v2 API on migrated D1, phone join page with the real Turnstile test widget, card page). Live security suite **16/16**.
- Not touched: production D1, production Worker, DNS, `perks.huhbyteai.com`.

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
