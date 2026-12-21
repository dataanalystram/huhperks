/**
 * Reward Studio (16 Dec 2026): pure rules shared by the owner's studio, the customer card page and the tests.
 * Celebration effects come from Ram's own Celebration Studio library (src/web/premium/celebrations.mjs); this file
 * only names, groups and chooses them. Nothing here touches the network, the ledger or Wallet.
 */
import { celebrationColours, inkOn, mixHex } from './schemas/design';

// ------------------------------------------------------------------------------------------- effects
/** The 21 canvas effects of the celebrations library, same ids and order (EFFECTS in celebrations.mjs). */
export const STUDIO_EFFECTS = ['fireworks', 'confetti', 'gold-rain', 'streamers', 'magic-stars', 'balloons', 'petals', 'shooting-stars', 'hearts', 'bubbles', 'coins', 'butterflies', 'aurora', 'light-burst', 'snow', 'shamrocks', 'pumpkins', 'ghosts', 'ripple', 'stamp', 'grand'] as const;
export type StudioEffect = (typeof STUDIO_EFFECTS)[number];

export const EFFECT_LABELS: Record<StudioEffect, string> = {
  fireworks: 'Fireworks', confetti: 'Confetti', 'gold-rain': 'Gold rain', streamers: 'Streamers', 'magic-stars': 'Magic stars', balloons: 'Balloons',
  petals: 'Petals', 'shooting-stars': 'Shooting stars', hearts: 'Hearts', bubbles: 'Bubbles', coins: 'Coins', butterflies: 'Butterflies', aurora: 'Aurora',
  'light-burst': 'Light burst', snow: 'Snow', shamrocks: 'Shamrocks', pumpkins: 'Pumpkins', ghosts: 'Ghosts', ripple: 'Ripple', stamp: 'Stamp', grand: 'Grand finale',
};

export const EFFECT_GROUPS: { id: 'popular' | 'elegant' | 'party' | 'luxury' | 'seasonal' | 'minimal'; label: string; effects: StudioEffect[] }[] = [
  { id: 'popular', label: 'Popular', effects: ['confetti', 'fireworks', 'streamers', 'magic-stars'] },
  { id: 'elegant', label: 'Elegant', effects: ['petals', 'light-burst', 'aurora', 'butterflies', 'shooting-stars'] },
  { id: 'party', label: 'Party', effects: ['balloons', 'hearts', 'bubbles', 'grand'] },
  { id: 'luxury', label: 'Luxury', effects: ['gold-rain', 'coins'] },
  { id: 'seasonal', label: 'Seasonal', effects: ['snow', 'shamrocks', 'pumpkins', 'ghosts'] },
  { id: 'minimal', label: 'Minimal', effects: ['ripple', 'stamp'] },
];

/** Gentle effects that may follow a redemption (never big confetti after a reward is used). */
export const AFTER_REDEEM_EFFECTS: StudioEffect[] = ['ripple', 'light-burst', 'magic-stars'];

/** Effects whose look is a material (gold, coins, bubbles, fire cores): the palette never recolours their material. */
export const MATERIAL_EFFECTS: StudioEffect[] = ['gold-rain', 'coins', 'bubbles', 'fireworks', 'grand'];

// ------------------------------------------------------------------------------------------- legacy mapping
/** The nine effects a shop could save before the studio (programs.ts rewardMoment.effect). */
export const LEGACY_EFFECTS = ['confetti', 'stamp_rain', 'fireworks', 'sparkle', 'burst', 'finale', 'foil', 'arcade', 'quiet'] as const;
export type LegacyEffect = (typeof LEGACY_EFFECTS)[number];
/**
 * Explicit map from a saved legacy effect to its studio equivalent: what a card without a published studio plays
 * (effectiveStudio) and where the owner's editor starts. The saved `moment.effect` is never rewritten by reading it.
 */
