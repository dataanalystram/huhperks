# Open issues

Owner key: **UI** = build agent on `build/v1`, **Ram** = needs a decision/credential/approval, **Sec** = security/docs track. Security ids refer to `docs/security/audit-2026-12-11.md` (HP-SEC-01…14) and `docs/security/audit-2026-12-14.md` (HP-SEC-15…18).

## Blockers for real use
| # | Issue | Owner |
|---|---|---|
| O1 | Demo issuer live on staging since 12 Dec 2026; Android saves device-verified by Ram for the barber shop and the pet groomer shop (save + class/object render only). Stamp-updates-same-pass, retry and the new template still need a device check (`docs/GOOGLE-WALLET-SETUP.md` §6) | Ram |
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
| V7 | Fixed in v3.2: custom join link `/j/<slug>` (migration 0009), old links and posters keep working (was: **Custom join link text** (vanity slug) not supported; join codes stay opaque) | done |
| V8 | **Counter flows for non-stamp kinds** (points spend, prepaid top-up/spend, pack use, membership check-in, coupon use) not built; `/app/stamp` is built around stamps | UI |
| V9 | Fixed in v3.2: counter tablet self-stamp (migration 0006) and bring-a-friend (migration 0007) work end to end (was: **Counter tablet self-stamp** and **bring-a-friend invites** are partial (settings saved; no end-to-end flow)) | done |
| V10 | The staging embedded bundle carries the 1.5 MB Clerk chunk although Clerk is off (gzip total 1.9 MB of 3 MB); lazy-load or drop it before more weight lands | UI |
| V11 | sloplint leftovers: 17 REFLEX (control heights on tiles/links, drawn pass art, landing hero fold/section gaps, empty glow) and 19 WARN (font weights, gradient contrast on decorative art) | UI |
| V12 | Pixel 7 / iPhone 14 e2e are Chromium viewports, not real devices; physical Android acceptance still blocked by O1 | Ram |

