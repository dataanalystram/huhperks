/**
 * The celebration animations in public/lottie/ (free LottieFiles files, Lottie Simple License: public/lottie/ATTRIBUTION.md)
 * and how each original colour maps to a HuhPerks theme token. The JSON keeps the creators' colours; the player wrapper
 * (lottie.ts) swaps every listed colour for the value of the token's CSS custom property on the element it plays in, so
 * the default look follows the theme (lime / deep green) and a shop's reward moment follows the shop's own colours.
 * No colour value lives here: only token names.
 */
export type LottieName = 'stamp-press' | 'gift-unlock' | 'check-success' | 'confetti-burst';
/** CSS custom properties read at play time: `--hp-lottie-<token>` (defaults in src/web/components/lottie.css). */
export type LottieToken = 'accent' | 'accent-soft' | 'deep' | 'ink' | 'paper' | 'pop' | 'shade';
export const LOTTIE_TOKENS: LottieToken[] = ['accent', 'accent-soft', 'deep', 'ink', 'paper', 'pop', 'shade'];

export interface LottieAsset {
  /** served from /lottie/<name>.json (Workers static assets; embedded in the sandbox deploy) */
  url: string;
  /** length of one play in ms (the file's frames / frame rate) */
  ms: number;
  /** original colour (#rrggbb, lower case, as scripts/lottie-prep.mjs prints it) -> theme token */
  colours: Record<string, LottieToken>;
}

export const LOTTIE: Record<LottieName, LottieAsset> = {
  'stamp-press': { url: '/lottie/stamp-press.json', ms: 2000, colours: { '#8e4bbe': 'deep', '#daa3ff': 'accent', '#4f168e': 'ink', '#d9d9d9': 'shade' } },
  'gift-unlock': {
    url: '/lottie/gift-unlock.json',
    ms: 2000,
    colours: { '#fc812f': 'accent', '#634cc8': 'deep', '#f5c529': 'accent-soft', '#ffe89f': 'paper', '#f6d670': 'accent-soft', '#ffca1d': 'accent-soft', '#ff5358': 'pop', '#73f763': 'accent', '#000000': 'ink' },
  },
  'check-success': { url: '/lottie/check-success.json', ms: 1600, colours: { '#2fbf71': 'deep', '#ffffff': 'accent' } },
  'confetti-burst': { url: '/lottie/confetti-burst.json', ms: 1183, colours: { '#598cff': 'accent', '#ff7d9d': 'pop', '#23f1cb': 'accent-soft', '#8344e9': 'deep', '#ffa500': 'accent' } },
};

/** The moments that can play an animation. */
export type LottieMomentKind = 'stamp' | 'ready' | 'redeemed';

/**
 * Which animations a moment plays, behind the shop's existing effect choice (the 9 effects on /app/reward). The canvas
 * particles of celebrate.tsx and the prototype CSS keep running as before; these only add a short hero animation on top.
 * "Quiet gold seal" means quiet: no animation at all.
 */
export function lottieFor(moment: LottieMomentKind, effect: string | null | undefined): LottieName[] {
  const e = effect ?? 'confetti';
  if (e === 'quiet') return [];
  if (moment === 'stamp') return ['stamp-press'];
  if (moment === 'redeemed') return ['check-success'];
  if (e === 'foil') return ['stamp-press'];
  if (e === 'finale') return ['gift-unlock', 'confetti-burst'];
  return ['gift-unlock'];
}
