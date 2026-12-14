# Evidence matrix

How each claim is proven, honestly marked. **Nothing here is live-verified on Google's servers or on a physical phone yet.**

Legend: ✅ proven at this level · ◐ partly (see note) · ✗ not proven · — not applicable

| Requirement | Unit (rules) | D1 integration (miniflare) | Browser e2e (Playwright, local Worker + mock wallet) | Live staging (mock wallet) | Google API (real) | Physical Android |
|---|---|---|---|---|---|---|
| One paid visit = one stamp | ✅ | ✅ | ✅ | ✅ | ✗ | ✗ |
| Duplicate checkout / concurrent submits never double-stamp | — | ✅ (concurrency + idempotency tests) | ◐ (sequential only) | ✅ duplicate ref | — | ✗ |
| Lookup/scan alone never awards | — | ✅ | ✅ | ✅ | — | ✗ |
| Counter QR never awards; join retry-safe | — | ✅ | ✅ | ✅ | — | ✗ |
| Undo / redeem once / second redemption denied / reversal | ✅ | ✅ | ✅ (undo + redeem) | ◐ (stamp only) | — | ✗ |
| Near threshold (7/8, 8/8) and after undo | ✅ | ✅ | ✗ | ✗ | — | ✗ |
| Cross-shop isolation | — | ✅ | ✗ | ✅ 26 probes (HP-SEC-01 found) | — | — |
| Staff cannot do owner actions | — | ✅ | ✗ | ✅ 11 routes | — | — |
| Customer link has no staff authority | — | ✅ | ✗ | ✅ | — | — |
| CSRF / origin / JSON-only | — | ✅ | — | ✅ | — | — |
| Security headers, cookie flags | — | ✅ | — | ✅ | — | — |
| No secrets in bundle/repo | — | — | — | ✅ bundle scan; gitleaks CI | — | — |
| Wallet pass created at current balance and updated in place 0→1 | — | ✅ mock + Google adapter with **intercepted** endpoints | ✅ simulated wallet | ✅ simulated wallet | ✗ **no issuer credentials yet** | ✗ |
| Stale job never overwrites newer balance; bounded retry; outage recovery | — | ✅ | — | ◐ (fault injector exists; not run live) | ✗ | ✗ |
| Save-link JWT is valid for Google | ✅ signature + claims verified locally | ✅ | — | — | ✗ | ✗ |
| Encrypted export + restore | — | — | — | ✅ drill on staging D1 → local D1 | — | — |
| Responsive (no sideways scroll), keyboard focus | — | — | ✅ desktop + Pixel 7 emulation | — | — | ✗ |
| Camera scan + camera-denied fallback | — | — | ◐ manual entry path; camera denial not emulated | — | — | ✗ |
| Staff checkout < 5 s | — | ✅ timing recorded/reported | ◐ synthetic | ✗ | — | ✗ (needs trained staff) |
| Apple Wallet | — | — | design preview only | — | — | ✗ (not built, by decision) |

## Blocked items and Ram's steps
- **Google API live:** follow `docs/GOOGLE-WALLET-SETUP.md` steps 1–5 (demo issuer, separate service account, allow-list). Then the UI agent switches staging to `WALLET_MODE=google` and reruns.
- **Physical Android acceptance:** needs one Android phone signed in to an allow-listed Google account; script in `docs/GOOGLE-WALLET-SETUP.md` §6.
- **Mobile Safari/iOS browser fallback:** not run (no device).

Sources: `tests/unit/*`, `tests/integration/*` (107 tests green on `build/sec-docs`), `e2e/flow.spec.ts` (3 tests; owned by the UI agent), `tests/security/staging-live.test.mjs` (16 checks, `docs/security/LIVE-TESTS.md`), `docs/runbooks/BACKUP-RESTORE.md`.

## Real-device Google Wallet saves (Ram, Android, staging demo issuer)

| Date | Shop | Hero | Result |
|---|---|---|---|
| 12 Dec 2026 | Barber test shop (Navy, scissors, 8) | pre-rendered `barber-navy-8` | Saved, showed 1/8 |
| 12 Dec 2026 | Pet groomer shop | Worker-generated hero | Saved (confirmed by Ram) |
