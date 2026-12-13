# HuhPerks counter practice handoff

The private practice app lives in `dist/`. The GitHub copy is under `chatgpt/`.

| Path | What to verify |
| --- | --- |
| `#dashboard/today` | Select a built-in or uploaded brand logo in **Your card → Name and logo**, save the practice card, and reload Today. The counter art should match that saved choice. Changing the stamp symbol alone must not replace an explicitly chosen business logo. Check the printable Arcade sign as well. |
| `#dashboard/pilot` | Ledger history shows five rows per page, with Newer and Older navigation. Refresh preserves the current page; a successful checkout goes back to the latest entries. A disconnected Wallet does not receive balance updates. |
| `#dashboard/rehearsal` | Start at zero, cancel a practice checkout, confirm a paid visit, retry the same confirmation, fill the card using separate checkouts, redeem once, and restart. The preview and receipt should agree at each step. |
| `#dashboard/card/design` | The Stamp target, colour and photo controls, and programme settings share the same slider styling. The numeric value and preview still update using native range inputs; swipe-to-redeem is separate. |

The pilot server retains the most recent 20 events. The UI paginates those records; earlier events are not stored and are not recoverable through the UI. Rehearsal is browser-local and never writes to the shared ledger or changes a live Wallet pass. Do not copy real customer data, pass identifiers, or credentials into the source or test fixtures.

To verify from the project directory (or `cd chatgpt` in GitHub):

```sh
node scripts/build-worker.mjs
node tests/check_hosted_static_assets.mjs
CHROMIUM_PATH=/path/to/chromium python tests/check_pilot_pagination.py
CHROMIUM_PATH=/path/to/chromium python tests/check_visit_rehearsal.py
CHROMIUM_PATH=/path/to/chromium python tests/check_settings_ranges.py
```
