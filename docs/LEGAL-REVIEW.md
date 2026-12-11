# Legal review dependencies

HuhPerks makes **no** claim of GDPR (or any) compliance. These questions need an Irish/EU data-protection lawyer before real customers or shops. Engineering facts for each are in the linked docs.

| # | Question | Why it matters | Facts |
|---|---|---|---|
| L1 | Confirm roles: shop = controller, Huhbyte = processor for card data; Huhbyte = controller for merchant accounts | Drives contracts and notices | `docs/privacy/DATA-FLOWS-AND-SUBPROCESSORS.md` |
| L2 | Data processing agreement (Art. 28) template between Huhbyte and each shop, incl. sub-processor list and change notice | Required for processor role | same |
| L3 | Lawful basis for card data (contract with the customer for the scheme? legitimate interest of the shop?) and for booking-tap counting | Notice content | `docs/privacy/PRIVACY-NOTICE-REVIEW.md` P7 |
| L4 | ePrivacy: is the card token in `localStorage` "strictly necessary"? Session cookie for merchants? | Consent banner or not | P8 |
| L5 | International transfers: Cloudflare edge (global), Google Wallet (Google), optional Clerk (US) — DPF/SCCs adequacy | Transfer safeguards and notice | same |
| L6 | Retention periods for active cards, deleted-card ledger, audit log, logs, backups | Notice promises vs code | `docs/privacy/RETENTION-DELETION-EXPORT.md` |
| L7 | Data-subject rights process for card-only (anonymous-ish) customers: identification by card code, response times, who answers (shop vs Huhbyte) | No accounts for customers | same |
| L8 | Breach notification split (processor → controller without undue delay; controller → DPC 72 h) and the incident runbook | | `docs/runbooks/INCIDENT-AND-KEY-ROTATION.md` |
| L9 | Is a DPIA needed? (Probably not for pseudonymous stamp cards, but staff activity logs = employee monitoring angle) | | `docs/DATA-MODEL.md` (audit, checkout timings) |
| L10 | Staff/employee data: shop staff names and actions in the audit log; staff timing measurements | Employment-law angle | same |
| L11 | Consumer law: reward terms wording ("No cash value"), changing `stamps_required` mid-scheme, pausing/closing a scheme | Fairness to customers | `src/shared/program.ts`, statusCopy |
| L12 | Google Pay & Wallet API terms and brand rules for the issuer (Huhbyte as issuer on behalf of many shops) | Publishing approval | `docs/GOOGLE-WALLET-SETUP.md` |
| L13 | Huhbyte legal entity, address and contact for the notice; merchant terms of service; acceptable use | Missing today (P11) | — |
| L14 | Trademark/brand: "HuhPerks", third-party UI credits (CC BY 4.0 for unslop text if reproduced) | | `docs/DESIGN-REFERENCES.md` |

Until signed off: staging only, synthetic data only, no real customers, no live shops.