export const LEGACY_TO_STUDIO: Record<LegacyEffect, { mode: 'pick' | 'none'; effect: StudioEffect }> = {
  confetti: { mode: 'pick', effect: 'confetti' },
  stamp_rain: { mode: 'pick', effect: 'stamp' },
  fireworks: { mode: 'pick', effect: 'fireworks' },
  sparkle: { mode: 'pick', effect: 'magic-stars' },
  burst: { mode: 'pick', effect: 'light-burst' },
  finale: { mode: 'pick', effect: 'grand' },
  foil: { mode: 'pick', effect: 'gold-rain' },
  arcade: { mode: 'pick', effect: 'streamers' },
  quiet: { mode: 'none', effect: 'ripple' },
};

// ------------------------------------------------------------------------------------------- finishes
export const FINISHES = ['champagne-gold', 'brushed-silver', 'black-titanium', 'rose-gold', 'holographic', 'brushed-copper', 'midnight-chrome', 'lavender-titanium'] as const;
export type Finish = (typeof FINISHES)[number];
export const FINISH_META: Record<Finish, { label: string; ink: '#FFFFFF' | '#1A1712'; roughness: number; note: string }> = {
  'champagne-gold': { label: 'Champagne Gold', ink: '#1A1712', roughness: 0.35, note: 'Warm brushed gold, soft satin highlight' },
  'brushed-silver': { label: 'Brushed Silver', ink: '#1A1712', roughness: 0.5, note: 'Fine horizontal grain, cool white light' },
  'black-titanium': { label: 'Black Titanium', ink: '#FFFFFF', roughness: 0.6, note: 'Deep matte metal, silver engraving' },
  'rose-gold': { label: 'Rose Gold', ink: '#1A1712', roughness: 0.4, note: 'Blush copper alloy, warm highlight' },
  holographic: { label: 'Iridescent Holographic', ink: '#1A1712', roughness: 0.2, note: 'Optical foil that shifts with the light' },
  'brushed-copper': { label: 'Brushed Copper', ink: '#FFFFFF', roughness: 0.45, note: 'Hand-finished copper, deep amber' },
  'midnight-chrome': { label: 'Midnight Chrome', ink: '#FFFFFF', roughness: 0.15, note: 'Polished blue-black mirror' },
  'lavender-titanium': { label: 'Lavender Titanium', ink: '#1A1712', roughness: 0.4, note: 'Anodised titanium in soft violet' },
};

// ------------------------------------------------------------------------------------------- presets
export const PRESET_IDS = ['signature', 'luxury', 'executive', 'boutique', 'modern', 'playful', 'minimal', 'grand'] as const;
export type PresetId = (typeof PRESET_IDS)[number];
export interface Preset { id: PresetId; label: string; line: string; effect: StudioEffect; finish: Finish; intensity: Intensity; palette: PaletteMode }
export const PRESETS: Preset[] = [
  { id: 'signature', label: 'Signature', line: 'Brand confetti, lavender titanium', effect: 'confetti', finish: 'lavender-titanium', intensity: 'medium', palette: 'brand' },
  { id: 'luxury', label: 'Luxury', line: 'Gold rain, champagne gold', effect: 'gold-rain', finish: 'champagne-gold', intensity: 'medium', palette: 'original' },
  { id: 'executive', label: 'Executive', line: 'Light burst, black titanium', effect: 'light-burst', finish: 'black-titanium', intensity: 'low', palette: 'original' },
  { id: 'boutique', label: 'Boutique', line: 'Petals, rose gold', effect: 'petals', finish: 'rose-gold', intensity: 'medium', palette: 'brand' },
  { id: 'modern', label: 'Modern', line: 'Magic stars, brushed silver', effect: 'magic-stars', finish: 'brushed-silver', intensity: 'medium', palette: 'brand' },
  { id: 'playful', label: 'Playful', line: 'Streamers, holographic', effect: 'streamers', finish: 'holographic', intensity: 'high', palette: 'brand' },
  { id: 'minimal', label: 'Minimal', line: 'Ripple, midnight chrome', effect: 'ripple', finish: 'midnight-chrome', intensity: 'low', palette: 'brand' },
  // "Gold" in the brief: the gold finish of the eight is Champagne Gold
  { id: 'grand', label: 'Grand', line: 'Fireworks and confetti, gold', effect: 'grand', finish: 'champagne-gold', intensity: 'high', palette: 'brand' },
];
export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;

