# Open issues

Owner key: **UI** = build agent on `build/v1`, **Ram** = needs a decision/credential/approval, **Sec** = security/docs track. Security ids refer to `docs/security/audit-2026-12-11.md`.

## Blockers for real use
| # | Issue | Owner |
|---|---|---|
| O1 | Demo issuer live on staging since 12 Dec 2026; first Android save verified (save + class/object render only). Stamp-updates-same-pass, retry and the new template still need a device check (`docs/GOOGLE-WALLET-SETUP.md` §6) | Ram |
| O2 | Privacy notice inaccuracies P1–P11 and legal review L1–L14 | Ram + lawyer, UI for text |
| O3 | Retention jobs promised by the notice do not exist (24-month inactivity, audit retention) | UI |
| O4 | No shop/tenant deletion, no owner account deletion, no password reset | UI + Ram (email processor decision) |
| O5 | Production D1 `huhperks-production` (EU) created + migrated 11 Dec 2026; production Worker, secrets (Google + Turnstile), Turnstile widget and `perks.huhbyteai.com` custom domain still wait for approval (`docs/cloudflare-setup.md` §2) | Ram |
| O6 | "Form & Fringe" prototype not found in any accessible repo; built from the brief (gap recorded in PROGRESS) | Ram (provide repo if it exists) |

## Security follow-ups
| # | Issue | Owner |
|---|---|---|
| HP-SEC-01 | Fixed (`3bd7005`), merged into `build/v1`, staging redeployed and live suite 16/16 on 11 Dec 2026 | done |
| HP-SEC-02 | Make mock fault injector per-tenant or local-only | UI |
| HP-SEC-06 | Move invite token out of API URL path | UI |
| HP-SEC-07/08 | Stronger password KDF or Clerk for owners; per-account login limit | UI + Ram |
| HP-SEC-09 | Upgrade test toolchain to vitest 4 + `@cloudflare/vitest-plugin` before osv ignores expire 2027-01-31 | UI |
| HP-SEC-12 | Pepper the IP hash with a secret | UI |
| HP-SEC-13/14 | Clerk `azp` required; CSP in `_headers` for Clerk | UI (only if Clerk is enabled) |
| S1 | Owner member delete exists in API but not in the dashboard (CTA inventory) | UI |
| S2 | CodeQL not available free for a private user repo; Semgrep used instead. Re-evaluate if the repo goes public or GitHub Code Security is approved | Ram |
| S4 | Staging uses Cloudflare's always-pass Turnstile TEST keys on purpose (so the live suite runs unattended): staging has no real bot protection. Production refuses test keys and fails closed | accepted |
| S5 | Turnstile widget in Playwright is a test double (sandbox Chromium cannot reach challenges.cloudflare.com); the Worker still calls the real Siteverify. The staging smoke loads the real widget through the proxy | UI |
| S3 | Synthetic SECTEST shops accumulate on staging (no shop delete); recreate staging D1 occasionally | Ram/UI |

## Product/test gaps
| # | Issue | Owner |
|---|---|---|
| T1 | Camera-denied path and iOS Safari fallback not covered by e2e | UI |
| T2 | <5 s checkout target only measured synthetically | Ram (pilot staff) |
| T3 | Workers Free 10 ms CPU: measure PBKDF2 sign-in and JWT signing in production-like runs | UI |
| T5 | sloplint REFLEX 39b on `/create`: the three template tiles are whole-card `<button>`s (222–256 px tall); rule expects 44–52 px controls. Pre-existing; would need tiles as a radio group | UI |
| T4 | `qrcode` dependency unmaintained (watch) | UI |

## v2 rebuild (build/v2-arcade, 12 Dec 2026)
| # | Issue | Owner |
|---|---|---|
| V1 | Audit view, JSON export and the wallet-failure simulation exist in the API (and v1 tests) but have **no v2 screen** | UI |
| V2 | Wizard defaults new stamp cards to a **4-hour stamp cooldown**; confirm the default (or 0) | Ram |
| V3 | Joining with details (name/birthday/email) **without the consent tick returns 400**; the UI keeps the button disabled, but the API answer is a bare 400, not a friendly message | UI |
| V4 | **Manager role is not in the DB**: the Team page shows it, but `tenant_users.role` is owner/staff only (per-person permissions JSON stands in) | UI + Ram |
| V5 | **Prepaid** (stored value) card kind needs a legal check (e-money / gift-card rules in Ireland) before any shop uses it | Ram + lawyer |
| V6 | Card designer: **own photo upload is "coming soon"** (preset backgrounds only); needs a storage decision (private R2 would need approval) | Ram |
| V7 | **Custom join link text** (vanity slug) not supported; join codes stay opaque | UI |
| V8 | **Counter flows for non-stamp kinds** (points spend, prepaid top-up/spend, pack use, membership check-in, coupon use) not built; `/app/stamp` is built around stamps | UI |
| V9 | **Counter tablet self-stamp** and **bring-a-friend invites** are partial (settings saved; no end-to-end flow) | UI |
| V10 | The staging embedded bundle carries the 1.5 MB Clerk chunk although Clerk is off (gzip total 1.9 MB of 3 MB); lazy-load or drop it before more weight lands | UI |
| V11 | sloplint leftovers: 17 REFLEX (control heights on tiles/links, drawn pass art, landing hero fold/section gaps, empty glow) and 19 WARN (font weights, gradient contrast on decorative art) | UI |
| V12 | Pixel 7 / iPhone 14 e2e are Chromium viewports, not real devices; physical Android acceptance still blocked by O1 | Ram |

## v3 real Google Wallet (build/v3-real-wallet, 12 Dec 2026)
| # | Issue | Owner |
|---|---|---|
| W1 | **Automatic messages are not sent.** Welcome / birthday / slipping-away etc. are saved settings only; no job sends them | UI |
| W2 | **Offers are text only**: an offer is a line in the message; nothing tracks or redeems it at the counter | UI |
| W3 | **Wallet messages need consent and legal review** before real customers: marketing consent (`marketing_consent_at`) is not collected yet, and the privacy notice does not describe Wallet messages (O2) | Ram + lawyer |
| W4 | **Camera scanning on a real phone is not checked** (fake-camera e2e only) | Ram |
| W5 | **Worker bundle size**: the embedded staging bundle carries the SPA, the Clerk chunk (V10) and now the stamp artwork; see PROGRESS for the measured gzip size vs the 3 MB Free limit | UI |
| W6 | **Clearing all locations does not clear them from the pass**: with no locations left the class omits `merchantLocations`, and a PATCH leaves Google's old list in place | UI |
| W7 | **Stamp artwork only for designs that have a pre-rendered theme** (`coffee-rings`, `barber-navy-8`). Other shops get no stamp hero. Covering every design needs either more build-time themes (bundle size, W5) or a rasterizer outside the Worker (decision) | Ram + UI |
| W8 | **Template layout not yet seen on a device**: `classTemplateInfo` (card rows, details order, list row) and clearing fields with `null` in PATCH are verified by Google readback on staging, not by eye on Android | Ram |
| W9 | Shop-uploaded logos are accepted from 64 px; Google recommends ≥ 660×660 with a 15% margin. The upload page should warn | UI |
| W10 | Opening hours are no longer on the pass (Google: max 2 text modules; Reward + Terms use them). They stay on the card page | Ram (confirm) |
