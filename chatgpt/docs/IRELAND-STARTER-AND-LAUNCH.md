# HuhPerks in Ireland: Starter, billing and a five-shop pilot

**Recommendation:** launch **The Next Cut Club** with independent barbers in Limerick before trying cafés or a national campaign. Test one price, **€29 per location per month** before VAT if applicable, with the first five shops after the trading and product gates below. Keep €39 as a later test if merchants value the setup and reporting enough to pay for it. No annual lock-in, setup fee for this cohort, or per-stamp surprise.

## The offer the owner should see

> **Turn first cuts into regulars.** We design the card, set it up at your till, and show you how many first-time clients came back.

- **Starter:** first 100 qualifying paid visits per location, no expiry date or card. Shop opts in explicitly to any later paid plan. Present the price, currency, applicable VAT, total, cadence and cancellation before consent.
- **Unlimited:** GBP or USD pricing and international checkout are out of scope. Use one EUR location plan with no per-visit fees and a modest commitment to staff setup and readable return reporting.
- **Meter:** one confirmed eligible paid checkout = one used visit, even with multiple stamps. No join, welcome stamp, bonus, void, test checkout, or replay. Today’s prototype reads this browser’s practice ledger and never blocks anything.
- **Pilot cap treatment:** show light reminders at 75 and 90. At 100, show the next steps without charging or converting. For a live launch decide the grace period up front; protect already-earned rewards, customer access and merchant exports if they don't upgrade. Don't ship a hard cap until operations can support it.
- Do not market the offer as a new way to process customer payments. Shops keep taking haircut payments through their existing till; this plan is how they pay **HuhPerks**.

## Why this offer, not just free stamps?

| Competitor | What merchants can get |
|---|---|
| [the reference app](https://reference-app.example/pricing) | 100 free stamps. Advertised USD monthly price: $8 for the first year, then $29/month (checked 13 Dec 2026). [Free card design](https://reference-app.example/design) is already offered. |
| [Passcard Ireland](https://usepasscard.com/ie) | First 30 customers free; €29/month excluding tax for Pro. A close price anchor. |
| [Leal](https://www.getleal.com/pricing) | One free card with unlimited customers and stamps. “Free stamps” alone loses this comparison. |
| [Square Ireland](https://squareup.com/ie/en/software/loyalty) | €39 + VAT per location for the lowest monthly loyalty-visit band. Strong if the shop already uses Square. |

The positioning to test is not “we have a Wallet pass” or “the cheapest stamps.” It is **we set it up during a quiet slot, staff can use it in seconds, and you find out whether new clients came back**. Report observed return behaviour, not invented uplift or sales. Don't advertise live issuance on iPhone, Android, staff separation or cross-device stamping before verifying those flows with real devices.

## Five-shop playbook

1. **Recruit narrowly.** Ten warm intros or quick counter conversations to find five independent barbers with regular traffic and an owner on site. One neighbourhood at a time. Book quiet slots; no scrape-and-blast email or texts. [YC: manual recruiting and hands-on setup](https://www.ycombinator.com/library/96-do-things-that-dont-scale) · [Irish DPC on electronic direct marketing](https://dataprotection.ie/en/dpc-guidance/faq-consent-electronic-direct-marketing).
2. **Bring the shop’s card, not a pitch deck.** Open a clearly labeled sample with its name, show the scan at the till, and offer an A5 counter sign. Pick an owner-approved perk with low marginal cost: e.g., a beard tidy after four paid haircuts, not an automatic free haircut. Use the staff line: “Want to save your loyalty card? Scan here. No app to install,” only once actual pass issuance works.
3. **Prove it at the counter.** Aim for 20 saved cards per shop, median stamp time under 10 seconds, and 95% successful checkouts. Observe the first-to-second-visit rate only for customers with a full 60-day window; show n/N and exclude unpaid or voided visits. If using a prior cohort for comparison, disclose differences and avoid claiming causation.
4. **Sell the next month, then decide.** Target three of five owners willing to continue at €29. Ask why the others wouldn't. No ad spend until setup is repeatable and owners renew. Example for owner conversations: at €12 contribution per genuinely extra haircut, three extra haircuts cover €29 before VAT; that is an illustration, not observed lift.

**Counter opener:** “Can I show you what your own stamp card would look like? The point isn’t another app. It’s finding out who comes back for a second cut.”

## Billing in Ireland

- **Start with direct Stripe Checkout + Billing** once the business, VAT treatment and founder permissions are clear. A standard EEA card at €29 costs about **€0.89** for Payments + Billing (1.5% + €0.25, plus 0.7% Billing), before optional tax tools, premium/international cards, FX, refunds or disputes. Compare on the amount actually charged: a VAT-inclusive checkout increases the fee base. [Stripe Ireland pricing](https://stripe.com/ie/pricing).
- **Add SEPA later if shops ask.** €0.35 + 0.7% is about **€0.55** on €29, but asynchronous confirmation takes at least six business days. Don't activate paid entitlements on a pending debit. [Stripe SEPA documentation](https://docs.stripe.com/payments/sepa-debit).
- **Ship billing carefully:** use provider-hosted Checkout and portal, merchant opt-in, receipt/invoice, renewal disclosure and easy cancellation. Dedupe and reconcile provider events; distinguish trial, pending, paid, past due, cancelled and grace states. Never make the reporting meter authoritative for charge amounts; use a server-side entitlement ledger and expire checkout sessions safely.
- **Revisit merchant of record when going international.** [Paddle](https://www.paddle.com/pricing) advertises 5% + US$0.50; [Stripe Managed Payments](https://stripe.com/ie/managed-payments) adds 3.5% before payment processing and applicable Billing fees. Confirm underwriting, tax coverage, migration, payout and bundled human-service exclusions. Dodo’s headline rates vary by market/payment method and its [published agreement](https://dodopayments.com/terms-of-use.html) differs from its [pricing page](https://dodopayments.com/pricing.html); request a written quote before comparing.
- **VAT:** Revenue’s general Irish services-only threshold is **€42,500** in taxable turnover per calendar year. Electronic services take the standard **23%** rate where Irish VAT is chargeable, so €29 before VAT is **€35.67** including VAT. Receiving taxable services from abroad can trigger registration/accounting obligations below the normal threshold. Confirm the particulars with an Irish accountant before invoicing or selling cross-border. [Revenue thresholds](https://www.revenue.ie/en/vat/vat-registration/who-should-register-for-vat/persons-required-register-goods-services-abroad.aspx) · [VAT rates](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-VAT-rates.aspx) · [Electronic services](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/E/electronic-services.aspx) · [Foreign services received](https://www.revenue.ie/en/vat/vat-on-services/exceptions-general-place-supply-rules-services/received-services/index.aspx).
- **Founder permission:** if the person operating the business holds an employment-based Stamp 1, check their individual conditions with Irish Immigration Service Delivery or an Irish immigration solicitor before operating commercially or taking payments. Registering a company or using a merchant of record doesn't change personal permission. [Irish Immigration stamp conditions](https://www.irishimmigration.ie/registering-your-immigration-permission/information-on-registering/immigration-permission-stamps/).

No provider was connected, no card information solicited, and no merchants were contacted for this release.
