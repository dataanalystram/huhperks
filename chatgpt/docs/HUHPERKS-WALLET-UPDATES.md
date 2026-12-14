# HuhPerks Wallet updates: current notices, complete shop history

## Where to try it

In the private HuhPerks preview, open **Messages → Message history → Open customer view**. In the composer, **Queue test only** logs a simulated promotion. The Google and Apple Wallet designs in Card Studio and Counter can also show the relevant current notes. The rehearsal is browser-local and never writes to the actual Google Wallet pass or sends a push, email, or SMS.

## What customers see

| Event | Visible behavior |
| --- | --- |
| Ordinary confirmed visit | The stamp count changes; no new message. |
| Final stamp | A single current reward notice shows the reward and how to use it. It is derived from the current practice balance, not appended on every refresh. |
| Reward redeemed or balance corrected below the goal | The ready notice clears. The existing checkout/activity ledger still records those events. |
| New shop promotion | Only the latest eligible promotion appears; its expiry is the earlier of the selected 1-, 3- or 7-day lifetime after simulated delivery and midnight after the offer’s last day. Quiet hours and the chosen weekly cap still apply. The test default is one promotion per week. |
| Promotion expires or is withdrawn | The promotion disappears without resurfacing a previously superseded promotion. A scheduled promotion canceled before it starts does not replace the current one. |
| Customer turns off promotions | The current promotion disappears for that practice customer; reward notices still work. New practice sends also exclude them. |

The customer view checks expiry while open. Other preview surfaces redraw using current time when opened or refreshed. Date and time for practice campaign scheduling/expiry use the browser's local time zone.

## What the shop keeps

**Message history** shows the title and copy, simulated recipient count, time logged, simulated delivery time, quiet-hours holds and the current state: Scheduled, Current, Hidden by preference, Replaced, Expired, or Withdrawn. The withdrawal timestamp is recorded. Withdrawing does not delete the entry. The preview does not use a “delivered” label because it does not send anything. Existing browser-local queue entries are retained and receive a seven-day expiry if no expiry was previously saved. The separate customer activity log remains the source for confirmed visits and redemption, not delivery history.

## Native Google Wallet plan (not connected in this preview)

- Keep a durable, per-shop send ledger outside Wallet. Use stable event and message IDs; store queued, attempted, accepted/failed and withdrawn timestamps separately. Do not equate issuer API acceptance with phone delivery. Restrict staff visibility, define retention and access controls before using real customer data.
- Prefer an in-place card status field for progress and the current reward. Ordinary stamp updates are silent. For Spin to Win, the current status should change from **Spin ready** to the prize, then clear when claimed.
- Publish a promotion only when opted in. Use Google's documented message expiry and remove/replace only HuhPerks-owned entries on the specific pass. Preserve other fields, class-wide notices and the scannable QR. Never clear a shared class to tidy one customer's pass. Serialize wallet writes per pass and re-read on failure so a delayed retry cannot bring back an obsolete notice.
- An optional reward-unlock push is a one-off event per reward cycle. Enforce the send budget and deduplicate atomically before a provider call; reconcile uncertain provider responses rather than blindly retrying. Expiring or withdrawing a pass message does not recall a lock-screen notification already delivered.
- Before enabling live delivery, verify on a separate Android test pass: one reward notification, duplicate checkout, replacement, expiry, opt-out, withdrawal and unchanged barcode/balance. No production issuance or billing is part of this change.

References: [Google Wallet loyalty notifications](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications) and [Google Wallet Message API](https://developers.google.com/wallet/reference/rest/v1/Message).

## Archived QA evidence

The two-minute operator test is not part of Messages or customer profiles, and its route is not mounted on the deployed site. The saved [Google Wallet test evidence](GOOGLE-WALLET-MESSAGING-EVIDENCE.md) and existing test data remain separate from normal composer history. No test receipts are inserted into the merchant’s message history. Ram’s profile shows only practice composer entries which included Ram as a recipient. Live campaigns are not enabled.

In the practice composer, **Hide this message after** and the computed date are shown before queueing. Offers require a last day. The browser-local default is seven days; a merchant can save one, three or seven days under **Never too much** and override it for each message. Changing the default never rewrites an existing record. Use **Cancel scheduled test** before simulated delivery or **Hide from customer view** afterward; the audit entry is retained.

The customer profile shows five composer messages at a time, newest first. The exact range and Newer/Older controls help customers’ histories stay compact without hiding older entries.

## Composer QA, 14 December 2026

An isolated practice browser queued a welcome message at approximately 02:30:15 UTC for 02:31 UTC. The history changed from Scheduled to Current at 02:31, the customer view displayed it, and opt-out hid it without losing history. Also verified all six audience groups, all three templates, draft reload, immediate practice delivery, four offer types with expiry validation, scheduled cancellation, withdrawal without reviving older notes, weekly cap, quiet hours, default lifetime and per-message override. Birthday and win-back controls saved and loaded their drafts without adding any history row or sending anything. These are simulation outcomes, not live Wallet delivery.

### Birthday and offer follow-up

The practice customer profile can save an optional birthday as day and month only. Invalid dates are rejected and a valid date survives refresh without changing the stamp balance. The offer expiry input aligns with the other inputs for all four offer types on desktop, stacks cleanly on a narrow phone, and retains the calendar picker.

With a sample member's birthday set to that day, saving the enabled birthday and win-back drafts produced no automatic queue entry or bonus stamp. A separately queued, single-recipient birthday simulation reached Current and appeared in both the profile and customer preview. Quiet hours were also verified to hold a practice message until 08:00. No native push or bonus stamp was sent or awarded. A live birthday trigger, exactly-once bonus award, and Wallet delivery from the Messages tab are not implemented.
