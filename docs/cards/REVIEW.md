# Card port, step 3: kind picker + other kinds — REVIEW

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

## Parity (all 52 surfaces × 2 sizes regenerated this run, 104/104 ≤ 3 %, worst 2.81 %)

Every sheet was also opened and looked at; the kind faces, the gallery and the effect picker look the same (differences
are anti-aliasing on glyph edges).

| Surface | 1440×900 | 390×844 |
|---|---|---|
| hub | 1.31% PASS | 0.81% PASS |
| designer-google | 1.81% PASS | 1.03% PASS |
| designer-apple | 2.31% PASS | 0.81% PASS |
| reward-card | 0.38% PASS | 0.46% PASS |
| reward-google | 0.42% PASS | 0.46% PASS |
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
| reward-fireworks-end | 0.00% PASS | 0.00% PASS |
| reward-sparkle-end | 0.00% PASS | 0.00% PASS |
| reward-burst-end | 0.00% PASS | 0.00% PASS |
| reward-arcade-end | 0.00% PASS | 0.00% PASS |
| reward-quiet-end | 0.00% PASS | 0.00% PASS |
| reward-swipe | 0.00% PASS | 0.00% PASS |
| reward-confirming | 0.25% PASS | 0.30% PASS |
| reward-redeemed | 0.24% PASS | 0.30% PASS |
| reward-redeemed-foil | 0.24% PASS | 0.29% PASS |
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

## Not done (honest)

- **Step 2 — hub card and designer phones (Google + Apple) for the other eight kinds: NOT ported.** The prototype draws
  those in `chatgpt/dist/program-studio.js` `programmeWallet(kind, art, view, config, run, editor)` with
  `programmeArt` (defaults: cafe mark, `#191918` rings / challenge `#192a42` plain / spin `#2d2040` + `#d47aff`),
  `setupSampleState` and `ProgramRules.view/defaults` (`program-rules.js`), inside `#dashboard/program/<kind>/setup`.
  The CSS is already in `desk/proto.css` (programme-* classes). Our hub and setup stepper still draw `<Pass scene>`.
  Plan: port `programmeWallet` + `ProgramRules.view/start/defaults` + `setupSampleState` to `src/web/app/desk/protoProgramme.ts`;
  map our saved `KindConfig` per kind onto the prototype config shape (points tiers, levels, prepaid bonus, membership
  period/visits, pack visits/days, coupon percent/fixed/days, challenge length/layout/closed, spin target/prizes);
  render it in `ProgramSetup.tsx`'s preview and the hub for non-stamp kinds; gate `program-<kind>-google|apple` against
  `#dashboard/program/<proto kind>/setup` crop `[data-setup-preview] .studio-phone`, seeding our side with the
  prototype's demo config through the setup draft.
- The onboarding wizard (`src/web/app/Wizard.tsx`) still uses the old `KindPicker`; only the designer's kind panel is ported.

## Checks

- `npm run typecheck`: clean.
- `vitest --project unit`: 215/216; the one failure is the known pre-existing `tests/unit/hero-parity.test.ts`
  ("Card tab (Apple face)"), failing identically on b8c6ecb before this work.
- `vitest --project integration`: 201/201.
- Playwright, deploy and merge: not run (as asked).
