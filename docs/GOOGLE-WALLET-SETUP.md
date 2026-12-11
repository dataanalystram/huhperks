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
Then set `WALLET_MODE` to `google` for the environment (staging var) and deploy. Never paste the key into chat, GitHub, screenshots or the repo. If you want Hark to do this step, use Hark's secure form, not chat. Never reuse the earlier temporary Mac test key.

## 5. Allow-list test accounts (demo mode)
Pay & Wallet Console → Google Wallet API → **Test accounts / Allowed users** → add the Google accounts of the Android test phone(s). Only these can save the pass while in demo mode.

## 6. Physical acceptance test (Android)
1. Owner: set program to **Test**, print the counter QR.
2. Phone (allow-listed account, Google Wallet installed): scan QR → join → **Add to Google Wallet** → pass shows 0 stamps.
3. Close and reopen Wallet: pass still there.
4. Staff: scan the pass barcode → confirm one paid visit → within a minute the same pass shows 1 (no re-add).
5. Staff: submit the same checkout ref again → still 1.
6. Staff: undo → pass returns to 0.
Record date, device model, Android + Wallet versions, screenshots without personal data in `docs/EVIDENCE-MATRIX.md`.

## 7. Later: production issuer
Separate `huhperks-wallet-prd` service account + key in `--env production` only, publishing access approved by Google, privacy URL `https://perks.huhbyteai.com/privacy` reachable.
