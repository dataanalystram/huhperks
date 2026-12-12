# Setting the Google Wallet secrets (no values in this file)

HuhPerks reads three Worker secrets per environment. They are never in the repo, `wrangler.jsonc`, chat, screenshots
or logs. Staging (`WALLET_MODE=auto`) switches to real Google Wallet as soon as all three exist.

| Secret | What it is | Where it comes from |
|---|---|---|
| `GOOGLE_WALLET_ISSUER_ID` | the long numeric issuer id | Google Pay & Wallet Console → Google Wallet API |
| `GOOGLE_WALLET_SA_EMAIL` | the service account's email | Google Cloud → IAM → Service accounts (`huhperks-wallet-stg@…` for staging) |
| `GOOGLE_WALLET_SA_KEY` | the `private_key` field of the service-account JSON key (PKCS#8 PEM, `-----BEGIN PRIVATE KEY-----`) | Google Cloud → the service account → Keys → Add key → JSON |

## Staging
```bash
npx wrangler secret put GOOGLE_WALLET_ISSUER_ID --env staging   # paste when prompted
npx wrangler secret put GOOGLE_WALLET_SA_EMAIL  --env staging
npx wrangler secret put GOOGLE_WALLET_SA_KEY    --env staging   # paste the PEM; literal \n is accepted
npx wrangler secret list --env staging                          # names only, never values
shred -u ~/Downloads/huhperks-wallet-*.json                     # delete the key file afterwards
```
Check: `GET /api/config` on staging says `walletMode: "google"`.

## Production
Not set yet. Needs Ram's approval, a separate `huhperks-wallet-prd` service account, Google publishing access, and
`--env production` on every command above. Never reuse the staging key.

## Rotating / revoking
Add a new key in Google Cloud, `wrangler secret put GOOGLE_WALLET_SA_KEY --env <env>`, then delete the old key in
Google Cloud. If a key may have leaked: delete it in Google Cloud first.

If you want Hark to do this, use Hark's secure form, never chat.
