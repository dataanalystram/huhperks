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
Device-verified saves (Ram's own Android phone, staging, demo issuer):
- 12 Dec 2026: **barber** test shop (Navy, scissors, 8 stamps, pre-rendered barber-navy-8 hero) saved to Google Wallet and showed 1/8.
- 12 Dec 2026 (evening): **pet groomer** shop (generated hero, no pre-rendered theme) saved to Google Wallet, confirmed by Ram.
Both verify save + class/object render on a real device.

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
| R17 | Hero 1032×812 PNG, 20dp top/bottom padding, no text | per-balance `object.heroImage` from the shared renderer (below); 1032×812, stamp grid centred (build fails if it is more than 6 px off-centre or has < 60 px clear top/bottom), no text drawn, no divider line | R17, `wallet-artwork.test.ts`, `scripts/wallet-themes.mjs` centring check |
| R18 | Notifications: title < 29, body < 40 / < 80 | header = shop name fitted to 28 (`notificationTitle`); body = message + offer line < 80, enforced by the API (`campaignDraftChecked`, automations max 79) and the Messages composer counter (blocks Send/Save at 80, notes the 39-character collapsed view) | R18 |
| R19 | Add to Google Wallet button | Google's official en-GB SVG, unmodified (`public/brand/google-wallet/SOURCE.md`), shown 60 px tall with 8 px clear space; the only other button on the card page (booking) is a normal 46 px `.k-btn`. The Messages tab has no Wallet button | R19 |

### Stamp artwork (hero)
- Renderer: `chatgpt/wallet-layering` (brought from `main` @ `74f3379`, unchanged; `node chatgpt/wallet-layering/test.mjs` passes). `scripts/wallet-themes.mjs` calls it, checks byte-for-byte that it matches `stampStrip()`, then **re-composes** the renderer's own slot drawings (every `<g data-slot>`, unchanged) for the 1032×812 hero: the grid is scaled up and centred (72 px clear left/right, ≥ 180 px top/bottom), the Arcade Rings linework (same stroke, opacity and 19-ring progression) is centred on the grid instead of sitting off to the right, the renderer's thin divider line is not drawn, and the **slot numerals are dropped** (Google: no text in hero images; the count is in `loyaltyPoints`). 12 Dec v3.1: this fixed the "stamps sit left, stray line across" look Ram saw on his phone.
- **Reward-ready state:** the full-card picture (`huhperks-rings-NN.png` with NN = stamps required) adds a soft halo and eight short rays in the stamp colour behind the reward slot. Together with `secondaryLoyaltyPoints` "Rewards 1" and the reward-ready message it is the full-card state on the pass.
- Output: `public/brand/wallet/themes/<theme>-<hash>/huhperks-rings-NN.png` (one per balance) + `badge.png`; URLs are versioned by content hash, public, immutable, keyed by design + balance (never by member).
- **Saved passes never lose their picture on a deploy.** Google keeps the URL a pass was last PATCHed with, and a re-render moves a theme to a new hash folder. Every folder ever published is recorded in `src/worker/wallet/theme-history.json` (never pruned); the Worker answers any older folder of a theme that still exists with the same file from the current folder (`resolveThemeAsset`; 200 image/png, cached 1 day instead of immutable); the generator fails if a theme id that saved passes may use disappears. Checks: `tests/unit/wallet-artwork.test.ts` (every historical folder × badge + every balance resolves to a real file) and, after each staging deploy, `node scripts/check-theme-urls.mjs` (live GET of every historical URL). The pass moves to the current URL on its next sync.
- Themes today: `coffee-rings` (reference artwork, cup, 9 stamps, #191918/#D5FF39) and `barber-navy-8` (staging test shop: scissors, 8 stamps, Navy preset). A program gets artwork only when its kind, symbol, stamp count and both colours match a theme; other shops keep the class look without a stamp hero (OPEN-ISSUES).
- One confirmed checkout = one object PATCH (hero for the new balance + loyaltyPoints) on the same object id; retries (same idempotency key, or a double-tap with new keys) add no stamp and no PATCH; the barcode value never changes (`google-mode.test.ts`).


## 9. Animation in the hero: what Google supports (research 12 Dec 2026) and the device test

**Finding.** Google's documentation does not say that animated images play in a pass:
- [Loyalty brand guidelines, Hero images](https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines#hero-images): "Preferred file type: PNG", 1032×812, 20dp padding, no text. Nothing about GIF, animated WebP or APNG, either way.
- The `Image` / `ImageModuleData` references only take a URI; no animation field. The only motion Google documents on a pass is the generic pass `securityAnimation` (a Google-drawn anti-screenshot effect, not issuer artwork).
- A third party says it works: Badge's help centre ([Pass design overview](https://help.trybadge.com/en/articles/11759000-pass-design-overview-anatomy-assets-and-branding-apple-google-wallet), Oct 2026) offers a "Google Wallet cover image override" and states "GIF format is supported for Google Wallet only" / "Apple Wallet does not support animated images; Google Wallet does"; its campaigns guide repeats "GIFs supported on Google Wallet". Cardr's blog (Sep 2026) cites Badge and advises treating it "as something to test on a device rather than a documented feature".

So it is **undocumented by Google and unverified by us**. HuhPerks never claims the pass animates until Ram has seen it on his phone.

**What HuhPerks does meanwhile**
- Every pass uses static PNGs: one per balance, and the full card is its own picture (halo + rays). That state change is the only "animation" the previews show (`HERO_MOTION_CONFIRMED_ON_DEVICE = false` in `src/shared/wallet-rules.ts`; a unit test keeps it false until the device check).
- The "When it is full" page lost its confetti / stamp rain / fireworks / sparkle / burst picker and the swipe-to-redeem overlay: Wallet cannot play them, and staff (not customers) redeem. It now shows the real pass at "One to go" and "Full" with the same PNGs Google gets, plus the reward-ready message.
- Web-only motion that is NOT a Wallet preview, marked as such in code: the v1 web stamp card on `/card` pops a new stamp in (`hp-stamp-in`, `src/web/styles.css`) and the staff mini-card breathes on the next slot (`hp-next`). Both are off with `prefers-reduced-motion`.

**The test asset.** `scripts/wallet-themes.mjs` renders `huhperks-full-motion.gif` for the staging barber theme only (`motionTest`): 1032×812, 13 frames, ~165 KB, loops forever; the card one stamp short (0.6 s), the last stamp pops in with the halo (0.3 s), a light band sweeps across the stamps (0.5 s), then it holds for 2.7 s on the same drawing as the static full-card PNG. No text.

**How it reaches a pass (reversible, staging only).** The Worker var `WALLET_HERO_MOTION_TENANTS` (comma-separated shop ids, ignored in production) makes a listed shop's FULL card use the GIF instead of the PNG. Ram's own test shop is not listed; a separate synthetic shop is. Remove the id (or the var) and redeploy to go back to the PNG; the next sync of that pass sets the PNG again.

**If Ram confirms it animates:** set `HERO_MOTION_CONFIRMED_ON_DEVICE = true` (the previews then play the same GIF, with the PNG under `prefers-reduced-motion`), render `motionTest` for the other themes (watch the 3 MB Worker limit: GIFs barely compress), and decide whether every shop gets it. **If it does not animate** (still image, or first frame only): keep it off, delete the GIF and the var; nothing else changes.

## 10. Status at v4 (14 Dec 2026, staging, demo issuer)

Proven by Google API readback on staging (`scripts/staging-e2e-v3.mjs`, 17/17 steps on 14 Dec), **not on a device**:
- Save link → object with the welcome note; stamp PATCHes the same object (hero for the new balance + `loyaltyPoints`); retries and double-taps add nothing; undo; full card (Rewards 1, reward-ready message); redeem → reset; location set, moved and cleared on the class.
- **Messages go per pass, only to customers who ticked the consent box** (`ff93f73`): never as a class-wide message. Consent is checked again when a scheduled or queued send goes out. Google's limit of 3 lock-screen alerts per pass per 24 h is counted across the pass **and its class**, so on a day the class already alerted, campaigns arrive as plain text (seen on the E2E shop on 14 Dec, by design).
- **Withdraw a sent message** removes it from each pass that got it (`provider.removeMessage`); the history keeps it as Withdrawn.
- Hero pictures: designs that match a pre-rendered theme (`coffee-rings`, `barber-navy-8`) use those PNGs; every other design gets the Worker-generated hero (`src/worker/wallet/hero-gen.ts`, `/brand/wallet/gen/v2/…`). Which one to keep is Ram's decision (OPEN-ISSUES D1). `node scripts/check-theme-urls.mjs` after each deploy: 42/42 OK on 14 Dec.
- Save JWT: RS256, one loyalty object, `origins` = this site, verifies against the issuer's published certificates; edited claims, a swapped object id, a wrong key and `alg=none` all fail (`docs/security/audit-2026-12-14.md`). The link has **no expiry** (open item).

Ram's saved barber pass (card code ending …NAAZ) was only read on 14 Dec: card page 200, barcode unchanged, 1 stamp, hero 200 image/png.

Still needs a phone (allow-listed account): a live stamp updating the saved pass, a campaign message and its withdraw, the counter-tablet self-stamp, and whether the full-card GIF animates (§9). Before real customers: Google publishing access (§7, OPEN-ISSUES D4).

### Wallet tap at the counter (not an NFC sign-up stand)

The Android “Hold to reader” control is Google Smart Tap. Do not mark this as enabled until the pilot shop has a Smart Tap–capable terminal and a Redemption Issuer configured in Google Pay & Wallet Console. See [issuer setup](https://developers.google.com/wallet/smart-tap/introduction/issuer-configuration) and [merchant setup](https://developers.google.com/wallet/smart-tap/introduction/merchant-configuration). A passive NFC tag that opens the HTTPS join page needs neither; it cannot check in an existing Wallet pass.

For the Smart Tap pilot, configure the approved Redemption Issuer for the chosen test pass class and its opaque reference; keep the QR as a fallback. Route reader events through the same authenticated counter flow with shop checks and duplicate-visit handling. Test on a real Android phone and compatible terminal: tap, confirm that exactly one check-in/stamp occurs, check the unchanged QR fallback, and confirm the same saved pass updates. Do not turn this on globally from the software alone or describe a preview as a working tap.
