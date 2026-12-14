# HuhPerks: Google Wallet messaging evidence and rollout plan
**Run:** 14 December 2026, 01:49 UTC (Ireland winter time). **Scope:** already-saved Flat Out Coffee (Demo), one private Google Wallet loyalty object. No customer campaign, issuance, billing, checkout or Apple changes.

## What was observed
| Check | Evidence | Result |
|---|---|---|
| Hosted bridge preflight | Owner-authenticated production `GET` returned HTTP 200 / `not_configured: invalid_test_window`. Sites environment revision 7 lists the pass/class pins, not the Google JSON or a test-window entry. | Hosted native writes not available; did not change settings or reopen the window. |
| Direct Google preflight | Existing owner-only Mac test credential authenticated; Google returned the exact active, saved test object, 2/9 stamps. | Live API verified, independently of Sites. |
| Silent message | One `TEXT` Add Message; follow-up object read found correct title, body, type and end time. | Live API verified. Expires 02:49:28 UTC. What the phone shows is pending. |
| Alert request | One `TEXT_AND_NOTIFY` Add Message; follow-up object read found correct title, body, type and end time. | Live API verified. Expires 02:49:29 UTC. Lock-screen delivery and rendering are pending. |
| Repetition | Running each action a second time with the same run returned `already-present-no-resend`. | No second Add Message call in either case. |
| Integrity | After each write, read-back matched the prior account, barcode, stamp balance, artwork, links, text modules and all unrelated object messages. | No stamp, QR or other pass state changed. |
| Regression | Node checks for the test runner, merchant practice messaging, hosted Wallet test bridge and packaged static assets all passed. Mocked cases: opt-in, quiet hours, scheduled expiry, cap, withdrawal, all four offers, invalid target, full message list, timeout, duplicate suppression and cleanup. | Automated checks only. Native cleanup, expiry rendering and campaign lifecycle not verified on Android. |

**Expected device evidence:** in Google Wallet, open Flat Out Coffee (Demo) and **Pass details**. Title for both: **HuhPerks Wallet test**. Bodies: **Silent card-only test. No action needed.** and **Android notification test. No action needed.** Only the second requests a push. Capture whether it appears on the lock screen, what title Android renders, and whether tapping it opens the right pass. Record phone/Android version, approximate receipt time and Wallet notification setting, not the QR or account identifier. After expiry, reopen and check that both cards' test notes are hidden. The pushed alert might remain in notification history; removing message data is not recall.

## Scope of the test runner
`scripts/check-wallet-messages-live.mjs` is an operator tool, **not** a hosted send endpoint. Use only a previously verified private test object. Run `inspect` with the approved local environment and owner-only key; no new credential in source, shell logs or chat. The write actions `silent`, `notify`, `remove-silent` and `remove-notify` also require a run UUID and `--confirm-single-test-pass`. Store the attempt journal in a private local directory via `WALLET_QA_JOURNAL_DIR`; reuse the same run/journal to reconcile timeouts. Never switch to a new run to bypass an uncertain send. Have one operator per pass; cleanup replaces the message array while preserving unrelated entries, so do not run it alongside other pass writes. Use the same run UUID to remove only its two test notes after device evidence. No test mode should be mounted on a public Site.

## Production plan, in order
1. **Finish the single-pass device run.** Prove silent vs buzz, tap target, notifications disabled (separate controlled attempt after the provider's window), expiry, withdrawal, and card unchanged on reopen. Never test the rate limit by spamming a real pass. This run proves writes, not phone delivery, and the hosted composer remains practice-only.
2. **Prove real checkout separately.** One verified paid sale updates the shared loyalty balance. Retry, duplicate confirmation, refund/void and stale/offline Wallet display must not add another stamp or redeem twice. Google and Apple Wallet plus web read from the same authoritative ledger; checkout doesn't wait on Wallet.
3. **Add a Google delivery worker behind a disabled-by-default flag.** Enforce tenant and staff permissions, verified pass ownership, separate opt-in, current consent at send time, quiet hours in the shop's time zone (including DST), expiration, and a per-member cap across campaigns. Google callback save/delete should be verified and handled idempotently; removing a pass isn't equivalent to cancelling loyalty membership. Use per-pass durable serialization and deterministic message IDs, an outbox with attempt reservations, limited retry for known safe errors, read-back reconciliation for uncertain ones and a kill switch. Never use a class-wide send for audience targeting.
4. **Keep one current promotion.** An expired or withdrawn promotion never returns. Retain the merchant's audit history and frame statuses as **Queued**, **Google accepted**, **Failed**, **Expired** or **Withdrawn**. Don't claim delivered/read from API acceptance. Keep routine progress silent; reserve lock-screen alerts for relevant, explicitly authorized uses. Do not mix checkout credits with promotion sends or silently fall back to another channel.
5. **Launch gate.** Prove issuer approval, signed callbacks, key lifecycle, multi-tenant isolation, suppression, consent and shop data terms. Trial with opted-in members only after Android device evidence and a shop's real verified checkout. Track booking taps, confirmed bookings where integrated, paid return visits and redemptions separately. Use a comparison group when there is enough volume. Apple remains a separate launch gate; do not make native promotion-push promises based on this Google run.

## Primary references
- [Google Add Message endpoint](https://developers.google.com/wallet/reference/rest/v1/loyaltyobject/addmessage)
- [Google Message schema and display interval](https://developers.google.com/wallet/reference/rest/v1/Message)
- [Google loyalty-card notification rules and cleanup](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications)
- [Google pass save/remove callbacks](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/use-callbacks-for-saves-and-deletions)

## Hosted HuhPerks follow-up: 14 December 2026, 02:15–02:20 UTC

This is a live HuhPerks run, separate from the direct Google API run above. Both tests were started from the signed-in, owner-only **Messages → Two-minute test · Ram** panel, on the pinned Flat Out Coffee (Demo) pass.

| Observation | Result |
|---|---|
| Silent and Android-alert request | HuhPerks showed **Google accepted** for both after Google read-back verified the title, body, notification mode, 120-second display interval and unchanged card fields. Expires at 02:17:33 and 02:17:36 respectively. |
| History | Both records appeared in Ram’s profile and Messages, then stayed in both histories as **Expired**. |
| Google Wallet web | A separate silent-only repeat from HuhPerks at 02:18 visibly rendered the actual title and message on the saved pass. After its 02:20:01 expiry, the two-minute note was no longer present on reload; an unrelated earlier note was still visible. The pass stayed at 2/9. No second Android alert was requested. |
| Mobile | The owner confirmed the test message was gone on their phone. No Android lock-screen presentation or push receipt was confirmed, so do not mark push delivery as proven. |
| Cleanup | The temporary Sites secret and test window were removed and the private Site redeployed with native test sending off. The test-specific Google credentials were revoked; the two older credentials were not modified. No billing, production campaign, Apple Wallet, checkout or stamp changes. |

The confirmed boundary is now hosted HuhPerks → Google acceptance and web display → expiry in web and on the owner's phone → persistent merchant history. The data still does not establish a guaranteed or observed lock-screen alert. The production campaign rollout gates above remain open.
