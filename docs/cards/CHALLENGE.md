# Challenge card: gym pilot and verification

## Recommended pilot

Start with **14 calendar days**, **one rest day per challenge week, two total**, and a **15-minute delay** after the staff scan. Use the **Weeks** layout. Set only the days the gym actually closes; Sunday was closed in the synthetic test. Start with **no evening reminder**. A sensible sample reward is **one free guest pass**, with an optional link to clear guest-pass instructions on a page that opens without a login. Replace the sample reward and example link before starting a real pilot.

Fourteen days is long enough to encourage a second week of visits without asking members to commit to a month first. The delay is optional: **At the scan** is simpler if staff scan only after confirming the member's attendance. A wait does not prove that the member stayed at the gym.

## What members and staff see

1. Staff select the member at the counter and check them in. The first qualifying check-in starts Day 1, so Day 14 falls 13 calendar days after it.
2. With a delay set, the counter and web card show when today's check-in counts. The counter refreshes when the pending check-in becomes eligible. One member can only check in once per shop-local day.
3. Closed days count toward the calendar and never spend a rest day. A missed open day uses a rest day if both limits allow it. The weekly limit resets every seven days from the member's start date. An uncovered missed day ends the streak. A final rest or closed day is settled after the day ends; if the gym is shut, the member can collect when it reopens.
4. When the run completes, the customer web card shows the completion link if configured. The link stays after collection until a new run starts. Staff give the reward once at the counter. Neither the anonymous join configuration nor an incomplete member's card contains the link.
5. The editor's Apple and Google views are samples. On **Last day link**, switch from **In progress** to **Final day** to check the reward-ready state without awarding anything. The five layout thumbnails use the same artwork as the live sample.

## Test matrix

| Scenario | Configuration | Expected result |
|---|---|---|
| Short staff-led trial | 7 days, at the scan, 1 weekly / 1 total, Sunday closed, reminders off | Immediate check-in; no waiting state or reminder; a second scan that day does not count again. |
| Recommended gym pilot | 14 days, 15 minutes, 1 weekly / 2 total, synthetic Sundays closed, reminders off, Weeks, guest pass | Started Monday: 10 accepted check-ins + 2 rest days + 2 closed days cover 14 days. The final closed Sunday settles overnight. The guest pass is claimable once and the link remains available after collection. |
| Longer test | 42 days, 90 minutes, 2 weekly / 10 total, Wednesday closed | 9 pm is disabled in quiet hours and only saves when the shop's quiet hours start later. Saved options reload from the Worker; an existing run keeps its original duration. |

Browser coverage: `e2e/card-challenge-link.spec.ts` (desktop and two emulated phone layouts). Persistence, staff/shop boundaries, time control, closures, rest, reward, repeat claim and reminder rules use the local Cloudflare Worker/D1 integration tests in `tests/integration/challenge.test.ts`; pure rules are in `tests/unit/challenge.test.ts`. Browser tests replay future customer and counter states to check their display; the D1 suite verifies how those states are reached.

## What to check before a real pilot

- Confirm actual opening days, how staff scan, and the staff instructions for handing out a guest pass. Do not edit an active pilot's reward or other challenge rules without reviewing the effect on current members. Existing runs preserve duration, not every setting.
- The final-day link is on the **web card only**. Native Wallet link display and actual reminder delivery were not verified. Do not promise phone alerts.
- There is no Challenge check-in undo or self-serve QR station support. Staff should verify the selected member before checking in.
- Challenge check-ins are not paid-visit events in Numbers. Do not use paid-visit totals to measure participation.
- No GitHub push, Cloudflare deployment, or change to the user's existing Gym card was made for this recommendation.