// ------------------------------------------------------------------------------------------- config types
export type Intensity = 'low' | 'medium' | 'high';
export type CelebrationMode = 'auto' | 'pick' | 'surprise' | 'none' | 'seasonal';
export type PaletteMode = 'brand' | 'original' | 'custom';
export const EVENTS = ['first_stamp', 'halfway', 'one_left', 'unlocked', 'redeemed', 'birthday', 'level_up', 'anniversary', 'visit_milestone'] as const;
export type StudioEvent = (typeof EVENTS)[number];
/**
 * Which events the card page can already see from the existing backend (stamps, rewardsReady, the redeem response,
 * the VIP level and the visit count). The others are configurable but DORMANT until the backend tells the card
 * page about them (docs/REWARD-STUDIO.md).
 */
export const LIVE_EVENTS: StudioEvent[] = ['first_stamp', 'halfway', 'one_left', 'unlocked', 'redeemed', 'level_up', 'visit_milestone'];
export const DORMANT_EVENTS: StudioEvent[] = ['birthday', 'anniversary'];
export const EVENT_LABELS: Record<StudioEvent, string> = {
  first_stamp: 'First stamp', halfway: 'Halfway', one_left: 'One stamp left', unlocked: 'Reward unlocked', redeemed: 'Reward used',
  birthday: 'Birthday', level_up: 'Membership upgrade', anniversary: 'Card anniversary', visit_milestone: 'Visit milestones (10, 25, 50, 100)',
};
export const VISIT_MILESTONES = [10, 25, 50, 100] as const;

export type EventChoice = StudioEffect | 'auto' | 'none';
export interface StudioConfig {
  v: 1;
  preset: PresetId | 'custom';
  celebration: { mode: CelebrationMode; effect: StudioEffect; intensity: Intensity; duration: number; haptics: boolean; sound: boolean };
  palette: { mode: PaletteMode; custom: string[] };
  card: { finish: Finish; seal: boolean; pattern: boolean };
  events: { mode: 'simple' | 'advanced'; overrides: Partial<Record<StudioEvent, { effect: EventChoice; intensity: Intensity }>> };
}

export function fromPreset(id: PresetId, prev?: StudioConfig): StudioConfig {
  const p = presetById(id);
  return {
    v: 1,
    preset: p.id,
    celebration: { mode: 'pick', effect: p.effect, intensity: p.intensity, duration: prev?.celebration.duration ?? 4, haptics: prev?.celebration.haptics ?? true, sound: false },
    palette: { mode: p.palette, custom: prev?.palette.custom ?? [] },
    card: { finish: p.finish, seal: prev?.card.seal ?? true, pattern: prev?.card.pattern ?? false },
    events: prev?.events ?? { mode: 'simple', overrides: {} },
  };
}

/** The studio's starting point for a shop that never published one: its saved legacy effect, mapped explicitly. */
export function studioFromLegacy(effect: string | null | undefined, cardColor: string, stampColor: string): StudioConfig {
  const m = LEGACY_TO_STUDIO[(LEGACY_EFFECTS as readonly string[]).includes(effect ?? '') ? (effect as LegacyEffect) : 'confetti'];
  const base = fromPreset('signature');
  return { ...base, preset: 'custom', celebration: { ...base.celebration, mode: m.mode, effect: m.effect }, card: { ...base.card, finish: recommendFinish(cardColor, stampColor).finish } };
}

