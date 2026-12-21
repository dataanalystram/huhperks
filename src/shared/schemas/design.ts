/** Card look (program_revisions.design_json). Pattern line art ported from the prototype's card-design.js. */
import { z } from 'zod';
import { humanIssue } from './human-errors';
import backgroundTable from '../../themes/backgrounds.json' with { type: 'json' };

const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1B2A41')
  .transform((s) => s.toUpperCase());

// Designer backgrounds are data (src/themes/backgrounds.json): 6 line-art patterns + the HuhPerks photo pack.
export interface BackgroundTable {
  patterns: { id: string; label: string; generator: string; fixed?: { base: string; line: string } }[];
  watermark: { label: string; help: string };
  line: { matchLabel: string; colourLabel: string; intensityLabel: string; min: number; max: number; default: number };
  photo: { shadeLabel: string; shadeMin: number; shadeMax: number; shadeDefault: number; cropLabel: string; crops: [number, string][] };
  palettes: { id: string; label: string; card: string; line: string; stamp: string }[];
  photos: { id: string; label: string; tone: string; group: string }[];
  /** Prototype artwork styles (Arcade, Paper, After Hours, Titanium); stamp null keeps the shop's stamp colour. */
  looks: { id: string; label: string; card: string; stamp: string | null; background: 'pattern' | 'photo'; pattern?: string; photo?: string; lineOpacity: number }[];
}
export const BACKGROUNDS = backgroundTable as unknown as BackgroundTable;
export const patternById = (id: string) => BACKGROUNDS.patterns.find((p) => p.id === id) ?? BACKGROUNDS.patterns[0]!;
export const photoThumbUrl = (id: string) => `/brand/bg/thumb/${id}.webp`;
export const PATTERNS = BACKGROUNDS.patterns.map((p) => p.id) as [string, ...string[]];
export const PATTERN_LABELS: Record<string, string> = Object.fromEntries(BACKGROUNDS.patterns.map((p) => [p.id, p.label]));
export const PHOTOS = BACKGROUNDS.photos.map((p) => p.id) as [string, ...string[]];
export const PHOTO_LABELS: Record<string, string> = Object.fromEntries(BACKGROUNDS.photos.map((p) => [p.id, p.label]));
export const photoTone = (id: string): string | null => BACKGROUNDS.photos.find((p) => p.id === id)?.tone ?? null;
export const photoUrl = (id: string) => `/brand/bg/${id}.webp`;
export const photoHeroPath = (id: string) => `/brand/wallet/hero-${id}.jpg`;
export const STAMP_SYMBOLS = ['cup', 'scissors', 'paw', 'heart', 'star', 'leaf', 'sparkle', 'dumbbell', 'croissant', 'drop', 'flower', 'bolt', 'bag', 'gift', 'cloche', 'car', 'tea', 'pizza', 'icecream', 'book', 'camera', 'bike', 'music', 'massage'] as const;
export type StampSymbol = (typeof STAMP_SYMBOLS)[number];

export const PRESETS = [
  { id: 'black', label: 'Black', card: '#111111', stamp: '#B8F000' },
  { id: 'navy', label: 'Navy', card: '#1B2A41', stamp: '#E9B44C' },
  { id: 'plum', label: 'Plum', card: '#3B1F4A', stamp: '#D6336C' },
  { id: 'forest', label: 'Forest', card: '#0F3B2E', stamp: '#B8F000' },
  { id: 'brick', label: 'Brick', card: '#7A1F1F', stamp: '#E9B44C' },
  { id: 'sand', label: 'Sand', card: '#F3D9B1', stamp: '#C2410C' },
  { id: 'blush', label: 'Blush', card: '#FCE4EC', stamp: '#D6336C' },
  { id: 'sage', label: 'Sage', card: '#DDE5D5', stamp: '#3E8E5A' },
] as const;
export type PresetId = (typeof PRESETS)[number]['id'];
export const CARD_SWATCHES = ['#111111', '#1B2A41', '#3B1F4A', '#0F3B2E', '#7A1F1F', '#F6F4EE', '#F3D9B1', '#FCE4EC'] as const;
export const STAMP_SWATCHES = ['#B8F000', '#E9B44C', '#FF5A1F', '#D6336C', '#3E8E5A', '#2D6BFF', '#C2410C', '#FFFFFF'] as const;

export const CARD_NAME_MIN = 2;
export const CARD_NAME_MAX = 40;

export const STAMP_EDGES = ['round', 'scalloped', 'rosette'] as const;
export type StampEdge = (typeof STAMP_EDGES)[number];

