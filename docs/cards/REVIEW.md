# Card port, step 5: hub card + setup/designer phones for the eight other kinds — REVIEW

Branch `wip/reward-port`. Every kind except Stamps now draws the prototype's own programme phone
(`chatgpt/dist/program-studio.js` programmeWallet) on the hub, in the setup stepper and in the designer.

## What changed (step 5)

1. `src/web/app/desk/protoProgramme.ts` — PORT of `programmeWallet` + the `programmeArt` mapping, `setupSampleState`,
   `challengeSampleTime`, and `program-rules.js` `ProgramRules.start / view / money`. `programmeConfig(kind, saved)` maps
   each kind's saved settings (`src/shared/schemas/programs.ts`) onto the prototype's config model; where our API has no
   field the prototype's own default stands in (table below). Every value is escaped (`esc`), the logo goes through
   `safeImageUrl` (src/shared/proto-card.ts), and colours are only used when they pass the `#rrggbb` check.
   Levels generalise the prototype's three fixed tiers to our 2–5 (level 0's own name replaces the hard-coded "Starter").
   Coupon reads the prototype's percent / fixed offer out of our one-line offer text ("20% off", "€5 off").
2. `src/web/app/desk/programme-demo.json` — the prototype's demo settings per kind, written as our saved config + design
   (validated by the unit test; the gate publishes them).
3. `src/web/app/desk/ProgrammeFrame.tsx` — the phone (`.studio-phone` itself, no wrapper). `mode="setup"` = the stepper's
   sample customer and its practice run; `mode="start"` = the dashboard face (start state) for the designer.
4. `src/web/app/desk/ProgrammeScope.tsx` — the prototype page structure the CSS expects (setup: `.programme-onboarding
   [data-programme] > aside.programme-preview > .programme-wallet[data-setup-preview]`, opened inside the desk chain because
   the stepper is not a desk page; dashboard: `[data-programme-editor] > aside.programme-preview.desk-panel >
   .programme-wallet[data-programme-wallet]`; hub: the setup structure).