/**
 * The celebration a card actually plays (owner decision 2026-12-19: every stamp and spin card plays a Reward Studio
 * celebration; the classic moment is no longer offered). A published `moment.studio` wins; a moment without one (cards
 * made before the studio, and new shops) gets the studio equivalent of its saved classic effect. Read path only: the
 * stored moment is never rewritten, so no migration is needed.
 */
export function effectiveStudio(moment: { effect?: string | null; studio?: StudioConfig | null } | null | undefined, cardColor: string, stampColor: string): StudioConfig {
  return moment?.studio ?? studioFromLegacy(moment?.effect, cardColor, stampColor);
}
/**
 * The classic effect kept in `moment.effect` beside a studio choice, so older readers (the counter's own celebration,
 * the stamp Lottie) stay close to it: the exact reverse of LEGACY_TO_STUDIO, Quiet for "None", else the previous one.
 */
export function legacyFor(studio: StudioConfig, previous: LegacyEffect): LegacyEffect {
  if (studio.celebration.mode === 'none') return 'quiet';
  const hit = (Object.entries(LEGACY_TO_STUDIO) as [LegacyEffect, { mode: string; effect: StudioEffect }][]).find(([k, v]) => k !== 'quiet' && v.effect === studio.celebration.effect);
  return hit ? hit[0] : previous === 'quiet' ? 'confetti' : previous;
}
/** The owner-facing name of what a card plays when it fills ("Confetti", "Surprise me", "No celebration"). */
export function celebrationName(studio: StudioConfig): string {
  const m = studio.celebration.mode;
  if (m === 'none') return 'No celebration';
  if (m === 'surprise') return 'Surprise me';
  if (m === 'auto') return 'Auto';
  if (m === 'seasonal') return `Seasonal, else ${EFFECT_LABELS[studio.celebration.effect]}`;
  return EFFECT_LABELS[studio.celebration.effect];
}

// ------------------------------------------------------------------------------------------- colour maths
const rgbOf = (hex: string) => hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255) as [number, number, number];
export function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = rgbOf(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}
export function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/**
 * Deterministic finish recommendation from the card's own two colours (no randomness, no network).
 * Rules, first match wins: violet card -> Lavender Titanium; pink/blush -> Rose Gold; warm gold or yellow stamp ->
 * Champagne Gold; red/brown/orange -> Brushed Copper; very dark card with a vivid stamp -> Midnight Chrome; very dark
 * card -> Black Titanium; blue -> Midnight Chrome (dark) or Brushed Silver; bright multi-hue pair -> Holographic;
 * everything else (light neutrals, greens) -> Brushed Silver.
 */
export function recommendFinish(cardColor: string, stampColor: string): { finish: Finish; reason: string } {
  const c = hsl(cardColor), s = hsl(stampColor);
  const hueIn = (h: number, a: number, b: number) => (a <= b ? h >= a && h < b : h >= a || h < b);
  if (c.s > 0.18 && hueIn(c.h, 245, 300)) return { finish: 'lavender-titanium', reason: 'Your card is violet, so a soft lavender metal keeps it on brand.' };
  if (c.s > 0.25 && c.l > 0.55 && hueIn(c.h, 315, 20)) return { finish: 'rose-gold', reason: 'Your card is blush pink, which rose gold warms up.' };
  if (s.s > 0.45 && hueIn(s.h, 36, 56) && s.l > 0.35) return { finish: 'champagne-gold', reason: 'Your stamp colour is golden, so champagne gold matches it.' };
  if (c.s > 0.3 && c.l < 0.6 && hueIn(c.h, 0, 36)) return { finish: 'brushed-copper', reason: 'Your card is a warm red-brown, close to copper.' };
  if (c.l < 0.16 && s.s > 0.6 && s.l > 0.4) return { finish: 'midnight-chrome', reason: 'A dark card with a vivid stamp suits a polished dark chrome.' };
  if (c.l < 0.2) return { finish: 'black-titanium', reason: 'Your card is very dark, so black titanium feels like the same object.' };
  if (c.s > 0.2 && hueIn(c.h, 190, 250)) return c.l < 0.4 ? { finish: 'midnight-chrome', reason: 'Your card is a deep blue, close to midnight chrome.' } : { finish: 'brushed-silver', reason: 'Your card is a cool blue, which brushed silver keeps calm.' };
  if (c.s > 0.5 && s.s > 0.5 && Math.abs(c.h - s.h) > 90) return { finish: 'holographic', reason: 'Your colours are bright and varied, so an iridescent foil carries them.' };
  return { finish: 'brushed-silver', reason: 'A neutral card reads best on brushed silver.' };
}

