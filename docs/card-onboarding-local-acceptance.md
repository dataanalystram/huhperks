# Card onboarding: local acceptance notes

## What the two references establish

- Fourth Visit's signed-in designer uses a persistent Wallet preview, one setting per tile, a chooser with a plain-language card description, and a notice that changing the active kind affects existing cards. Its public [card-type guide](https://fourthvisit.com/cards) describes the business rules. The signed-in comparison stopped at choosing a card to preview; it did not confirm or publish a change to the reference shop, which already had issued cards.
- The private HuhPerks ChatGPT demo puts a live wheel next to prize inputs. Its programme setup and practice transactions use browser-local state, not the production database, payments or Wallet APIs. The bundled demo was reviewed alongside the live Spin walkthrough. The demo deliberately has shorter core wizards; localhost also supports branding, gift settings and a final review. The demo's prepaid bonus cap and structured coupon minimum/discount are simulation features, not implemented local counter features; don't imply parity or enable payments.
- Localhost had a nested prototype layout that imposed device widths on a narrower preview, plus a separate Stamps editor path. The local setup now shares one wizard, preserves each kind's options, and shares preview sizing without changing the existing designer tiles. The prize step defaults to the live odds wheel, with Apple and Google previews a tap away.

## Reproduce locally

1. Open `/app/card/design/kind`. Select a card type; browsing alone leaves the active revision unchanged.
2. Keep/use the selected card. Fill the rules, then the branding steps. Spin shows the odds as you change prize names or frequency.
3. On Review, check or reopen any setting. A reload before publishing restores the tab's draft. Sample actions don't touch real member data.
4. Save once. Reload Review and the designer; inspect the signed-in Program API or local D1 for the active revision. For design-only kinds, saving a test design is not activating a live counter.
5. Select the next card in the same shop and repeat.

| Card | Rules walked in local acceptance |
| --- | --- |
| Stamps | Threshold, first stamp, earned reward, halfway gift, colours, background, stamp style, name and logo |
| Challenge | Length, final reward and link, delay, rest allowance, closures, reminder, day layout and branding |
| Spin to win | Threshold, first stamp and title, prize names and odds, gift and branding |
| Points | Earning basis and rate, reward and point cost, branding |
| Levels | Name, visit threshold and perk, branding |
| Prepaid | Top-up amounts, extra credit, branding |
| Membership | Cycle, visit allowance, plan name and price, branding |
| Visit pack | Size, name, expiry and price, branding |
| Coupon | Offer, expiry, terms and branding |

## Boundaries

All edits were exercised on isolated local test shops; the checkout/Wallet adapters were not switched to production. Stamps, Challenge and Spin are the counter-enabled kinds in this codebase. The other six save test designs only. The Worker guards a live shop's active card against replacement with a design-only kind. A welcome stamp requires both its card and join-page setting for Stamps and Spin; retries grant it only once and it does not count as a paid visit.


## Repeat verification (17 December 2026)

- Fresh localhost pass 1 (desktop): 9 browser checks passed. Fresh pass 2 (emulated Android): 5 passed and 4 desktop-only cases skipped. Both walked all nine types and every setup step, checked the unpublished draft, saved once, and reloaded the current revision.
- Direct D1 read on both independent databases: schema 15, integrity check OK, no foreign-key violations. Each lifecycle shop had 10 unique revision rows (initial revision plus nine saves), nine distinct kinds, and a tenant-correct current Coupon revision. A fresh Worker process on the desktop database served the exact saved coupon offer.
- Build, typecheck, diff check, and 467 unit/Worker tests passed. Access-control coverage includes signed-out and foreign-shop access denied, staff restricted from publishing, cross-site writes refused, and no mutations on denied requests. The local card route had CSP and nosniff headers. These are defensive checks, not a penetration test.
- Two additional browser flows passed: Stamps (owner signup, customer join/consent, mocked Wallet, staff stamp and undo, single redemption), and Challenge (counter check-in visible on the customer card, no duplicate same-day check-in). Challenge claim and replay are also covered by the Worker integration tests.
- **Spin counter blocker, reproduced twice.** The desktop wheel displayed “Test biscuit”; the phone wheel displayed “Test espresso”. Both successful redemptions consumed four stamps and saved the generic “Spin for a treat” in D1 instead of the prize shown. The current browser picks the prize and the server saves the generic reward. The server should pick and persist the result with redemption, then the wheel and history should display that same result. Retry must return the original prize. Setup passes; this is not a counter release pass.
- Six types still save design only. Real Wallet delivery on a physical Android or iPhone, production Cloudflare configuration, and payments were not part of this local run.


## Verification after the Spin fix (17 December 2026)

- Rechecked the Fourth Visit card chooser and its [published Spin rules](https://fourthvisit.com/cards), and the private HuhPerks demo's live odds wheel. These are behavioural and design references only; no external shop was changed and the demo wheel is practice-only.
- The Worker now chooses the prize from the current published weights, and D1 commits it with the stamp deduction and ledger entry. The UI displays only the saved award. The draw uses the published revision and refuses a stale change rather than spending on a different revision. Retry returns the first successful result. Sources: [OWASP transaction authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html) and [Cloudflare D1 batch documentation](https://developers.cloudflare.com/d1/worker-api/d1-database/).
- Three fresh databases: desktop (10 browser tests), emulated Android (6), and iPhone-sized Chromium (6). All nine cards walked from selection through editing every setup screen, review, save, and reopen in each run. Each D1 database passed integrity and foreign-key checks and contained 10 distinct revisions for its walkthrough shop (initial plus nine saves).
- Checked a real local Spin join, four paid stamps, reveal, and customer history in each run. The same saved prize appeared in the response and history; the new balance was zero. One extra desktop pass dropped the response after the server committed; retry showed the original prize with one redemption in D1. A Worker integration test also covered concurrent same-reference submissions and replay after changing the prize settings.
- Additional Stamps and Challenge counter browser checks passed. Total: 25 browser checks, 468 unit and Worker integration tests, all green. Browser checks use a simulated Wallet and do not certify physical Wallet behaviour. Six types are still design-only. Live promo rules and payout terms, real provider credentials, payment handling and staging deployment were not part of this verification.

