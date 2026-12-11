# Live security tests (staging)

`tests/security/staging-live.test.mjs` — Node ≥ 20, zero dependencies, synthetic data only. It refuses to run against `perks.huhbyteai.com`.

```bash
STAGING_URL=https://huhperks-staging.somarajuramprasadie.workers.dev \
  node --test --test-reporter=spec tests/security/staging-live.test.mjs
```
Or GitHub → Actions → **staging-security** → Run workflow (manual only; no secrets).

Each run creates 2 synthetic owners (`sec-A-…@huhperks-sectest.invalid`, `sec-B-…`), their shops ("SECTEST A/B …"), 1 staff account, and 3 customer cards (deleted at the end). Signup on staging is limited to 5/hour per IP, so at most 2 runs per hour from one IP. The synthetic shops stay on staging (there is no shop-delete endpoint yet); recreate the staging D1 to clear them.

## Result on 11 Dec 2026 (staging build of `c5c270f`, before this branch's fixes were deployed)

| Check | Result |
|---|---|
| Shop B owner: 8 reads of shop A → 404 | pass |
| Shop B owner: 11 writes on shop A → 404 | pass |
| Shop B via its own path on A's card/visit (lookup, stamp, redeem, reverse, delete) → 404, A's balance unchanged | pass |
| **B's export/activity contain nothing from A** | **fail → HP-SEC-01** (fixed in `3bd7005`; passes once staging is redeployed) |
| Staff of A on shop B → 404 | pass |
| Staff: 11 owner actions → 403 | pass |
| Staff can stamp; duplicate checkout → `duplicate:true`, no extra stamp | pass |
| Counter QR never awards (3× GET, re-POST same token, fresh join = 0) | pass |
| Customer token as body / Bearer / forged cookie → 401 on lookup, visits, redemptions | pass |
| Wrong/malformed card token → 404 | pass |
| CSRF: foreign Origin → 403; no Origin → 403; form post → 403/415; no CORS | pass |
| HTML + every JS chunk: 11 secret patterns, no source maps | pass |
| `/api/config` has no secrets | pass |
| Headers on `/`, SPA routes, JS asset, API (CSP, nosniff, XFO, HSTS, Referrer, Permissions, COOP; API no-store; no stack traces) | pass |
| Session cookie `__Host-`, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain | pass |
| Signed-out → 401 on merchant routes | pass |

15/16 pass; the failing check is the finding, not a test bug.