5. `src/web/app/desk/programme.css` — those wrappers are `display: contents` (the desk chain with `!important`, proto.css
   gives `.desk-shell` a white box otherwise); the prototype's phone widths (Google 312 × 624, Apple 370, both page − 52 px
   on narrow screens, hub 324); the copied `[data-programme=challenge]:has(#programme-setup)` rules (stage variables and the
   Apple QR spacing) keyed on the scope instead; two lowest-specificity fallbacks for our base styles inside the phone
   (Astryx `:where(small)` leading, the reset's `svg` vertical-align).
6. `src/shared/ui-ids.ts` — `UI.card.programme.{scope,preview,wallet,phone,viewport}`, on every element of the scope and the phone.
7. Hub (`Card.tsx`): every kind except Stamps draws the Apple face (the setup phone); Spin is off the stamp studio frame.
   Designer (`Card.tsx`): the programme dashboard face in its start state; the "tap the stamps" note is Stamps only.
8. `ProgramSetup.tsx`: the stepper preview draws the ported phone (practice run kept: Challenge days, Spin stamps, Visit
   pack visits). `setup.css`: on desktop the preview column scrolls rather than clipping the 312 × 624 phone.
9. `src/web/app/fit.css`: the narrow-screen `max-width:100%` guard skips the programme phone (it widened the points meter
   past the prototype's 90 %).
10. `scripts/card-parity.mjs`: `hub-<kind>`, `setup-<kind>-google`, `setup-<kind>-apple`, `designer-<kind>-google` for the
    eight kinds, on a second test shop that gets the demo settings published (and checked) before each kind. The prototype
    hub only draws stamps, so `hub-<kind>` compares against the prototype's setup phone (Apple) set to the hub card's
    324 px. Setup captures pin sticky chrome (our app header's bottom rule otherwise covers the phone's top row at 390).
11. `tests/unit/proto-markup-xss.test.ts`: the programme phone for every kind, both platforms, setup and start, editor on
    and off, with hostile strings, hostile numbers, bad logo URLs and bad colours; plus the demo settings parse as saved configs.

## Parity, programme phones (32 surfaces × 2 sizes, all PASS; worst 0.23 % at 1440, 0.32 % at 390)

No horizontal overflow at 390 or 360 on /app/card, /app/card/setup/<kind> and /app/card/design for any of the eight kinds
(the phone stays inside the viewport too).

| Surface | 1440×900 | 390×844 |
|---|---|---|
| hub-challenge | 0.20% PASS | 0.03% PASS |
| setup-challenge-google | 0.00% PASS | 0.00% PASS |
| setup-challenge-apple | 0.00% PASS | 0.00% PASS |
| designer-challenge-google | 0.00% PASS | 0.00% PASS |
| hub-spin | 0.04% PASS | 0.03% PASS |
| setup-spin-google | 0.23% PASS | 0.23% PASS |
| setup-spin-apple | 0.11% PASS | 0.32% PASS |
| designer-spin-google | 0.00% PASS | 0.00% PASS |
| hub-points | 0.04% PASS | 0.24% PASS |
| setup-points-google | 0.00% PASS | 0.00% PASS |
| setup-points-apple | 0.00% PASS | 0.19% PASS |
| designer-points-google | 0.00% PASS | 0.00% PASS |
| hub-levels | 0.04% PASS | 0.26% PASS |
| setup-levels-google | 0.00% PASS | 0.00% PASS |
| setup-levels-apple | 0.00% PASS | 0.21% PASS |
| designer-levels-google | 0.00% PASS | 0.00% PASS |
| hub-prepaid | 0.04% PASS | 0.26% PASS |
| setup-prepaid-google | 0.00% PASS | 0.00% PASS |
| setup-prepaid-apple | 0.00% PASS | 0.00% PASS |
| designer-prepaid-google | 0.00% PASS | 0.00% PASS |
| hub-membership | 0.04% PASS | 0.24% PASS |
| setup-membership-google | 0.00% PASS | 0.00% PASS |
| setup-membership-apple | 0.00% PASS | 0.20% PASS |
| designer-membership-google | 0.00% PASS | 0.00% PASS |
| hub-visit_pack | 0.04% PASS | 0.26% PASS |
| setup-visit_pack-google | 0.00% PASS | 0.00% PASS |
| setup-visit_pack-apple | 0.00% PASS | 0.10% PASS |
| designer-visit_pack-google | 0.00% PASS | 0.00% PASS |
| hub-coupon | 0.04% PASS | 0.26% PASS |
| setup-coupon-google | 0.00% PASS | 0.00% PASS |
| setup-coupon-apple | 0.00% PASS | 0.24% PASS |
| designer-coupon-google | 0.00% PASS | 0.00% PASS |

What is left in each diff is anti-aliasing at the phone's rounded corners: the prototype's setup stage is lime, ours is
the card's own stamp colour (purple for the Spin demo, hence spin's 0.23 % at 1440), and the hub card's corners sit on
our hub panel. Every sheet was opened and looked at; the faces are the same.

## Regression re-run on this commit (hub, designer, kinds, reward: 52 surfaces × 2 sizes, all PASS)

| Surface | 1440×900 | 390×844 |
|---|---|---|
| hub | 1.31% PASS | 0.81% PASS |
| designer-google | 1.82% PASS | 1.05% PASS |
| designer-apple | 2.31% PASS | 0.81% PASS |
| kinds | 2.81% PASS | 1.30% PASS |
| kinds-challenge | 2.33% PASS | 0.87% PASS |
| kinds-spin | 2.67% PASS | 0.85% PASS |
| kinds-points | 1.94% PASS | 1.35% PASS |
| kinds-levels | 2.12% PASS | 1.31% PASS |
| kinds-prepaid | 1.88% PASS | 1.04% PASS |
| kinds-membership | 1.66% PASS | 0.81% PASS |
| kinds-visit_pack | 2.66% PASS | 0.86% PASS |
| kinds-coupon | 2.53% PASS | 1.00% PASS |
| kinds-gallery | 0.78% PASS | 0.81% PASS |
| reward-card | 0.38% PASS | 0.46% PASS |
| reward-google | 0.41% PASS | 0.46% PASS |
| reward-apple | 0.38% PASS | 0.46% PASS |
| reward-moment | 0.00% PASS | 0.00% PASS |
| reward-finale | 0.00% PASS | 0.00% PASS |
| reward-foil | 0.00% PASS | 0.00% PASS |
| reward-confetti | 0.00% PASS | 0.00% PASS |
| reward-rain | 0.00% PASS | 0.00% PASS |
| reward-fireworks | 0.00% PASS | 0.00% PASS |
| reward-sparkle | 0.00% PASS | 0.00% PASS |
| reward-burst | 0.00% PASS | 0.00% PASS |
| reward-arcade | 0.00% PASS | 0.00% PASS |
| reward-quiet | 0.00% PASS | 0.00% PASS |
| reward-moment-f | 0.00% PASS | 0.00% PASS |
| reward-finale-f | 0.00% PASS | 0.00% PASS |
| reward-foil-f | 0.00% PASS | 1.17% PASS |
| reward-confetti-f | 0.00% PASS | 0.00% PASS |
| reward-rain-f | 0.00% PASS | 0.00% PASS |
| reward-fireworks-f | 0.00% PASS | 0.00% PASS |
| reward-sparkle-f | 0.00% PASS | 0.00% PASS |
| reward-burst-f | 0.00% PASS | 0.00% PASS |
| reward-arcade-f | 0.00% PASS | 0.00% PASS |
| reward-quiet-f | 0.00% PASS | 0.00% PASS |
| reward-moment-end | 0.00% PASS | 0.00% PASS |
| reward-finale-end | 0.00% PASS | 0.00% PASS |
| reward-foil-end | 0.00% PASS | 1.19% PASS |
| reward-confetti-end | 0.00% PASS | 0.00% PASS |
| reward-rain-end | 0.00% PASS | 0.00% PASS |
| reward-swipe | 0.00% PASS | 0.00% PASS |
| reward-fireworks-end | 0.00% PASS | 0.00% PASS |
| reward-sparkle-end | 0.00% PASS | 0.00% PASS |
| reward-burst-end | 0.00% PASS | 0.00% PASS |
| reward-arcade-end | 0.00% PASS | 0.00% PASS |
| reward-quiet-end | 0.00% PASS | 0.00% PASS |
| reward-confirming | 0.25% PASS | 0.30% PASS |
| reward-redeemed | 0.24% PASS | 0.98% PASS |
| reward-redeemed-foil | 0.24% PASS | 0.29% PASS |
| reward-effects | 0.10% PASS | 0.18% PASS |
| reward-effects-more | 0.06% PASS | 0.12% PASS |

`reward-redeemed` at 390 now reads 0.98 % (0.30 % before): the focus ring on the "Redeemed" heading after the keyboard
redeem draws in our ring colour. It reads the same with the previous `fit.css`, so it is not from this change. The join
surfaces were not re-run (unchanged code).

## Fields the prototype has that our API lacks

The phone shows the prototype's default for these (never as something the shop chose); none is on the Wallet pass.

| Kind | Prototype has | Ours |
|---|---|---|
| Points | minimum eligible spend; points per €1 1–1000; points per visit 1–1000 | no minimum; per €1 1–20; per visit 5–50 |
| Prepaid | minimum top-up, bonus cap per top-up, practice purchase amount; 4 preset top-ups; bonus 0–100 % | none of the three; 3 presets; bonus 0–30 % |
| Membership | unused-visit rollover | none |
| Visit pack | eligible service | none (pack name stands in) |
| Coupon | structured percent / fixed offer, minimum order | one line of offer text (the phone reads "20%" / "€5" out of it) |
| Spin | empty tagline allowed (then the prize names show) | a line is required (the demo line repeats the prize names) |
| Levels | 3 fixed tiers | 2–5 levels |
| Art | per-kind art (each kind keeps its own colours) | one design per shop |

## Not done (step 5)

- The prototype onboarding has no kind step, so `src/web/app/Wizard.tsx` is unchanged (old `KindPicker`), awaiting
  Ram's decision.
- The Spin prize-wheel stage (the setup's "What can they win?" step swaps the phone for a weighted wheel) is not ported;
  the phone stays on that step.

---

# Card port, steps 3–4: kind picker + other kinds, join page — REVIEW

Branch `wip/reward-port` (dataanalystram/huhperks). Gate: `scripts/card-parity.mjs` (prototype `chatgpt/dist` served
locally vs our app on wrangler dev :8788, demo card Open Shelf Books, 7 stamps, "Free accessory", Original artwork).
Sheets are prototype | ours | diff, QR modules masked. Threshold 3 % differing pixels.

## What changed

1. **Kind picker coverflow ported** (not redrawn) from `chatgpt/dist/card-kind.js`:
   - `src/web/app/desk/protoKinds.ts` — `studioKindTypes`, `studioKindSample` (the prototype's demo values for the eight
     other kinds), `studioKindArt` (per-kind faces: stamps band with the navy wavy Original artwork, challenge "Day 12 / 30"
     weeks grid via the ported `challengeProgress`, spin 3/8 slot grid, points 240, levels Regular, prepaid €20.00,
     membership 4, visit pack 5/10 grid, coupon "Ready" with gift), `kindPosition` (nearest way round the ring).
     `data-kind-type` keeps the prototype ids (`wheel`, `pack`) because desk.css keys colours and the slot grid on them.
   - `src/web/app/desk/KindChooser.tsx` — React host of `studioKindChooser` + `studioKindPaint` + the prototype's click,
     keyboard (← → Home End), pointer swipe (≥45 px, horizontal), horizontal trackpad wheel (passive:false) handlers.
     Chip reads "Your card now" on the shop's current kind, "Design preview" elsewhere; button "Keep this card" /
     "Use this card". Intro line: "Explore nine card types. Browsing won’t change your active card."
   - `src/web/app/pages/Card.tsx` — `/app/card/design/kind` now renders inside the designer's own structure
     (`#desk-card-form[data-studio-view=kind]`, `fieldset[data-studio-panel=kind]`, legend "Which card fits your shop?"),
     so the prototype CSS (already in `desk/proto.css`) hides the phone and lays out the showcase. Using a kind keeps our
     flow (Stamps stays in the designer, other kinds open the setup stepper).
   - Coverflow geometry, reflections, motion and reduced motion are the prototype's CSS (`.studio-kind-pass[data-position]`).
2. **Known issue fixed — centre card cut off at 1440×900**: with the ported showcase the centre card is drawn whole
   (code under the QR, "HP-DEMO · NOT SCANNABLE" visible); gated by `kinds` / `kinds-gallery` at 1440×900.
3. `src/web/app/fit.css` — the narrow-screen `max-width:100%` guard skips `.studio-kind-pass *` (it squeezed the stamp
   band, which bleeds past the face padding in the prototype; 390×844 went 5.4 % → 1.3 %).
4. `src/web/app/desk/studio.css` — the focused legend draws no ring (prototype legend draws none).
5. Effect picker (step 3 of the brief): it was already ported; it is now gated (`reward-effects`, `reward-effects-more`)
   at both sizes, 390×844 included.
6. Gate additions (`scripts/card-parity.mjs`): `kinds-<kind>` for each of the eight other faces (a dot brings it to the
   centre), `kinds-gallery` (whole showcase: neighbours, reflections, chip, title, arrows, dots), `snap: 'translate'`
   (sub-pixel snap through the CSS `translate` property so the absolutely placed coverflow card keeps its left/top),
   `reward-effects*`. For `kinds-gallery` both sides hide the document scrollbar first: the prototype document shows a
   classic 15 px scrollbar where our app shell shows none, which otherwise makes the showcase 15 px narrower.
7. `docs/PROGRESS.md` — the personal member id replaced with `mbr_EXAMPLE`.

## Parity (71 surfaces × 2 sizes; 140 counted, 140/140 ≤ 3 %, worst 2.83 % join-link at 390; join-customer is an info sheet)

390×844: reward-burst/arcade/quiet-end, reward-effects(-more), kinds, kinds-gallery and the eight kinds-<kind> faces,
and all 19 join-* surfaces were re-run in this pass (batches of about four); the other 390 rows are the earlier re-run
on this branch. 1440×900 rows are the run at 3c51be2. join-editor, join-preview, join-preview-in and join-customer-hero
were re-run again at 390 after the welcome-stamp UI change (unchanged).

Every sheet was also opened and looked at; the kind faces, the gallery and the effect picker look the same (differences
are anti-aliasing on glyph edges).

| Surface | 1440×900 | 390×844 |
|---|---|---|
| hub | 1.30% PASS | 0.80% PASS |
| designer-google | 1.79% PASS | 1.01% PASS |
| designer-apple | 2.31% PASS | 0.81% PASS |
| reward-card | 0.37% PASS | 0.45% PASS |
| reward-google | 0.41% PASS | 0.45% PASS |
| reward-apple | 0.37% PASS | 0.45% PASS |
| reward-moment | 0.00% PASS | 0.00% PASS |
| reward-finale | 0.00% PASS | 0.00% PASS |
| reward-foil | 0.00% PASS | 0.00% PASS |
| reward-confetti | 0.00% PASS | 0.00% PASS |
| reward-rain | 0.00% PASS | 0.00% PASS |
| reward-fireworks | 0.00% PASS | 0.00% PASS |
| reward-sparkle | 0.00% PASS | 0.00% PASS |
| reward-burst | 0.00% PASS | 0.00% PASS |
| reward-arcade | 0.00% PASS | 0.00% PASS |
| reward-quiet | 0.00% PASS | 0.00% PASS |
| reward-moment-f | 0.00% PASS | 0.00% PASS |
| reward-finale-f | 0.00% PASS | 0.00% PASS |
| reward-foil-f | 0.00% PASS | 1.17% PASS |
| reward-confetti-f | 0.00% PASS | 0.00% PASS |
| reward-rain-f | 0.00% PASS | 0.00% PASS |
| reward-fireworks-f | 0.00% PASS | 0.00% PASS |
| reward-sparkle-f | 0.00% PASS | 0.00% PASS |
| reward-burst-f | 0.00% PASS | 0.00% PASS |
| reward-arcade-f | 0.00% PASS | 0.00% PASS |
| reward-quiet-f | 0.00% PASS | 0.00% PASS |
| reward-moment-end | 0.00% PASS | 0.00% PASS |
| reward-finale-end | 0.00% PASS | 0.00% PASS |
| reward-foil-end | 0.00% PASS | 1.19% PASS |
| reward-confetti-end | 0.00% PASS | 0.00% PASS |
| reward-rain-end | 0.00% PASS | 0.00% PASS |
| reward-fireworks-end | 0.00% PASS | 0.00% PASS |
| reward-sparkle-end | 0.00% PASS | 0.00% PASS |
| reward-burst-end | 0.00% PASS | 0.00% PASS |
| reward-arcade-end | 0.00% PASS | 0.00% PASS |
| reward-quiet-end | 0.00% PASS | 0.00% PASS |
| reward-swipe | 0.00% PASS | 0.00% PASS |
| reward-confirming | 0.25% PASS | 0.30% PASS |
| reward-redeemed | 0.24% PASS | 0.30% PASS |
| reward-redeemed-foil | 0.24% PASS | 0.31% PASS |
| reward-effects | 0.10% PASS | 0.18% PASS |
| reward-effects-more | 0.06% PASS | 0.12% PASS |
| kinds | 2.81% PASS | 1.30% PASS |
| kinds-challenge | 2.33% PASS | 0.87% PASS |
| kinds-spin | 2.67% PASS | 0.85% PASS |
| kinds-points | 1.94% PASS | 1.35% PASS |
| kinds-levels | 2.12% PASS | 1.31% PASS |
| kinds-prepaid | 1.88% PASS | 1.04% PASS |
| kinds-membership | 1.66% PASS | 0.81% PASS |
| kinds-visit_pack | 2.66% PASS | 0.86% PASS |
| kinds-coupon | 2.53% PASS | 1.00% PASS |
| kinds-gallery | 0.78% PASS | 0.81% PASS |

Sheets: `work/cards/compare/1440/*.png`, `work/cards/compare/390/*.png`, `work/cards/compare/report.json` (project workspace).

## Join page (step 4): /app/join-page editor and the customer /j/<code> screen

Ported from the prototype (`#dashboard/card/join`, desk.js hpCustomerJoinMarkup / hpJoinPageSettings) into
`src/web/app/desk/protoJoin.ts`, `src/web/app/pages/CardPages.tsx` (JoinPageSettings) and `src/web/pages/Customer.tsx`
(+ `proto-join.css`). Same demo settings typed into both sides (headline, welcome line, hours, Instagram, address,
welcome stamp + birthday on, email off).

| Surface | 1440×900 | 390×844 | What it covers |
|---|---|---|---|
| join-hero | 0.00% PASS | 0.00% PASS | page hero (back link, title, seal) |
| join-link | 1.79% PASS | 2.83% PASS | join link panel; the diff is the URL text (practice demo URL vs our real /j/<code>) and the helper line |
| join-widgets | 0.22% PASS | 0.48% PASS | website buttons panel, default style |
| join-widgets-button | 0.22% PASS | 0.48% PASS | button style |
| join-widgets-outline | 0.22% PASS | 0.48% PASS | outline style |
| join-widgets-banner | 0.22% PASS | 2.24% PASS | banner style; 390 diff is the URL-bearing sample text wrapping |
| join-widgets-corner | 0.22% PASS | 0.48% PASS | corner badge style |
| join-editor | 0.67% PASS | 1.25% PASS | settings form with the demo values typed in |
| join-preview | 0.07% PASS | 0.07% PASS | practice phone, form state |
| join-preview-plain | 0.07% PASS | 0.07% PASS | phone with welcome stamp, birthday, hours, Instagram, address off |
| join-preview-email | 0.13% PASS | 0.14% PASS | phone asking for email |
| join-preview-in | 0.00% PASS | 0.03% PASS | phone 'You're in', Apple card |
| join-preview-in-google | 0.00% PASS | 0.00% PASS | phone 'You're in', Google card |
| join-customer | 17.87% INFO | 21.54% INFO | whole customer screen (/j/<code>) — info only, not counted; see gaps |
| join-customer-hero | 0.00% PASS | 0.00% PASS | customer screen: mark, headline, welcome line, welcome-stamp chip |
| join-customer-name | 1.87% PASS | 2.29% PASS | customer screen: first-name field (ours is optional, label says so) |
| join-customer-birthday | 0.00% PASS | 0.00% PASS | customer screen: birthday pickers |
| join-customer-button | 0.00% PASS | 0.00% PASS | customer screen: primary button |
| join-customer-visit | 0.00% PASS | 0.00% PASS | customer screen: 'Visit us' (hours, address, Instagram) |

### Welcome stamp is now real (backend)

- `POST /api/public/join/<code>` (src/worker/routes/public.ts): on a NEW card, when the shop's `join_page.welcomeStamp`
  is on and the card kind is `stamps`, it calls `grantWelcomeStamp` (src/worker/services/auto-run.ts), which goes
  through the existing `grantBonus` ledger batch: one `ledger_events` row (kind `bonus`, `source_type 'welcome'`,
  meta reason `welcome`, ref `welcome:<member>` so UNIQUE(tenant_id, ref) makes it once per card), +1 on
  `members.stamps` (counts toward the reward) and a `wallet_sync` outbox job at the new version, then the usual
  `kickMember` Wallet sync. It is not a visit, so the counter cooldown (last recorded visit) is not started.
- Not a stamp card: the editor hides the Welcome stamp switch and the phone/customer screen never show the chip
  (and the practice 'You're in' adds no bonus), so nothing is promised that the API would not give.
- Test: `tests/integration/welcome-stamp.test.ts` (on: 1 stamp, source welcome, no visit row, outbox job at the new
  version, re-join and re-grant add nothing, first paid stamp right after joining is not blocked by a 4 h cooldown,
  welcome + 3 paid redeems a 4-stamp card; off: 0; points card with it on: 0).
- The integration fixtures that count paid stamps from 0 (`ownerWithShop`, the groomer and Google-mode shops) now
  save `welcomeStamp: false`; `ownerWithShop(name, { welcomeStamp: true })` keeps it on.
- Behaviour change to note: `welcomeStamp` defaults to **on** for every shop (it already did in settings), so new
  joins on existing stamp shops now get the stamp the page was already promising.

### Join page gaps (honest)

- ~~The welcome stamp is not applied by the backend.~~ Fixed in this commit (above). It was a promise only before.
- Opening hours are capped at 80 characters (`details.hours`, our API) vs the prototype's 160; the editor's maxLength
  follows ours (`JOIN_LIMITS.hours`).
- The 'You're in' screen only appears in the editor's practice phone. The real customer flow goes from the join form
  straight to the card page; there is no 'You're in' step on /j/<code>.
- The whole-customer-screen diff (join-customer, 17.87 % at 1440, 21.54 % at 390) comes from the real consent text
  (`shared/messaging-policy.ts` joinConsentText, three lines vs the prototype's one practice line) and the optional
  first-name label: everything below the consent sits lower. Each part of the screen is gated on its own and passes.

## Not done (honest)

- ~~Step 2 — hub card and designer phones for the other eight kinds: NOT ported.~~ Done in step 5 (top of this file).
- The onboarding wizard (`src/web/app/Wizard.tsx`) still uses the old `KindPicker`; only the designer's kind panel is ported.

- **Studio band vs the real Wallet hero.** Since 9614679 the hub, Today and both designer faces draw the prototype's
  stamp band (renderStampArt, 480x185). The Google pass still carries the card-scene hero (walletHero → hero-gen
  drawScene, 1032x812). They are different pictures until the Worker rasterises the band model; the old "preview =
  Wallet hero" claim in proto-card.ts / studio.tsx is corrected, and tests/unit/hero-parity.test.ts now asserts the split.
- **Pass message preview (closed 15 Dec 2026).** The prototype's reward phone has no message slot, so the /app/reward
  Google preview shows the typed reward-ready message the way the prototype shows Wallet messages on a pass
  (studioFrame `notices` -> `.hp-pass-updates`, a "SHOP UPDATE" article below the details), capped at the 79
  characters the pass takes. Google only (only Google passes get it). It sits below the fold of the phone's scrolling
  Wallet screen, so the reward-* parity captures are unchanged (all PASS, max 1.19 %).

## Checks

Gates on e6a057f + the gate fixes (15 Dec 2026):

- `npm run typecheck`: clean.
- `vitest --project unit`: 216/216 (hero-parity: the Card tab and designer faces assert the ported band, not the scene).
- `vitest --project integration`: 204/204.
- Playwright (workers=1): desktop 68 passed / 4 skipped (one run lost flow.spec to a local workerd crash; it passed on
  re-run); Pixel 7 65 passed / 7 skipped; iPhone 14 63 passed / 9 skipped. Spec updates: the welcome stamp (seeded shops
  turn it off, the wizard flow asserts it), the ported kind coverflow, band-based picture parity, select-controls on /j/,
  and the fit spec (card pages scroll; only no-sideways-overflow holds there; clipped coverflow cards are not overflow).
- Staging: scripts/staging-e2e-v3.mjs passes, now including the welcome stamp (1 on a new card, none on a retry).

Earlier (before the gates):

- `npm run typecheck`: clean.
- `vitest --project unit`: 215/216; the one failure is the known pre-existing `tests/unit/hero-parity.test.ts`
  ("Card tab (Apple face)"), failing identically on b8c6ecb before this work (still the only failure after the join work).
- `vitest --project integration`: 204/204 (adds welcome-stamp.test.ts).
- Playwright, deploy and merge: not run (as asked).
