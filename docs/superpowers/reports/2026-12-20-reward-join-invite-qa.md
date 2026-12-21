# Reward, Join and Invite: local QA
Date: 20 December 2026. Target: HuhPerks source checkout and Worker, using synthetic shops in disposable local D1 databases. Localhost 8790 was refreshed only after checking the new Worker route and matching the compiled source. Gym was checked read-only.

## Reward
- Browser coverage: eight presets, five celebration modes, 21 effects, eight finishes, motion controls, colour modes and four custom colours, seal/pattern, word tokens, stamps bounds, all moment rows, Wallet switch and message, both Wallet previews, phone states, draft/publish/discard, and the explicit confirmation before allowing swipes.
- Verified that drafts do not reach the public card, the preview does not call mutation endpoints, and the published settings do reach the customer card. Browser checkout covers Stamps and Spin, halfway gifts, swipe, server-selected prize, failure/retry, and the server-issued ticket. Backend checks cover owner-only saving, cross-shop isolation, staff checking the ticket, ticket expiry/reversal, retry idempotency, and the mock Google Wallet per-cycle update.
- Fixed misleading partial-publish feedback and retry; failure to load Wallet settings no longer opens an editor with assumed defaults. Normalized displayed and saved text to the rules used by the Worker. No celebration now previews the static reward message (not an animation); customer timing follows the selected length, with a short static message for reduced motion.
- Wallet design previews and mocked provider updates are not native Apple/Google Wallet or real push-delivery tests. Birthday and card-anniversary celebration rules save but do not yet play. Challenge and design-only cards intentionally do not show Stamp/Spin reward-editing controls.

## Join and website HTML
- Checked all five snippets (Your card, Button, Outline, Banner, Corner) copied out of the editor and rendered on a separate site; they open the real public Join page and attribute a test enrolment to Your website. The poster, current custom link and previous valid link open the same shop.
- Changing pasted HTML affects only the site's widget. Saving Join settings updates the hosted page behind existing links. Widget artwork is a snapshot: replace the old HTML to update its look. Unlike HuhPerks, the reference editor describes its Your card artwork as auto-updating. Localhost snippets are for local testing, not public websites.
- Checked link copy/open, code show/hide, preview without writes, welcome settings, optional email/birthday and consent, location information, discard, custom slug, real synthetic enrolment and simulated Wallet save. Join saves now validate and commit welcome and visit details together; the shop website setting is preserved. Optional email is not customer card recovery.

## Invite
- Bring a friend: a test friend joined through a shared link; the first eligible paid visit awarded the configured bonus to both cards once. Repeating the checkout did not award another bonus; the owner view reflected it.
- Staff invites: create, copy fallback, accept, permissions and removal were exercised; the server tests cover single use, expiry, revoke and role checks. Clipboard failure does not display a success confirmation. No external invitation was sent.

## Rerun
Use a new local D1 database and a dedicated Wrangler port. Set E2E_BASE_URL and CHROMIUM_PATH as appropriate and run the Reward, Join and Invite browser specs (reward-studio, celebration-lottie, spin-prize, card-gift-claim, editor-actions, join-widgets, join-success, join-invite-audit). Browser coverage uses Chromium desktop, Pixel 7 and iPhone 14 viewport profiles; these are not physical phones. Run the corresponding Vitest unit and integration suites, especially reward-studio, reward-moment, gifts, card-section, google-mode, join-page, join-link, referrals, and authorization. No production deploy, GitHub push, or real Wallet notification.
