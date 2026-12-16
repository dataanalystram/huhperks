# Reward Studio

The owner designs the moment a full card becomes a reward, for HuhPerks' own card page (`/card`). None of it runs
inside Google or Apple Wallet: a pass cannot animate (see `docs/GOOGLE-WALLET-SETUP.md` §9).

- Owner page: `/app/reward/studio` (route key `reward-studio`, own chunk), linked from **Reward moment** (`/app/reward`).
  The ported prototype on `/app/reward` is unchanged (card parity stays as it was).
- Code: `src/web/app/pages/RewardStudio.tsx` + `reward-studio.css`; customer and preview screens in `src/web/premium/`;
  pure rules in `src/shared/studio.ts`; zod schema in `src/shared/schemas/studio.ts`.
- Celebrations: Ram's own library `src/web/premium/celebrations.mjs` (21 canvas effects, no dependencies, no network),
  kept with his attribution. Marked "HP:" changes: fireworks spaced so bursts stay at least 0.4 s apart (under 3
  flashes per second at any length), the canvas stops while its host is off-screen, and low-end phones (≤ 4 cores or
  ≤ 2 GB) get a 180-particle budget instead of 350. DPR is capped at 2 by the library.
- Metal cards: the pack's `metallic.css`, extended with Brushed Copper, Midnight Chrome and Lavender Titanium and the
  `.hp-mc` card (brushed texture and roughness per material, edge bevel, embossed lettering, engraved per-shop pattern,
  embossed seal from the logo or initials). The light follows the pointer, a finger, or device tilt where the browser
  allows it without a permission prompt (Android); there is no repeating shine loop. No number and no chip.

## What the owner chooses

| Section | Choices |
|---|---|
| Presets (one click sets all) | Signature (confetti, Lavender Titanium), Luxury (gold rain, Champagne Gold), Executive (light burst, Black Titanium), Boutique (petals, Rose Gold), Modern (magic stars, Brushed Silver), Playful (streamers, Holographic), Minimal (ripple, Midnight Chrome), Grand (grand finale, Champagne Gold: the gold finish of the eight) |
| Celebration | mode (My pick, Auto, Surprise me, Seasonal, None), 21 effects in 6 groups, intensity, length 2–8 s, haptics (Android, never under reduced motion), sound (off by default; no audio ships) |
| Colours | Match my brand (card colours + neighbours), Original (each effect's own), Custom (≤ 4). Colours too close to a light, dark or photo screen are lifted automatically. Gold rain, coins, bubbles and firework cores keep their material. |
| Redemption | read-only summary of the swipe setting, headline and thank-you stamps (changed on Reward moment) |
| Metal card | 8 finishes with real previews, a deterministic recommendation from the card's colours, seal, engraved pattern |
| Advanced | Simple or per-event moments (below); "Go back to the classic moment" |

## Storage (no migration)

- **Draft**: tenant settings section `reward_studio` (`PUT /api/t/:tid/settings/reward_studio`, owner only). Customers
  never see it.
- **Published**: `config.moment.studio` in a new programme revision (`PUT /api/t/:tid/program`), zod-validated.
  The field is optional with no default: every card saved before keeps the legacy celebration (`RewardMoment` +
  `LiveTicket`) exactly as before. Legacy effects map explicitly when an owner first opens the studio
  (`LEGACY_TO_STUDIO`), and `moment.effect` is never rewritten.

## Customer flow (shops with a published studio)

1. The card page sees `rewardsReady > 0` from the server and opens the full-screen celebration once per reward cycle on
   this device (same `huhperks.moment.<code>.<cycle>` key as before).
2. The reward screen: the reward's metal card, **Swipe to use it** (or "show this at the counter" when the shop keeps
   swipe off), **Keep for later**.
3. The swipe calls the EXISTING `POST /api/public/card/redeem` with the existing per-card, per-cycle idempotency ref.
   **Processing** shows until the server answers. A failure says nothing was used and the same ref is retried.
4. The metal card appears only with the server's ticket: reward, first name (with consent), the server's redeemed time
   (ISO in the data, Europe/Dublin on screen), a live clock, remaining validity under the existing 15-minute policy,
   the reference, thank-you stamps and staff instructions. No big confetti after a redemption.

Layers, back to front: background, ambient, content, foreground particles (canvas, `pointer-events: none`), controls.
Canvases are destroyed on close, replay, style switch and route change.

## Staff check

The reference is 8 Crockford base-32 characters from the SHA-256 of the redemption id (`7K3M Q9XD`; no I, L, O or U).
Staff type it on **Stamp a card → Check a reward**: `GET /api/t/:tid/redemptions/by-ref/:ref` (owner or staff, this
shop only, read-only; another shop's reference is a 404). It answers the reward, when it was used, the card's last four
characters, and whether the ticket is still live, expired or reversed.

## Per-event moments: live and dormant

| Event | Status | How the card page knows |
|---|---|---|
| First stamp, halfway, one stamp left | **live** | stamps before/after between polls (`stampEvent`) |
| Reward unlocked | **live** | `rewardsReady > 0` (the main celebration) |
| Reward used | **live** | the redeem response (gentle effects only: ripple, light burst, magic stars, low) |
| Membership upgrade | **live** | the VIP level in the card response changes (shops with VIP levels on) |
| Visit milestones (10, 25, 50, 100) | **live** | the visit count in the card response crosses one |
| Birthday | dormant | the card page is not told about birthdays yet (the birthday automation runs server-side) |
| Card anniversary | dormant | no anniversary signal exists yet |

Dormant events can be configured in Advanced and are saved; they play once the card page receives the signal.
Simple mode (the default): small effects for progress (stamp, magic stars, ripple at low), the shop's celebration for
the unlock, nothing big after a redemption.

## Preview safety

The phone preview (`StudioPhone` → `RewardFlow`) is draw-only: a local sample ticket (`SMPL 0000`, marked Sample) and
no API client. `tests/unit/studio-preview-safety.test.ts` checks the preview code has no network access and the page
calls only its draft and publish; `e2e/reward-studio.spec.ts` records every request while swiping the preview through
all six states.

## Accessibility and performance

Reduced motion: no particles, no tilt, a fade instead of the reveal. Keyboard: the swipe knob is a button (Enter or
Space), arrow keys move it, and "Use without swiping" is a two-step button. Text colours are picked for contrast on
the shop's colour. Particles capped (350, or 180 on low-end phones), DPR ≤ 2, paused off-screen and in hidden tabs.
