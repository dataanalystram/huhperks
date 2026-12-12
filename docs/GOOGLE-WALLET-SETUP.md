# Google Wallet setup — steps for Ram (no billing)

Goal: a **demo-mode issuer** that can issue loyalty passes to allow-listed Google test accounts, plus a separately scoped service account for HuhPerks. Nothing here needs a Google Cloud billing account or a paid API. Do not change issuer settings beyond what is listed; do not request public publishing until the pilot is approved.

## 1. Issuer account (Google Pay & Wallet Console)
1. Sign in at https://pay.google.com/business/console with the Google account that will own HuhPerks' issuer (a Huhbyte account, not a personal one if avoidable).
2. Create the business profile (Huhbyte, Ireland) → **Google Wallet API** → you get an **Issuer ID** (long number). The issuer starts in **demo mode**: only test users you add can save passes.
3. Do **not** start "Request publishing access" yet (that is Google's review for public issuance; needed before real customers).

## 2. Google Cloud project + service account (no billing)
1. https://console.cloud.google.com → New project `huhperks-wallet` (no billing account attached; if a page asks to enable billing, stop — it is not needed for the Wallet API).
2. APIs & Services → Library → enable **Google Wallet API**.
3. IAM & Admin → Service accounts → Create `huhperks-wallet-stg` (staging/demo) — and later a separate `huhperks-wallet-prd` for production. No project roles are needed.
4. Keys → Add key → JSON. Keep the file only until step 4.

## 3. Link the service account to the issuer
Pay & Wallet Console → Users → **Invite a user** → the service-account email (`huhperks-wallet-stg@huhperks-wallet.iam.gserviceaccount.com`) → role **Developer**. (Least privilege: not Admin.)

## 4. Give HuhPerks the credentials (secrets only)
```bash
npx wrangler secret put GOOGLE_WALLET_ISSUER_ID --env staging
npx wrangler secret put GOOGLE_WALLET_SA_EMAIL  --env staging
npx wrangler secret put GOOGLE_WALLET_SA_KEY    --env staging   # the private_key value (PKCS#8 PEM)
shred -u ~/Downloads/huhperks-wallet-*.json
```
Staging runs `WALLET_MODE=auto`: real Google Wallet as soon as the three secrets exist (simulated wallet otherwise). Production uses `google` and never falls back. Step-by-step without values: `scripts/set-wallet-secrets.md`. Never paste the key into chat, GitHub, screenshots or the repo. If you want Hark to do this step, use Hark's secure form, not chat. Never reuse the earlier temporary Mac test key.

## 5. Allow-list test accounts (demo mode)
Pay & Wallet Console → Google Wallet API → **Test accounts / Allowed users** → add the Google accounts of the Android test phone(s). Only these can save the pass while in demo mode.

## 6. Physical acceptance test (Android)
Status (12 Dec 2026): first real-device save done by Ram on his Android phone against staging (demo issuer): the pass
saved and showed 1/8. That verifies **save + class/object render only**. Still to do on a device: stamp → same pass
updates (hero + balance), retry of the same checkout changes nothing, undo, message display, the new template layout.

1. Owner: set program to **Test**, print the counter QR.
2. Phone (allow-listed account, Google Wallet installed): scan QR → join → **Add to Google Wallet** → pass shows 0 stamps.
3. Close and reopen Wallet: pass still there.
4. Staff: scan the pass barcode → confirm one paid visit → within a minute the same pass shows 1 (no re-add).
5. Staff: submit the same checkout ref again → still 1.
6. Staff: undo → pass returns to 0.
Record date, device model, Android + Wallet versions, screenshots without personal data in `docs/EVIDENCE-MATRIX.md`.

## 7. Later: production issuer
Separate `huhperks-wallet-prd` service account + key in `--env production` only, publishing access approved by Google, privacy URL `https://perks.huhbyteai.com/privacy` reachable.


## 8. Best-practice checklist (Google's loyalty guidance)

Sources, read 12 Dec 2026: [Brand guidelines](https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines) (Pass creation guidelines, logos, modules, button) and [Loyalty template](https://developers.google.com/wallet/retail/loyalty-cards/resources/template) (classTemplateInfo, field references). Only documented fields and templates are used. Code: `src/worker/wallet/google.ts` (`classBody`, `objectBody`, `messageBody`), shared limits `src/shared/wallet-rules.ts`. Tests: `tests/unit/wallet-guidelines.test.ts` (R1–R19, one per rule), plus `tests/unit/google-wallet.test.ts`, `tests/unit/wallet-artwork.test.ts`, `tests/integration/google-mode.test.ts`.

| # | Google rule | How HuhPerks meets it | Test |
|---|---|---|---|
| R1 | Title label < 47; issuer = shop, program title short, no repetition | `issuerName` = shop name; `programName` = owner's card name or "Free cut after 8" from the reward (`programTitle`, `fit(…, 47)`) | R1 |
| R2 | Field labels < 20 | "Stamps", "Rewards", "Reward", "Terms", link names ("Book A Visit", "Google Review", "Website", "Find Us", "Privacy") | R2 |
| R3 | Field data < 15 | balance "n/N", rewards int, first name cut to 14 (`passFirstName`) | R3 |
| R4 | Title Case headings, labels, names | as above; checked with `isTitleCase` | R4 |
| R5 | Structured fields | `loyaltyPoints` {label "Stamps", balance string "2/8"}; `secondaryLoyaltyPoints` {label "Rewards", int} only when > 0 (PATCH sends `null` to clear it after a redeem) | R5 |
| R6 | `accountName` | consented first name only (`consentedFirstName`: customers.consent_at set, not deleted); otherwise omitted / cleared — no "Member" | R6 |
| R7 | `accountId`, barcode | `accountId` = barcode value = `alternateText` = card code; no `accountIdLabel`, no "Card" text module; the details template never lists accountId, so the code shows once, under the QR | R7 |
| R8 | ≤ 2 `textModulesData` (class + object) | class: Reward + Terms; object: none (old "Your card" module cleared). Shop news uses `messages[]`. Opening hours are no longer on the pass; the address became a "Find Us" map link | R8 |
| R9 | ≤ 2 `infoModuleData` | none used | R9 |
| R10 | ≤ 4 link URIs; http(s)/tel:/mailto: | Privacy always + first 3 of booking, review, website, map; scheme filter `LINK_SCHEME` | R10 |
| R11 | ≤ 1 `imageModulesData` | none used | R11 |
| R12 | `cardTemplateOverride` 1–2 rows | row 1 `object.loyaltyPoints.balance` \| `object.secondaryLoyaltyPoints.balance`; row 2 `object.accountName` (hidden when empty). Hero sits after row 1 | R12 |
| R13 | `detailsTemplateOverride` order | `class.messages[0..2]`, `object.messages[0..2]`, Reward, Terms, links. HuhPerks keeps at most 3 messages per class/object (`MAX_MESSAGES`) so the template covers them all | R13 |
| R14 | `listTemplateOverride` | first row `object.loyaltyPoints.balance` | R14 |
| R15 | `hexBackgroundColor` not in the "vibrant zone" | `walletBackground`: shop colour kept when readable; saturation ≥ 0.85 with lightness 0.40–0.75 snaps to the nearest of Google's 14 recommended colours | R15 |
| R16 | Logo PNG ≥ 660×660, square, full bleed, 15% margin, not pre-masked | theme badge `badge.png` 660×660, opaque square background, artwork circle at 66% (17% margin). Shop uploads: ≥ 64 px accepted today (Google recommends ≥ 660: OPEN-ISSUES). `wideProgramLogo` not used (optional; it would replace the issuer-name header) | R16 |
| R17 | Hero 1032×812 PNG, 20dp top/bottom padding, no text | per-balance `object.heroImage` from the shared renderer (below); 1032×812, ≥ 230 px empty top/bottom, no text drawn | R17, `wallet-artwork.test.ts` |
| R18 | Notifications: title < 29, body < 40 / < 80 | header = shop name fitted to 28 (`notificationTitle`); body = message + offer line < 80, enforced by the API (`campaignDraftChecked`, automations max 79) and the Messages composer counter (blocks Send/Save at 80, notes the 39-character collapsed view) | R18 |
| R19 | Add to Google Wallet button | Google's official en-GB SVG, unmodified (`public/brand/google-wallet/SOURCE.md`), shown 60 px tall with 8 px clear space; the only other button on the card page (booking) is a normal 46 px `.k-btn`. The Messages tab has no Wallet button | R19 |

### Stamp artwork (hero)
- Renderer: `chatgpt/wallet-layering` (brought from `main` @ `74f3379`, unchanged; `node chatgpt/wallet-layering/test.mjs` passes). `scripts/wallet-themes.mjs` calls it, checks byte-for-byte that it matches `stampStrip()`, then widens the 480×185 panel to a 5:4 viewBox and **drops the slot numerals** (Google: no text in hero images; the count is in `loyaltyPoints`). The renderer's "2 of 9" exists only as an SVG `aria-label` (not drawn) and the badge has no text, so nothing else was dropped.
- Output: `public/brand/wallet/themes/<theme>-<hash>/huhperks-rings-NN.png` (one per balance) + `badge.png`; URLs are versioned by content hash, public, immutable, keyed by design + balance (never by member).
- Themes today: `coffee-rings` (reference artwork, cup, 9 stamps, #191918/#D5FF39) and `barber-navy-8` (staging test shop: scissors, 8 stamps, Navy preset). A program gets artwork only when its kind, symbol, stamp count and both colours match a theme; other shops keep the class look without a stamp hero (OPEN-ISSUES).
- One confirmed checkout = one object PATCH (hero for the new balance + loyaltyPoints) on the same object id; retries (same idempotency key, or a double-tap with new keys) add no stamp and no PATCH; the barcode value never changes (`google-mode.test.ts`).
