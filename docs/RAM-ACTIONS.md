# What only Ram can do — checklist (2026-12-14)

These are the steps Hark cannot do for you: they need your phone, your approval, your money, your identity, or a legal opinion. They are in the order that gets **real customers** using HuhPerks soonest. Steps 1–4 can happen today; step 5 onwards is the road to a public launch.

Staging (test site, made-up data): **https://huhperks-staging.somarajuramprasadie.workers.dev**
Test shop sign-in on staging: the saved "huhperks-staging" login (`owner@example.com`). Hark keeps the password; ask Hark if you need it.

---

### 1. Phone check: the card designer and the counter (about 10 minutes, Android phone)
- **Where:** on your phone, open https://huhperks-staging.somarajuramprasadie.workers.dev/signin and sign in with the test shop login.
- **Do:**
  1. Open https://huhperks-staging.somarajuramprasadie.workers.dev/app/card/design — tap each part (Stamps, Colours, Reward…). Each part should open on its own page; your phone's **Back** button should take you back one step.
  2. Open https://huhperks-staging.somarajuramprasadie.workers.dev/app/stamp — look up a customer, give a stamp, then press **Stamp again**.
- **Why:** all tests so far ran in a desktop browser pretending to be a Pixel 7 / iPhone 14. Only a real phone shows real tap sizes, keyboard and camera behaviour.
- **Tell Hark:** anything that looks wrong, is hard to tap, or is cut off (a screenshot is perfect).
- **Hark can't:** hold a phone.

### 2. Phone check: the wait between stamps (cooldown) settings (5 minutes)
- **Where:** https://huhperks-staging.somarajuramprasadie.workers.dev/app/settings/counter
- **Do:** switch **Wait between stamps** **Off** → Save → stamp the same customer twice at /app/stamp (both should count). Then switch it **On**, choose **30 minutes** → Save → stamp twice: the counter should explain the wait and offer **Stamp again**. Finally set it back to **4 hours**.
- **Why:** this is decision D2 (you control the wait); it must feel right at a busy till.
- **Hark can't:** judge how it feels at your counter.

### 3. Phone check: photo upload (5 minutes)
- **Where:** https://huhperks-staging.somarajuramprasadie.workers.dev/app/settings/photos
- **Do:** tap **Add a photo** and pick a photo from your phone's gallery (any photo; it is shrunk to under 200 KB on the phone before it is sent, and stored in the EU).
- **Why:** gallery pickers differ a lot between phones; only a real one proves it.
- **Hark can't:** open your gallery.

### 4. Phone check: does the animated picture move inside Google Wallet? (5 minutes)
- **Where:** ask Hark for the **"HuhPerks Motion Test" card link** (it is a private card link, so it is not written in the repo). Open it on your Android phone and tap **Add to Google Wallet**. You must use the Google account that is on the issuer's test list.
- **Do:** open the card in Google Wallet and watch the big picture for 5 seconds.
- **Tell Hark one of:** "it moves", "it is still", or "only the first frame shows".
- **Why:** Google does not document animated pictures; until you see it, HuhPerks only shows still pictures everywhere.
- **Hark can't:** see your Wallet app.

### 5. Approve the merge to `main` and the production deploy
- **Where:** GitHub → https://github.com/dataanalystram/huhperks/pulls → the pull request from `build/v1` into `main`.
- **Do:** read the summary, then either merge it yourself (green **Merge pull request** button) or reply to Hark "approved: merge build/v1 to main and deploy production".
- **Why:** everything so far runs only on staging with made-up data. Production is where real shops and customers will be.
- **Hark can't:** merge to `main` or deploy production without your explicit yes (your standing rule).

### 6. Point `perks.huhbyteai.com` at HuhPerks (Cloudflare DNS)
- **Where:** https://dash.cloudflare.com → your account → **Workers & Pages** → `huhperks-production` → **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
- **Type:** `perks.huhbyteai.com` → **Add domain**. This creates one proxied record `perks` and its certificate. Nothing else in the `huhbyteai.com` zone changes (apex, `www`, email records stay as they are).
- **Also (same zone):** **SSL/TLS → Edge Certificates → Minimum TLS Version** → choose **TLS 1.3** if the Free plan offers it there, otherwise **TLS 1.2**; keep **TLS 1.3** switched on.
- **Why:** customers need a real, trustworthy address; Google Wallet also fetches card pictures from it.
- **Hark can't:** change DNS (your standing rule). Do this only after step 5.

### 7. Create the real Turnstile bot check (free)
- **Where:** https://dash.cloudflare.com → **Turnstile** → **Add widget**.
- **Choose:** name `huhperks-production`, hostname `perks.huhbyteai.com` only, mode **Managed**, pre-clearance **off** → **Create**.
- **Then:** give Hark the **site key** (public, safe to paste). Put the **secret key** in yourself: in a terminal on your computer run `npx wrangler secret put TURNSTILE_SECRET_KEY --env production` and paste it at the prompt (never in chat).
- **Why:** production refuses sign-ups and joins until a real widget exists (it never uses the test keys).
- **Hark can't:** create the production widget or see its secret.

### 8. Choose how shop owners sign in
- **Options:** keep **HuhPerks's own email + password** (default; free; works now; password reset by recovery codes the owner prints), or switch on **Clerk** (hosted sign-in with email codes / Google sign-in; has a free tier but is a third party that would receive owners' emails).
- **Do:** tell Hark "keep native" or "use Clerk".
- **Why:** it decides what owners see on day one and who holds their login data. See `docs/AUTH.md`.
- **Hark can't:** make this product/privacy choice for you.