## v3 real Google Wallet (build/v3-real-wallet, 12 Dec 2026)
| # | Issue | Owner |
|---|---|---|
| W1 | **Some automatic messages are not sent yet.** Since v3.1 the **welcome** note (first save, plain text) and the **reward-ready** message (full card, alert outside quiet hours) are sent and de-duplicated. Birthday, slipping-away, win-back, review request and referral thanks are still saved settings only | UI |
| W2 | Fixed in v3.2: offers are tracked (one use per card until the last day, "Mark used" at the counter) (was: **Offers are text only**: an offer is a line in the message; nothing tracks or redeems it at the counter) | done |
| W3 | **Wallet messages need consent and legal review** before real customers: marketing consent (`marketing_consent_at`) is not collected yet, and the privacy notice does not describe Wallet messages (O2) | Ram + lawyer |
| W4 | **Camera scanning on a real phone is not checked** (fake-camera e2e only) | Ram |
| W5 | **Worker bundle size**: the embedded staging bundle carries the SPA, the stamp artwork for 2 themes and the motion-test GIF; measured gzip in PROGRESS vs the 3 MB Free limit. More themes (W7) or GIFs for every theme will not fit the embedded bundle; production with Workers Static Assets does not have this limit | UI |
| W6 | Fixed in v3.1 and **proven live (12 Dec 2026)**: clearing the shop's only map point makes the class PATCH send `merchantLocations: null`; Google's readback then has no `merchantLocations` (`scripts/staging-e2e-v3.mjs`). There is still no delete-location screen | UI |
| W7 | **Stamp artwork only for designs that have a pre-rendered theme** (`coffee-rings`, `barber-navy-8`). Other shops get no stamp hero. Covering every design needs either more build-time themes (bundle size, W5) or a rasterizer outside the Worker (decision) | Ram + UI |
| W8 | **Template layout not yet seen on a device**: `classTemplateInfo` (card rows, details order, list row) and clearing fields with `null` in PATCH are verified by Google readback on staging, not by eye on Android | Ram |
| W9 | Shop-uploaded logos are accepted from 64 px; Google recommends ≥ 660×660 with a 15% margin. The upload page should warn | UI |
| W10 | Opening hours are no longer on the pass (Google: max 2 text modules; Reward + Terms use them). They stay on the card page | Ram (confirm) |
| W11 | **Hero animation is unverified.** Google documents PNG and says nothing about animated heroes; one vendor (Badge) says GIFs play in Google Wallet. A staging-only test pass with an animated full-card GIF exists for Ram's phone (`GOOGLE-WALLET-SETUP.md` §9). Until Ram confirms, every preview shows still pictures only (`HERO_MOTION_CONFIRMED_ON_DEVICE = false`) | Ram |
| W12 | **"Most messages a week, per person" is saved but not enforced.** Sends are limited by quiet hours and Google's 3 alerts per pass per 24 h only | UI |
| W13 | **Wide logo not offered.** Google supports `wideProgramLogo` (1280×400 transparent PNG) for loyalty, replacing the issuer name in the header. HuhPerks has no wide-logo upload (and no storage decision, V6), so it is not used; the square badge/logo stays | Ram + UI |
| W14 | Fixed 12 Dec 2026: a re-render no longer breaks saved passes. Every theme folder ever published is listed in `src/worker/wallet/theme-history.json`; the Worker serves an older folder of a theme from its current folder (200 image/png, `resolveThemeAsset`), the generator refuses to drop a theme id that saved passes may use, a unit test checks every historical folder and `scripts/check-theme-urls.mjs` checks them live after each deploy (42/42). Ram's pass was re-patched to the current folder | done |
| W15 | Fixed 12 Dec 2026: sending a 4th shop message failed (`message trim 400`): a class PATCH must carry `reviewStatus`. Found by the live e2e; unit-tested. The send report now says `notify: false` when the alert did not go out | done |
| W16 | Screenshot review 12 Dec 2026 (`work/shots-v3/`): Messages "Send to N people" is a disabled lime button at 45% opacity on the dark composer until a message is typed; it reads as dark-on-olive. Disabled controls are exempt from WCAG contrast, but a clearer empty state (or a hint) would help. Phone designer gift/kind icon overlap fixed in this round | UI |

