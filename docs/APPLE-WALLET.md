# Apple Wallet: what is built, what Apple allows, what is still missing

**Status on 2026-12-14: NOT LIVE.** Apple Wallet is switched off everywhere (`APPLE_WALLET_ENABLED=false`). With the flag off every `/apple/*` route answers 404, and the card page offers no Apple button. Nothing here has been tried on a real iPhone. Any "Apple" output you can make today (tests, local dev with the flag on) is a **simulated** pass signed by `MockPassSigner`; a real iPhone rejects it.

Decision D6 (see `docs/OPEN-ISSUES.md`): Apple comes later. It needs Ram's paid Apple Developer account first.

## 1. What Apple allows (from Apple's own documentation and App Review Guidelines)

| Topic | Apple's rule | What we do |
|---|---|---|
| Is a loyalty card allowed? | Yes. App Review Guideline 3.2.1(iv) lists loyalty/store cards as an accepted use of Wallet passes. We use the `storeCard` pass style. | `storeCard` in `src/worker/wallet/apple/passjson.ts` |
| Picture on the front | A store card shows a **strip image** behind the primary field, **375 × 144 points** (750 × 288 px at @2x). Google's "hero" does not exist on Apple. | Strip slot declared (`strip.png`, 375 × 144). **We do not yet render a strip-sized version of our hero** (see §4). |
| Fields on the front | Apple's store card fits **one header field, one primary field and two secondary fields** comfortably (plus auxiliary fields). More are cut off. | Header = stamps `3/8`; primary = card title / "Reward ready"; secondary = reward (+ rewards ready). Capped by `APPLE_LIMITS`. |
| Lock-screen change messages | Use `changeMessage` only for **time-critical updates about the customer's own card** (e.g. "You now have 4 stamps"). **Never for marketing.** | `changeMessage` only on the stamp count and "Your reward is ready". Offers and campaigns never use it. |
| Images | **PNG only. No animation** (no GIF, no APNG motion). | All Apple images are PNG; the animated hero is Google-only and still unconfirmed on a device. |
| Locations | Up to **10** relevant locations per pass. | `locations` capped at 10 (`APPLE_LIMITS.locations`). |
| Web service auth | `authenticationToken` must be **at least 16 characters**. | Ours is **43 characters** (256 random bits, base64url), stored only as SHA-256, compared in constant time. |
| NFC (tap at the till) | NFC passes need a separate **NFC entitlement from Apple**, granted on request. | Not requested, not built. QR code only. |
| Cost | The Apple Developer Program costs **99 USD per year**. Without it there is no Pass Type ID and no signing certificate. | Not bought (spending needs Ram). |

## 2. What is built (simulated, flag OFF)

- **Tables** (migration 0012): `apple_passes` (random serial `apl<32 hex>`, token hash, last-modified tag), `apple_devices`, `apple_registrations`. All carry `tenant_id`; a registration takes the tenant from the pass row, never from the request.
- **pass.json builder** (`src/worker/wallet/apple/passjson.ts`): store card fields as above, barcode = the card code as QR, back fields for terms / privacy / booking, `webServiceURL = <APP_ORIGIN>/apple`.
- **Bundle** (`src/worker/wallet/apple/pkpass.ts`): `pass.json` + images + `manifest.json` (SHA-1 per file, Apple's format) + `signature`. The signer is an interface. `MockPassSigner` writes a file that says "Not signed by Apple"; `UnconfiguredPkcs7Signer` refuses until real keys exist.
- **PassKit web service** (`src/worker/routes/apple.ts`): register / unregister a device, list updated serials (`passesUpdatedSince`), fetch the latest pass, device log. Wrong token, missing token and another shop's serial all get the same 401.
- **Mode logic** (`appleModeOf`): `off` unless the flag is on; `simulated` until every key exists; **production never runs simulated** (it answers `off`).
- **Tests**: `tests/unit/v5-apple-ids.test.ts`, `tests/integration/v5-foundations.test.ts`, and the live staging suite checks that Apple routes are 404 with the flag off.

## 3. Why it is not live yet

1. No Apple Developer account (99 USD/yr, Ram's decision).
2. No Pass Type ID certificate, no WWDR intermediate certificate, no APNs key.
3. No real PKCS#7 (CMS) signer. WebCrypto in Workers cannot produce a PKCS#7 detached signature. A pure-JS signer (for example node-forge) is too large for our Worker: the embedded build is already close to the **3 MiB gzip** Free-plan limit (see `docs/PROGRESS.md` for today's size).
4. No strip-sized render of our hero.
5. No push: updating a saved pass needs an APNs push (HTTP/2, token-based `.p8` key) to the device.

## 4. What is still needed, in order

1. **Ram**: join the Apple Developer Program (99 USD/yr) — see `docs/RAM-ACTIONS.md`.
2. **Ram**: in Certificates, Identifiers & Profiles create a **Pass Type ID** (e.g. `pass.com.huhbyte.perks`) and its certificate; download the **Apple WWDR** intermediate; create an **APNs auth key (.p8)**.
3. Store them as Worker secrets (never in the repo): `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `APPLE_WWDR_CERT`, plus the APNs key id + key.
4. Build a **real PKCS#7 signer** that fits the budget. Options: (a) move the app to a **Static Assets** deploy (the Worker drops to roughly 80 KiB gzip, leaving room for a signer), or (b) a **separate small signer Worker** called over a service binding, holding only the Apple keys. Both stay on free Cloudflare services.
5. Render a **375 × 144 pt strip** (750 × 288 px) from the same hero generator (`src/worker/wallet/hero-gen.ts`), so Apple and Google show the same design.
6. APNs push from the outbox when a card changes.
7. Test on a real iPhone. Only then may anything say Apple Wallet works.

## 5. Privacy

Apple receives nothing from us until push is used. With push, APNs gets the device push token and an empty payload. Apple is added to the subprocessor list (`docs/privacy/DATA-FLOWS-AND-SUBPROCESSORS.md`) only when that starts. See `docs/data-residency.md`.