### 9. Legal review of the privacy notice and terms
- **Where:** `docs/privacy/` and `docs/LEGAL-REVIEW.md` in the repo (Hark can send you a PDF).
- **Do:** have a solicitor (Irish/EU GDPR) review the privacy notice, the terms, the consent wording on the join page, the "service notice" rule (D7: sent without the marketing tick, at most once per 30 days, never an offer) and the retention periods (cards deleted after 24 months without a visit, logs after 30 days).
- **Why:** HuhPerks stores customers' first names, birthdays (with consent) and visit history for each shop. The texts today are drafts.
- **Hark can't:** give legal advice or sign off.

### 10. Google Wallet: request publishing access and finish the business profile
- **Where:** https://pay.google.com/business/console → your issuer → **Google Wallet API**.
- **Do:** (a) open **Business profile** and fill in every field (business name "Huhbyte", address, website, contact email, logo); (b) open **Publishing access** → **Request publishing access** and follow the form.
- **Why:** until Google approves, only the test accounts on your list can save a HuhPerks card. Real customers cannot. (Decision D4: later — do it when steps 5–9 are done.)
- **Hark can't:** apply for your Google business identity.

### 11. Apple Wallet (later; costs 99 USD per year)
- **Where:** https://developer.apple.com/programs/enroll/
- **Do:** enrol in the **Apple Developer Program** (99 USD/yr). Then in **Certificates, Identifiers & Profiles**: create a **Pass Type ID** (e.g. `pass.com.huhbyte.perks`) and its certificate, download the **Apple WWDR** certificate, and create an **APNs key (.p8)**. Put them in as Worker secrets yourself (Hark will give the exact commands) — never in chat.
- **Why:** without these, iPhone customers cannot add a HuhPerks card. Decision D6: later. See `docs/APPLE-WALLET.md` for the remaining build work (a real signer and a strip-sized picture).
- **Hark can't:** spend money or create an Apple identity for you.

### 12. Anything else that is yours
- **Test toolchain deadline:** the security scanner exceptions for test-only packages expire on **2027-01-31**; CI will turn red on that date until the test tools are upgraded. Just say "go" and Hark will do the upgrade before then.
- **Staging clean-up:** synthetic security-test shops pile up on staging. If you'd like a clean staging database, say so (Hark will back up your own test pass first).
- **Static Assets deploy (decision E1): nothing to do.** Staging now deploys with Workers Static Assets straight from
  Hark's sandbox (`npm run deploy:staging:sandbox`), so no Cloudflare API token in GitHub is needed. Only if that ever
  stops working and you want GitHub Actions to deploy staging instead, create a Cloudflare **custom** API token
  (My Profile › API Tokens › Create Custom Token) with exactly: *Account › Workers Scripts › Edit*, *Account › D1 ›
  Edit* (migrations), *Account › Account Settings › Read*, *User › User Details › Read*, *User › Memberships › Read*;
  Account resources: your account only; no Zone permissions; set an expiry. Store it as the `CLOUDFLARE_API_TOKEN`
  secret of a protected `staging` environment in the repo, never as a plain repo secret, and tell Hark.

---

## Repository settings to switch on (GitHub, about 10 minutes, free)

The repo now has the files for these (templates, CODEOWNERS, SECURITY.md, `setup-smoke`); the settings themselves are
yours to change. Open https://github.com/dataanalystram/huhperks/settings.

1. **General → Features:** keep **Issues** on; turn **Wikis** and **Projects** off if unused. **Pull Requests:** allow
   **squash merging**, turn on **Always suggest updating pull request branches** and **Automatically delete head branches**.
2. **Code security** (all free on a public repo): turn on **Private vulnerability reporting** (SECURITY.md links to it),
   **Dependency graph**, **Dependabot alerts**, **Dependabot security updates**, **Secret scanning** and **Push
   protection**. **Code scanning → CodeQL default setup** is free for public repos too, if you want it alongside Semgrep.
3. **Rules → Rulesets → New branch ruleset** for `main` and another for `build/v1`:
   - Restrict deletions; block force pushes.
   - Require a pull request before merging (1 approval on `main`; **Require review from Code Owners**).
   - Require status checks to pass: `typecheck + unit + integration + build`, `playwright (desktop + phone, local wrangler + local D1)`,
     `gitleaks`, `dependencies`, `semgrep`, `npm run setup + dev:local + smoke e2e (clean runner)`.
   - On `main` only: add yourself to the bypass list so you alone can merge.
4. **Actions → General:** **Workflow permissions: Read repository contents** (the workflows already ask for read only);
   **Fork pull request workflows: Require approval for first-time contributors**.
5. **Codespaces** (your account settings → Codespaces): set a **spending limit of 0** so the free monthly quota can
   never cost money, and an idle timeout of 30 minutes.
6. **About** (repo home page, gear icon): description "Google Wallet stamp cards for independent shops", topics
   `cloudflare-workers`, `google-wallet`, `loyalty`, `d1`, `hono`, `react`.

## On your own computer (once)

- Install **Node 22** (22.19 or newer): `nvm install 22` (macOS/Linux, then `nvm use` in the repo) or the 22.x LTS
  installer from https://nodejs.org (Windows/macOS). Check with `node -v`.
- Then `npm run setup` and `npm run dev:local` in the repo. `npm run doctor` explains anything that goes wrong.
- For the end-to-end tests only: `npx playwright install chromium` once. On Windows the full e2e suite also wants
  Python 3 (`winget install Python.Python.3.12`); the app itself does not.