## v3.2 (build/v3.2-fixes, 13 Dec 2026)
| # | Issue | Owner |
|---|---|---|
| X1 | W1 update: welcome, reward-ready, birthday, slipping-away and win-back messages are sent; the Google review ask (G10) shows on the card page after a happy private rating. the **review_request** and **referral_thanks** automations are saved settings only (no Wallet message is sent for them; the friend's bonus stamp itself is settled on stamp) | UI |
| X2 | Staging Worker is **2,731 KiB gzip of the 3 MiB Free limit** with the embedded (sandbox) config; any new embedded image or theme risks the limit. The normal Static Assets config is ~230 KiB gzip; production should deploy that way (needs an environment that can upload Static Assets) | UI + Ram |
| X3 | Counter tablet: Screen Wake Lock works only where the browser offers it (Chrome/Android, Safari 16.4+); elsewhere the tablet's own sleep setting applies. Not checked on a real tablet | Ram |
| X4 | "From your logo" colours read the logo in the browser; a logo served from another origin without CORS offers no suggestions (all logos are same-origin `/media/` today) | UI |
| X5 | Onboarding wizard e2e can fail with "Please complete the quick check" when the local Worker's real Siteverify call through the sandbox proxy is slow (S5); passes on re-run | UI |
| X6 | Pixel 7 / iPhone 14 e2e and the 360/390/412 screenshots are Chromium viewports, not devices (V12) | Ram |
| X7 | Review ask, gift, offers, tablet and friend flows are proven on local D1 + staging APIs only; none checked on Ram's phone yet | Ram |

## v4 (build/v4-chatgpt, 14 Dec 2026)

### Ram's open decisions
| # | Decision | What is built today |
|---|---|---|
| D1 | **Wallet renderer**: keep the Worker-generated hero (`src/worker/wallet/hero-gen.ts`, `/brand/wallet/gen/v2/…`, works for every design) or the pre-rendered themes from `chatgpt/wallet-layering` (byte-checked artwork, only for designs that match a theme: `coffee-rings`, `barber-navy-8`) | Both: a design with a pre-rendered theme uses it; every other design gets the generated hero |
| D2 | **The 4-hour stamp cooldown default** for new stamp cards (V2): keep 4 h, or 0 | 4 h in the wizard; "Stamp again" lets staff override at the counter |
| D3 | **Manager and birthday scope** | Managers can do everything an owner can except make managers, touch the owner or the owner's invites (HP-SEC-16), and owner-only routes. The birthday message goes once a year on the day, from 10:00 shop time, with optional bonus stamps, only to customers who gave a birthday and ticked consent |
| D4 | **Google publishing access** (Pay & Wallet Console → "Request publishing access") | Not requested. The issuer is in demo mode: only allow-listed test accounts can save passes (`GOOGLE-WALLET-SETUP.md` §1, §7) |
| D5 | **Storage for owners' own photo upload** (V6): private R2 or another store | Preset backgrounds and logo upload (D1, ≤256 KB) only; own-photo upload is not built |
| D6 | **Apple developer account** (paid, so Ram's call) for Apple Wallet passes | Apple Wallet is a design preview only (`docs/APPLE-WALLET-PLAN.md`) |
| D7 | **Did the GIF hero animate on Ram's phone?** (W11) | Unconfirmed; every preview shows still pictures (`HERO_MOTION_CONFIRMED_ON_DEVICE = false`) |
| D8 | **A separate message to everyone** (for example a change to the card's terms) that is not marketing and so does not need the consent tick | **Not built.** Since `ff93f73` every campaign goes only to customers who ticked the consent box, per pass; there is no "service notice to every saved pass" type yet. Needs Ram's (and legal) view on what counts as a service message |

### Other v4 items
| # | Issue | Owner |
|---|---|---|
| Y1 | The Google save link (signed JWT) has no expiry: a forwarded link still adds that card (audit 14 Dec, open) | UI |
| Y2 | Withdrawing a sent message calls Google once per saved pass with no cap; route it through the outbox with send-side limits (audit 14 Dec, open) | UI |
| Y3 | Campaign alerts share Google's 3-per-24 h budget with class messages: a shop whose class already used its alerts that day sends campaigns as plain text (seen in the 14 Dec staging E2E: all four sends plain text, by design). Older class-wide messages from before `ff93f73` still sit on the E2E shop's class | info |
| Y4 | Staging's per-IP limits (sign-in 10 / 15 min, sign-up 5 / h, join + save + feedback 20 / 10 min, plus an edge burst gate of 20 / min) are shared by everything run from one sandbox IP. Run `staging-e2e-v3` before the live security suite; the suite waits out join/save/feedback and sign-in 429s by their Retry-After header and signs in only 3 times in the browser (with the Turnstile widget double) for open redirects (all 7+ payloads are unit-tested against `SAFE_NEXT`) | info |
| Y5 | The "not found" page for a signed-in owner (e.g. a mistyped `/j/<code>`) still uses the old top bar, whose links are under 44 px tall at 360/390 (seen by tapaudit; the 18 app routes are clean) | UI |
| Y6 | Nothing from v4 (Messages per pass, withdraw, Counter tablet code, managers) has been checked on a phone; every Wallet result is Google API readback on staging | Ram |
| Y7 | Sign-in/sign-up pressed before `/api/config` has loaded posts no Turnstile token (`getToken()` returns nothing while the site key is unknown), so the owner sees "Please complete the quick check" and must press again. UX only (the server still refuses); fix: let `getToken()` wait for the site key. Found by the live open-redirect test (14 Dec) | UI |
