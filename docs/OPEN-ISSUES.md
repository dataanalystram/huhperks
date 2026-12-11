# Open issues

Owner key: **UI** = build agent on `build/v1`, **Ram** = needs a decision/credential/approval, **Sec** = security/docs track. Security ids refer to `docs/security/audit-2026-12-11.md`.

## Blockers for real use
| # | Issue | Owner |
|---|---|---|
| O1 | No Google issuer credentials → Google adapter never exercised against Google; Android acceptance not run (`docs/GOOGLE-WALLET-SETUP.md`) | Ram |
| O2 | Privacy notice inaccuracies P1–P11 and legal review L1–L14 | Ram + lawyer, UI for text |
| O3 | Retention jobs promised by the notice do not exist (24-month inactivity, audit retention) | UI |
| O4 | No shop/tenant deletion, no owner account deletion, no password reset | UI + Ram (email processor decision) |
| O5 | Production not created (D1, secrets, custom domain) — waits for approval (`docs/RUNBOOK-deploy.md`) | Ram |
| O6 | "Form & Fringe" prototype not found in any accessible repo; built from the brief (gap recorded in PROGRESS) | Ram (provide repo if it exists) |

## Security follow-ups
| # | Issue | Owner |
|---|---|---|
| HP-SEC-01 | Fixed on `build/sec-docs` (`149a561`); merge + redeploy staging + rerun `staging-security` | UI |
| HP-SEC-02 | Make mock fault injector per-tenant or local-only | UI |
| HP-SEC-06 | Move invite token out of API URL path | UI |
| HP-SEC-07/08 | Stronger password KDF or Clerk for owners; per-account login limit | UI + Ram |
| HP-SEC-09 | Upgrade test toolchain to vitest 4 + `@cloudflare/vitest-plugin` before osv ignores expire 2027-01-31 | UI |
| HP-SEC-12 | Pepper the IP hash with a secret | UI |
| HP-SEC-13/14 | Clerk `azp` required; CSP in `_headers` for Clerk | UI (only if Clerk is enabled) |
| S1 | Owner member delete exists in API but not in the dashboard (CTA inventory) | UI |
| S2 | CodeQL not available free for a private user repo; Semgrep used instead. Re-evaluate if the repo goes public or GitHub Code Security is approved | Ram |
| S3 | Synthetic SECTEST shops accumulate on staging (no shop delete); recreate staging D1 occasionally | Ram/UI |

## Product/test gaps
| # | Issue | Owner |
|---|---|---|
| T1 | Camera-denied path and iOS Safari fallback not covered by e2e | UI |
| T2 | <5 s checkout target only measured synthetically | Ram (pilot staff) |
| T3 | Workers Free 10 ms CPU: measure PBKDF2 sign-in and JWT signing in production-like runs | UI |
| T4 | `qrcode` dependency unmaintained (watch) | UI |
