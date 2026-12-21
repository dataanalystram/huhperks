# Points setup and verification

**Status: design and rehearsal only.** Saving a design stores its settings in local D1. It does not activate Points at the till or issue a Wallet pass. The separate stamp ledger does not award or spend stamps on a Points card.

## Setup

1. Choose **Points**. Set a rate for every currency unit spent or a flat rate for each visit.
2. Add up to five rewards. The editor shows the spend or visit threshold from zero, before welcome points. It does not estimate an average bill.
3. Set **For joining** (0–100 welcome points). The sample Wallet preview shows the selected starting balance.
4. Set **Points end**: never, or 6, 12 or 24 months from the last visit. This is a stored draft rule, not a scheduled expiry or reminder.
5. Check Colours, Background, Stamp, and Name and logo. Review, then **Save design**. The practice checkout uses sample points only, updates both Wallet previews, and lets you try each configured reward.

The reference product's editor also offers a spend or visit rate, up to five rewards, a joining bonus and inactivity expiry. Its spend slider tops out at 10 and its visit slider accepts single-point increments from 1 to 50. HuhPerks keeps its existing 20-point spend limit and its stamp-mark design step. No the reference product checkout or native Wallet pass was exercised in this comparison.

Before live activation, implement a Points ledger with separate checkout amounts, once-only credit and redemption, expiry and reversals, then verify staff and customer read-back. Do not reuse the stamp balance as points.
