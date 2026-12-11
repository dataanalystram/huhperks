# Review of the draft privacy notice (`/privacy`, `src/web/pages/Misc.tsx`)

Reviewed 11 Dec 2026 against the code at `c5c270f`. This is an engineering accuracy review, not legal advice. The page already carries a "Draft for legal review" banner — keep it until a lawyer signs off.

## Accurate today
- Shop = controller of customer card data; Huhbyte = processor; Huhbyte = controller for owner/staff accounts (matches `docs/privacy/DATA-FLOWS-AND-SUBPROCESSORS.md`).
- No name, email, phone or payment asked from customers (true: join takes only a browser-generated token).
- Google receives shop name, card code and stamp count when the card is saved (true; also reward text/terms, logo, links and an object id containing the internal card id — add "and the card's reward details").
- No marketing messages, no ad sharing, no tracking cookies (true: only the `__Host-hp_session` cookie for owners/staff; customers get none; card token is in `localStorage`).
- Delete card any time; link stops working; Wallet pass marked expired (true).
- Cloudflare hosting with EU jurisdiction for stored data (true for D1).

## Inaccurate or missing — fix before any real customer
| # | Notice text | Reality | Suggested change |
|---|---|---|---|
| P1 | "kept … up to 24 months of inactivity, then deleted" | No inactivity deletion exists | Implement the cron (see RETENTION doc) **or** change the text to the real rule |
| P2 | "Security logs are kept for 30 days" | Audit events kept indefinitely; Workers Logs retention is Cloudflare's | State shop activity log retention and Cloudflare log retention separately, with real numbers |
| P3 | "We don't log card links or sign-in tokens" | Card tokens: true (body only). **Invite tokens appear in API paths → Workers Logs** (HP-SEC-06) | Fix HP-SEC-06 first, then the sentence is true |
| P4 | (missing) IP address | IP processed by Cloudflare on every request; hashed IP stored ≤ 2 h for rate limiting | Add a line: "We use your IP address briefly to stop abuse (rate limits)." |
| P5 | "Taps on the booking link … counted, not linked to a booking" | Each tap row stores the card id | "…counted per card; we never see whether you booked" |
| P6 | "For a copy of your data, ask the shop or contact us with your card code" | No contact channel, no documented process | Add a real contact (email) and the access process; response deadline per law |
| P7 | (missing) lawful basis | — | Legal to decide (likely shop's legitimate interest / contract for the loyalty scheme) |
| P8 | (missing) local storage disclosure | Card token in `localStorage`; ePrivacy "strictly necessary" exemption likely applies | Legal to confirm; mention "stored on your phone so the card opens next time" |
| P9 | (missing) Google as independent controller for the Wallet app | — | Keep "Google's own privacy policy applies" + link |
| P10 | (missing) owner/staff section | Email, name, password hash, sign-in sessions, audit of actions | Separate short section or a merchant privacy notice |
| P11 | "Contact: to be added" | — | Required before launch (controller identity: Huhbyte legal entity + address) |
| P12 | Clerk (optional, US) | Not listed | If Clerk is ever enabled, list it with the transfer safeguard |

No "GDPR compliant" claim appears anywhere in the UI or docs; keep it that way.
