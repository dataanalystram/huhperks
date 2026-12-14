# Merchant Join Page options

Reference review: the reference app’s signed-in Join Page controls were inspected without saving or changing them. This is equivalent practice functionality, not a public signup or Wallet issuer.

| Option | HuhPerks practice behavior |
| --- | --- |
| Join link and poster | Same private customer page. Copy link and Open are available. |
| Your card, Button, Outline, Banner, Corner | Each style renders the same HTML that Copy HTML returns. The copied URL still requires private Site access. |
| Headline and welcome text | Draft fields update the same form renderer in the phone. The standalone page uses the saved values in this browser. Headline 60 characters; welcome 200 with a counter. |
| Welcome stamp | Optional and off for existing practice configurations. Adds one stamp on first sample-card creation; it does not add a visit or spend, and is not retroactive. The embedded phone only simulates the bonus and does not change the ledger. |
| Ask for their birthday | Optional month/day; omitted when off. Entered test values are not stored. |
| Ask for their email | Optional and off by default. A browser-valid test email can be entered but is neither stored nor sent. Real card recovery is not connected. |
| Opening hours, Instagram, address | Editable on this page. Blank overrides hide the field. Instagram normalizes an @handle or Instagram profile URL to a safe link; address opens a map search. Existing shop details are suggested until saved here. |
| Save / Discard | Save applies to the standalone practice page in this browser. Discard restores the last saved options. No public page changes. |

The customer page does not store names, birthdays, or email addresses entered in the form. It can save only the existing fictional practice member to the browser’s local ledger.

## After signup

The confirmation renders the entered sample first name, the current practice stamp balance, and the shop’s saved art. Apple and Google buttons change the on-page preview only. Both use a deliberately non-scannable illustration; neither issues a pass, sends customer data, or modifies an existing Wallet. The merchant’s embedded phone preview does not change the practice ledger. Try again resets the form, not the existing practice card.