/** Backgrounds the palette is checked on: the light and dark customer screens and a mid-tone photo. */
export const CHECK_BACKGROUNDS = { light: '#FFFFFF', dark: '#111111', photo: '#6B6B6B' } as const;
/** Particles must stand out at least this much from the screen behind them (non-text graphics, WCAG 1.4.11 asks 3:1 for UI; decorative particles here aim for 1.6:1 each and 3:1 for the strongest). */
export const PARTICLE_MIN_CONTRAST = 1.6;

/**
 * The colours a celebration uses. Brand: the card's own colours plus complementary neighbours (celebrationColours);
 * Original: the library's own palette (empty list); Custom: the owner's colours. Each colour that would vanish on the
 * screen behind it is nudged towards white or black until it stands out. Material effects keep their material (the
 * library draws gold, coins, bubbles and firework cores with fixed metal/optical tones on top of these colours).
 */
export function paletteFor(mode: PaletteMode, cardColor: string, stampColor: string, custom: string[] = [], background: string = CHECK_BACKGROUNDS.dark): string[] {
  const base = mode === 'original' ? [] : mode === 'custom' ? custom.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 4) : celebrationColours(cardColor, stampColor);
  return base.map((c) => readableOn(c.toUpperCase(), background));
}
export function readableOn(colour: string, background: string): string {
  if (contrast(colour, background) >= PARTICLE_MIN_CONTRAST) return colour;
  const toward = inkOn(background) === '#FFFFFF' ? '#FFFFFF' : '#111111';
  for (let t = 0.15; t <= 1; t += 0.15) {
    const c = mixHex(colour, toward, t);
    if (contrast(c, background) >= PARTICLE_MIN_CONTRAST) return c;
  }
  return toward;
}

// ------------------------------------------------------------------------------------------- choosing an effect
/**
 * Seasonal effect for a shop-local date (ISO YYYY-MM-DD), mirroring seasonalEffect() in the library: Christmas snow,
 * New Year fireworks, Valentine's hearts, St Patrick's shamrocks, Halloween pumpkins.
 */