export const cardDesign = z.object({
  cardColor: hex.default('#111111'),
  stampColor: hex.default('#B8F000'),
  background: z.enum(['pattern', 'photo']).default('pattern'),
  pattern: z.enum(PATTERNS).default('rings'),
  photo: z.enum(PHOTOS).default('topography'),
  watermark: z.boolean().default(false),
  // v3.2 (prototype designer options): line colour + intensity for patterns, tint + crop for photos
  lineSame: z.boolean().default(true),
  lineColor: hex.optional(),
  lineOpacity: z.number().int().min(BACKGROUNDS.line.min).max(BACKGROUNDS.line.max).default(BACKGROUNDS.line.default),
  photoShade: z.number().int().min(BACKGROUNDS.photo.shadeMin).max(BACKGROUNDS.photo.shadeMax).default(BACKGROUNDS.photo.shadeDefault),
  photoCrop: z.number().int().refine((n) => BACKGROUNDS.photo.crops.some(([v]) => v === n), 'Pick a crop').default(50),
  stampStyle: z.enum(['logo', 'seal', 'symbol']).default('symbol'),
  stampEdge: z.enum(STAMP_EDGES).optional(), // older revisions retain the round stamp
  symbol: z.enum(STAMP_SYMBOLS).default('cup'),
  /**
   * The card's own name (owner decision 19 Dec 2026), separate from the shop name. 2-40 characters; absent = the shop
   * name. Reading is lenient: a stored value shorter than 2 characters reads as absent, so an old revision never fails
   * to parse (the save path, merchant.ts parseV2, refuses 1 character with a message).
   */
  cardName: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().max(CARD_NAME_MAX, `Use ${CARD_NAME_MIN} to ${CARD_NAME_MAX} characters for the card name`).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed'))
    .transform((s) => (s.length >= CARD_NAME_MIN ? s : undefined))
    .optional(),
});

/** The name customers see on the card: the card's own name, else the shop name. */
export function cardNameOf(design: { cardName?: string | null } | null | undefined, shopName: string): string {
  const own = design?.cardName?.trim();
  return own && own.length >= CARD_NAME_MIN ? own : shopName;
}
export type CardDesign = z.infer<typeof cardDesign>;

export function parseDesign(raw: unknown) {
  const r = cardDesign.safeParse(raw ?? {});
  return r.success ? ({ ok: true, value: r.data } as const) : ({ ok: false, errors: r.error.issues.map((i) => ({ field: `design.${i.path.join('.')}`, message: humanIssue(i) })) } as const);
}

/** WCAG relative luminance pick of text colour on a card colour (same maths as v1 inkFor). */
export function inkOn(hexColour: string): '#111111' | '#FFFFFF' | '#000000' {
  const rgb = hexColour
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const l = rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
  if (1.05 / (l + 0.05) >= 4.5) return '#FFFFFF';
  // Near the crossover, near-black can be too light for normal text. Use true black there.
  const nearBlack = ((17 / 255 + 0.055) / 1.055) ** 2.4;
  return (l + 0.05) / (nearBlack + 0.05) >= 4.5 ? '#111111' : '#000000';
}

/** Mix two #RRGGBB colours (t = share of b). */
export function mixHex(a: string, b: string, t: number): string {
  const pa = a.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
  const pb = b.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Rotate the hue of a #RRGGBB colour by `deg` degrees, keeping saturation and lightness. */
export function rotateHue(hexColour: string, deg: number): string {
  const [r, g, b] = hexColour.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + deg + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [rr, gg, bb] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[rr, gg, bb].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * Celebration + live-ticket colours, all from the card's own two colours: the stamp colour, a light and a deep version
 * of it, two neighbours on the colour wheel, and the card colour lifted towards the stamp. No fixed palette.
 */
export function celebrationColours(cardColor: string, stampColor: string): string[] {
  const light = mixHex(stampColor, '#FFFFFF', 0.45);
  return [stampColor, light, mixHex(stampColor, cardColor, 0.35), rotateHue(light, 40), rotateHue(light, -40), mixHex(cardColor, stampColor, 0.5)];
}

/** The line art the generated Wallet hero layers under the stamps: same generator, colour and intensity as the card. */
export function heroPatternOf(d: CardDesign): { generator: string; line: string; opacity: number } {
  const pat = patternById(d.pattern);
  const line = pat.fixed?.line ?? (d.lineSame || !d.lineColor ? d.stampColor : d.lineColor);
  return { generator: pat.generator, line, opacity: d.lineOpacity };
}
/** The colour behind the generated hero: the photo's tone, the fixed pattern's own card colour, or the card colour. */
export function heroColorOf(d: CardDesign): string {
  return d.background === 'photo' ? photoTone(d.photo) ?? d.cardColor : patternById(d.pattern).fixed?.base ?? d.cardColor;
}
