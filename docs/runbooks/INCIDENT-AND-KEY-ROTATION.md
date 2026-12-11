# Incident response and key rotation

Owner: Ram (sole operator for the pilot). Keep a dated incident log (`docs/incidents/YYYY-MM-DD-<slug>.md`, no personal data, no secrets).

## Severity and first hour
| Level | Examples | First actions |
|---|---|---|
| SEV1 | Google service-account key or Cloudflare API token exposed; cross-shop data exposure; stamps altered without staff | Contain within 1 h: rotate the credential (below); if code-caused, `wrangler rollback`; pause affected programs; preserve evidence (D1 export before any fix) |
| SEV2 | One owner/staff account compromised; wallet sync broken for all shops | Revoke sessions/staff; disable user (`users.disabled_at`); fix + deploy |
| SEV3 | Single customer issue; staging-only issue | Normal fix |

**Personal-data breach:** the shop is controller for customer card data, Huhbyte is processor → notify each affected shop **without undue delay** with what happened, data affected, and measures. For owner/staff data Huhbyte is controller → assess whether to notify the Data Protection Commission (Ireland) within 72 hours of awareness. Lawyer to confirm the procedure (see `docs/LEGAL-REVIEW.md`). Do not contact businesses or the regulator without Ram's decision.

## Evidence to collect
`wrangler deployments list`, `wrangler tail --env <env>` (live, no bodies), Workers Logs for the window, encrypted D1 export, `audit_events` for the affected tenant(s), GitHub Actions run for the deployed commit.

## Key rotation
### Google Wallet service-account key
1. Google Cloud console (issuer project) → IAM → Service accounts → the wallet SA → Keys → **Add key** (JSON). No billing needed.
2. `npx wrangler secret put GOOGLE_WALLET_SA_KEY --env production` (paste `private_key`), and `GOOGLE_WALLET_SA_EMAIL` if the SA changed. Secrets apply on the next deployment/version — run `npx wrangler deploy --env production` (same commit) to be sure.
3. Verify: owner "Go live" check / `verifyIssuer` succeeds; one test balance update on an allow-listed account.
4. **Delete the old key** in Google Cloud. Shred the downloaded JSON.
5. Token cache is per isolate and expires ≤ 1 h; old access tokens die with the key.
Cadence: every 90 days and on any suspicion. Never reuse the earlier temporary Mac test key.

### Cloudflare API token (CI/operator)
Dashboard → My Profile → API Tokens → roll the token; scope: Workers Scripts:Edit, D1:Edit, Account Settings:Read for the one account; no zone DNS edit unless a DNS change is approved. Update wherever it is stored (operator shell, never GitHub secrets unless a deploy workflow is approved later).

### Sessions (all owners/staff)
`npx wrangler d1 execute huhperks-production --remote --env production --command "DELETE FROM sessions"` — everyone must sign in again. For one user: `DELETE FROM sessions WHERE user_id = ?`.

### Staff invite links
Owner → Staff → Revoke (pending invites). Accepted staff: Remove.

### Card tokens
Customer-held; cannot be rotated centrally. If a card link leaked: owner deletes the member (customer rejoins; stamps can be re-added by the owner with an audited note).

### Clerk (only if enabled)
Rotate the instance JWT key in Clerk, update `CLERK_JWT_KEY` var, deploy. No Clerk secret key is used by HuhPerks.