export function seasonalFor(isoDate: string): StudioEffect | null {
  const [, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  if (m === 12 && d >= 24 && d <= 26) return 'snow';
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return 'fireworks';
  if (m === 2 && d === 14) return 'hearts';
  if (m === 3 && d === 17) return 'shamrocks';
  if (m === 10 && d === 31) return 'pumpkins';
  return null;
}
/** Auto: HuhPerks' ladder per event (small for progress, the big one for the unlock). */
export const AUTO_LADDER: Record<StudioEvent, { effect: StudioEffect | null; intensity: Intensity }> = {
  first_stamp: { effect: 'stamp', intensity: 'low' },
  halfway: { effect: 'magic-stars', intensity: 'low' },
  one_left: { effect: 'ripple', intensity: 'low' },
  unlocked: { effect: 'confetti', intensity: 'medium' },
  redeemed: { effect: null, intensity: 'low' },
  birthday: { effect: 'balloons', intensity: 'medium' },
  level_up: { effect: 'gold-rain', intensity: 'medium' },
  anniversary: { effect: 'light-burst', intensity: 'medium' },
  visit_milestone: { effect: 'magic-stars', intensity: 'medium' },
};
const SURPRISE_POOL: StudioEffect[] = ['confetti', 'streamers', 'magic-stars', 'petals', 'light-burst', 'balloons', 'gold-rain', 'butterflies', 'aurora'];

export interface Resolved { effect: StudioEffect | null; intensity: Intensity; duration: number; haptics: boolean }
/**
 * What plays for one event. `today` is the shop-local ISO date; `pick` picks from a list (Math.random by default,
 * injectable so tests are deterministic). Simple mode: the unlock plays the shop's celebration, progress events a
 * small version from the ladder, a redemption plays nothing big. Advanced: the owner's per-event choice wins.
 */
export function resolveCelebration(cfg: StudioConfig, event: StudioEvent, today: string, pick: <T>(xs: T[]) => T = (xs) => xs[Math.floor(Math.random() * xs.length)]!): Resolved { // nosemgrep: node_insecure_random_generator -- picks a decorative animation only
  const c = cfg.celebration;
  const out = (effect: StudioEffect | null, intensity: Intensity): Resolved => ({ effect, intensity: event === 'redeemed' ? 'low' : intensity, duration: event === 'unlocked' ? c.duration : Math.min(c.duration, 3), haptics: c.haptics });
  if (c.mode === 'none') return out(null, c.intensity);
  const o = cfg.events.mode === 'advanced' ? cfg.events.overrides[event] : undefined;
  if (o && o.effect !== 'auto') {
    if (o.effect === 'none') return out(null, o.intensity);
    if (event === 'redeemed' && !AFTER_REDEEM_EFFECTS.includes(o.effect)) return out('ripple', 'low');
    return out(o.effect, o.intensity);
  }
  if (event === 'redeemed') return out(null, 'low');
  const main = (): StudioEffect => {
    if (c.mode === 'surprise') return pick(SURPRISE_POOL);
    if (c.mode === 'seasonal') return seasonalFor(today) ?? c.effect;
    if (c.mode === 'auto') return seasonalFor(today) ?? AUTO_LADDER.unlocked.effect!;
    return c.effect;
  };
  if (event === 'unlocked') return out(main(), c.intensity);
  const step = AUTO_LADDER[event];
  return out(step.effect, step.intensity);
}

/** The progress event a stamp just reached (null when none), from the card's filled count before and after. */
export function stampEvent(before: number, after: number, required: number): StudioEvent | null {
  if (after <= before) return null;
  if (after >= required) return 'unlocked';
  if (after === required - 1) return 'one_left';
  const half = Math.ceil(required / 2);
  if (before < half && after >= half) return 'halfway';
  if (before === 0 && after >= 1) return 'first_stamp';
  return null;
}
export function visitMilestone(before: number, after: number): number | null {
  for (const m of VISIT_MILESTONES) if (before < m && after >= m) return m;
  return null;
}

// ------------------------------------------------------------------------------------------- seal + pattern
/** Initials for the merchant seal when the shop has no logo: first letters of the first two words (A-Z/0-9). */
export function initials(name: string): string {
  const words = name.normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter((w) => !/^(the|and|of|&)$/i.test(w));
  const s = (words.length >= 2 ? words[0]![0]! + words[1]![0]! : (words[0] ?? 'HP').slice(0, 2)).toUpperCase();
  return s || 'HP';
}
/** FNV-1a 32-bit: the same shop always gets the same engraved pattern. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export type PatternKind = 'chevron' | 'rings' | 'diagonal' | 'facets' | 'waves';
/**
 * The optional engraved signature pattern: deterministic per shop (seed), returned as SVG path data in a 100 x 64
 * box. Thin geometric lines only, no numbers or chip shapes, so the card never reads as a payment card.
 */
export function signaturePattern(seed: number): { kind: PatternKind; paths: string[] } {
  const kinds: PatternKind[] = ['chevron', 'rings', 'diagonal', 'facets', 'waves'];
  const kind = kinds[seed % kinds.length]!;
  const r = (n: number) => ((seed >>> (n % 24)) & 0xff) / 255;
  const gap = 4 + Math.round(r(3) * 4);
  const paths: string[] = [];
  if (kind === 'chevron') for (let y = -64; y < 128; y += gap) paths.push(`M0 ${y} L50 ${y + 18 + r(5) * 8} L100 ${y}`);
  else if (kind === 'rings') { const cx = 70 + r(2) * 25, cy = 10 + r(7) * 40; for (let k = 1; k < 18; k++) paths.push(`M${cx - k * gap} ${cy} a${k * gap} ${k * gap} 0 1 0 ${2 * k * gap} 0 a${k * gap} ${k * gap} 0 1 0 ${-2 * k * gap} 0`); }
  else if (kind === 'diagonal') for (let x = -64; x < 100; x += gap) paths.push(`M${x} 64 L${x + 64} 0`);
  else if (kind === 'facets') { const n = 5 + Math.round(r(9) * 3); for (let i = 0; i <= n; i++) { const x = (i / n) * 100; paths.push(`M${x} 0 L${100 - x} 64`); paths.push(`M0 ${(i / n) * 64} L100 ${64 - (i / n) * 64}`); } }
  else for (let y = 0; y < 72; y += gap) paths.push(`M0 ${y} C25 ${y - 6 - r(4) * 6} 75 ${y + 6 + r(6) * 6} 100 ${y}`);
  return { kind, paths };
}

// ------------------------------------------------------------------------------------------- ticket
/** The EXISTING live-ticket policy: a self-redeem ticket is valid for 15 minutes (server public.ts TICKET_MS uses this). */
export const TICKET_POLICY_MS = 15 * 60_000;
/** Remaining validity under the EXISTING ticket policy (server TICKET_MS, 15 minutes); ported from Ram's metallic.mjs ticketTiming. */
export function ticketTiming(redeemedAt: number, expiresAt: number, now = Date.now()) {
  if (![redeemedAt, expiresAt, now].every(Number.isFinite) || expiresAt <= redeemedAt) throw new TypeError('Invalid ticket timestamps');
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return { remaining, expired: now >= expiresAt, fraction: Math.max(0, Math.min(1, (expiresAt - now) / (expiresAt - redeemedAt))), label: `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` };
}
/**
 * The staff-checkable reference of a redemption: 8 Crockford base-32 characters (no I, L, O or U, so it reads aloud
 * cleanly) from the SHA-256 of the redemption id, shown as two groups of four ("7K3M Q9XD"). Derived, never stored, and
 * not guessable from the card. Staff check it with GET /api/t/:tid/redemptions/by-ref/:ref (same shop only).
 */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export async function redemptionReference(redemptionId: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(redemptionId)));
  let bits = 0, val = 0, out = '';
  for (let i = 0; i < 5; i++) { val = (val << 8) | d[i]!; bits += 8; while (bits >= 5) { bits -= 5; out += CROCKFORD[(val >>> bits) & 31]; } }
  return `${out.slice(0, 4)} ${out.slice(4, 8)}`;
}
/** What staff type, made canonical: upper case, spaces/dashes dropped, O->0 and I/L->1 as Crockford reads them. */
export function normaliseReference(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(s) ? `${s.slice(0, 4)} ${s.slice(4)}` : null;
}
/** Shop-local (Europe/Dublin by default) date + time for people; data keeps ISO. */
export function localStamp(ms: number, timeZone = 'Europe/Dublin') {
  const d = new Date(ms);
  return {
    iso: d.toISOString(),
    date: new Intl.DateTimeFormat('en-IE', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(d),
    time: new Intl.DateTimeFormat('en-IE', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d),
  };
}
