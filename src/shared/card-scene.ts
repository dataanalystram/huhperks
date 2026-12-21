/**
 * One card picture for every screen (design pass 1, P2–P5).
 *
 * The Google Wallet hero (src/worker/wallet/hero-gen.ts, a raster drawn in the Worker) and every web preview
 * (src/web/components/CardScene.tsx: Today, the Card tab, both designer faces, the kind picker, the counter and the
 * wizard) draw the SAME scene object built here. Nothing else computes slot positions, sizes, colours, the line-pattern
 * tiling, the halo, the stamp faces or the watermark, so a preview cannot drift from the pass.
 *
 * The scene is design + balance only (never a member). A spec round-trips through the public hero file name
 * (/brand/wallet/gen/<v1|v2|v3>/<file>.png): v1 = no pattern (older passes, photo cards), v2 = + line pattern,
 * v3 = + stamp face (symbol / name initials / logo) and watermark. v1 and v2 files never change picture.
 */
import { BACKGROUNDS, PHOTOS, STAMP_SYMBOLS as SYMBOLS, type CardDesign, type StampEdge } from './schemas/design';
import { WEEKDAYS } from './challenge';
import { PATTERN_GENERATORS } from './patterns';
import { bandModel, cardTextInk, ORIGINAL_ART, previewStampGift, wavePoints, type BandSlot } from './proto-card';
import { normaliseStampEdge } from './stamp-edge';

export const GEN_W = 1032;
export const GEN_H = 812;
export const GEN_ROOT = '/brand/wallet/gen/v1/';
export const GEN_ROOT_V2 = '/brand/wallet/gen/v2/';
export const GEN_ROOT_V3 = '/brand/wallet/gen/v3/';
/** design-2 (P9): Challenge heroes (mode 'c': the day layout, length, days done, start weekday and closed weekdays). */
export const GEN_ROOT_V4 = '/brand/wallet/gen/v4/';
export const CHALLENGE_LAYOUTS = ['weeks', 'calendar', 'count', 'ring', 'stamps'] as const;
export type DayLayout = (typeof CHALLENGE_LAYOUTS)[number];
/** Line-art generators the hero can draw (src/shared/patterns.ts PATTERN_GENERATORS). */
export const HERO_PATTERNS = PATTERN_GENERATORS;
const OP_MIN = BACKGROUNDS.line.min, OP_MAX = BACKGROUNDS.line.max;
export const STAMP_LIKE = new Set(['stamps', 'spin']);

/** How a filled stamp is drawn: the shop's symbol, its name initials, or its uploaded logo. */
export type FaceStyle = 'symbol' | 'seal' | 'logo';

export interface GenSpec {
  /** s = stamp slots; b = one badge (non-stamp kinds); c = Challenge days (v4) */
  mode: 's' | 'b' | 'c';
  card: string; // 6 lower-case hex, no '#'
  stamp: string;
  symbol: string;
  total: number;
  filled: number;
  /** v2+: line pattern generator, line colour (6 hex) and intensity (BACKGROUNDS.line min..max). v3 without a pattern
   *  (photo cards) leaves these out and draws the v1 rings. */
  pattern?: string;
  line?: string;
  op?: number;
  /** v3: stamp face, its mark (initials A-Z/0-9, or the logo asset id) and the faint watermark behind the stamps. */
  face?: FaceStyle;
  mark?: string;
  wm?: boolean;
  /** v4 (Challenge): day layout, weekday of day 1 (Monday = 0) and the closed weekdays as a bit mask (bit 0 = Monday). */
  layout?: DayLayout;
  wd?: number;
  closed?: number;
  /** v5 (roadmap3): the hero IS the editor preview band (proto-card.ts bandModel) scaled into the hero. `art` is the
   *  backdrop ('o' = Original artwork waves, 'p' = the photo, else a line pattern generator), plus the stamp edge and the
   *  halfway gift stamp (0 = none). `wheel`: a Spin to win card, whose last stamp shows the prize wheel (the preview's
   *  endMark 'wheel') instead of the gift. Edge, gift and wheel are stamp-band only (mode 's'). */
  band?: { art: string; edge: StampEdge; gift: number; wheel?: boolean; photo?: { id: string; crop: number; shade: number } };
}

/** What the v5 hero needs from a design beyond colours and pattern (heroBandOf builds it from the saved design). */
export interface HeroBand {
  edge: StampEdge;
  /** The halfway gift as the editor previews it (previewStampGift): its stamp and text. */
  gift: { at: number; text: string } | null;
  /** "Original artwork": the prototype's navy card with waves in the stamp colour. */
  original: boolean;
  /** Photo backdrop: which photo, crop (0 / 50 / 100), tint strength and the tint (card) colour. */
  photo: { id: string; crop: number; shade: number; base: string } | null;
}

export interface HeroInput {
  kind?: string;
  cardColor: string;
  stampColor: string;
  symbol?: string;
  pattern?: string;
  lineColor?: string;
  lineOpacity?: number;
  /** design.stampStyle */
  stampStyle?: FaceStyle;
  /** The shop name (initials are taken from it) and the logo asset id (ast_…), when there is one. */
  shopName?: string;
  logoAsset?: string | null;
  watermark?: boolean;
  /** design-2: Challenge cards. Without it a Challenge card falls back to the one-badge hero. */
  challenge?: { layout: DayLayout; startWeekday: number; closedWeekdays: readonly number[] };
  /** roadmap3: with a band the spec is v5 (the preview band); without one, the older v1-v4 files (kept for old URLs). */
  band?: HeroBand;
}

/**
 * roadmap3 (21 Dec 2026): everything of a saved design the preview band draws that colours/pattern/face do not carry.
 * Used by the editor (pass.tsx heroRoute), the join page and the Worker (programs.ts walletDesignFields), so the three
 * always build the same hero. `gift` is the stamps config's halfway gift; `total` its card length.
 */
export function heroBandOf(d: Pick<CardDesign, 'background' | 'pattern' | 'photo' | 'photoCrop' | 'photoShade' | 'cardColor' | 'stampEdge'>, gift?: { on?: boolean; atStamp?: number | null; text?: string } | null, total?: number): HeroBand {
  const g = gift && total ? previewStampGift(gift, total) : undefined;
  const photo = d.background === 'photo' && (PHOTOS as readonly string[]).includes(d.photo);
  return {
    edge: normaliseStampEdge(d.stampEdge),
    gift: g ? { at: g.at, text: g.text } : null,
    original: !photo && d.pattern === 'legacy',
    photo: photo ? { id: d.photo, crop: d.photoCrop <= 33 ? 0 : d.photoCrop >= 67 ? 100 : 50, shade: Math.max(0, Math.min(BACKGROUNDS.photo.shadeMax, Math.round(d.photoShade ?? BACKGROUNDS.photo.shadeDefault))), base: d.cardColor } : null,
  };
}

// ------------------------------------------------------------------------------------------------ initials

/** Initials the hero can draw: first letters of the first two words, upper case, Latin letters and digits only. */
export function heroInitials(name: string | undefined): string {
  const words = String(name ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  return words.slice(0, 2).map((w) => w[0]).join('');
}
const LOGO_RE = /^ast_[A-Za-z0-9_-]{22}$/;
/** The asset id in a /media/<id> logo URL (null for anything else). */
export function logoAssetOf(url: string | null | undefined): string | null {
  const m = /\/media\/(ast_[A-Za-z0-9_-]{22})$/.exec(url ?? '');
  return m ? m[1]! : null;
}
/** The face the hero really draws: a logo without an uploaded asset, or initials that are not Latin, fall back. */
export function heroFace(style: FaceStyle | undefined, shopName: string | undefined, logoAsset: string | null | undefined): { face: FaceStyle; mark?: string } {
  if (style === 'logo' && logoAsset && LOGO_RE.test(logoAsset)) return { face: 'logo', mark: logoAsset };
  if (style === 'logo' || style === 'seal') {
    const ini = heroInitials(shopName);
    if (ini) return { face: 'seal', mark: ini };
  }
  return { face: 'symbol' };
}

/** roadmap3: true when the band adds nothing a pre-rendered theme lacks (round stamps, no gift, pattern backdrop). */
export const plainBand = (b: HeroBand | undefined) => !b || (b.edge === 'round' && !b.gift && !b.original && !b.photo);
/** True when the hero adds nothing to the plain symbol stamps (so a pre-rendered theme may stand in for it). */
export function plainHero(d: Pick<HeroInput, 'stampStyle' | 'shopName' | 'logoAsset' | 'watermark'>): boolean {
  return heroFace(d.stampStyle, d.shopName, d.logoAsset).face === 'symbol' && !d.watermark;
}

// ------------------------------------------------------------------------------------------------ spec + file names

const hex6 = (c: string | undefined) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c.slice(1).toLowerCase() : null);

export function genSpecFor(design: HeroInput, total: number, filled: number): GenSpec | null {
  const card = hex6(design.cardColor), stamp = hex6(design.stampColor);
  const symbol = design.symbol && (SYMBOLS as readonly string[]).includes(design.symbol) ? design.symbol : 'star';
  if (!card || !stamp) return null;
  const ch = design.kind === 'challenge' && design.challenge && (CHALLENGE_LAYOUTS as readonly string[]).includes(design.challenge.layout) ? design.challenge : null;
  const mode = ch ? 'c' : STAMP_LIKE.has(design.kind ?? 'stamps') ? 's' : 'b';
  const N = mode === 'c' ? Math.min(42, Math.max(7, Math.round(total))) : mode === 's' ? Math.min(12, Math.max(4, Math.round(total))) : 1;
  const n = mode === 'b' ? 0 : Math.min(N, Math.max(0, Math.round(filled)));
  let spec: GenSpec = { mode, card, stamp, symbol, total: N, filled: n };
  if (ch) {
    const mask = ch.closedWeekdays.reduce((m, d) => (d >= 0 && d <= 6 ? m | (1 << d) : m), 0) & 0x7f;
    spec = { ...spec, layout: ch.layout, wd: ((Math.round(ch.startWeekday) % 7) + 7) % 7, closed: mask === 0x7f ? 0 : mask };
  }
  if (design.pattern !== undefined && (HERO_PATTERNS as readonly string[]).includes(design.pattern)) {
    const line = hex6(design.lineColor ?? design.stampColor) ?? stamp;
    const op = Math.min(OP_MAX, Math.max(OP_MIN, Math.round(design.lineOpacity ?? BACKGROUNDS.line.default)));
    spec = { ...spec, pattern: design.pattern, line, op };
  }
  const f = heroFace(design.stampStyle, design.shopName, design.logoAsset);
  if (design.band) return bandSpec(spec, design, design.band, f);
  if (f.face !== 'symbol' || design.watermark) spec = { ...spec, face: f.face, ...(f.mark ? { mark: f.mark } : {}), wm: !!design.watermark };
  return spec;
}

/** v5: the preview band's backdrop, edge and gift on top of the common fields (colours, face, balance, days). */
function bandSpec(base: GenSpec, design: HeroInput, b: HeroBand, f: { face: FaceStyle; mark?: string }): GenSpec | null {
  const { pattern: _p, line: _l, op: _o, ...spec } = base;
  const photo = b.photo && (PHOTOS as readonly string[]).includes(b.photo.id) ? b.photo : null;
  const card = photo ? hex6(photo.base) : b.original ? ORIGINAL_ART.bg.slice(1) : spec.card;
  if (!card) return null;
  const gen = design.pattern !== undefined && (HERO_PATTERNS as readonly string[]).includes(design.pattern) ? design.pattern : 'none';
  const art = photo ? 'p' : b.original ? 'o' : gen;
  const lined = art !== 'p' && art !== 'o' && art !== 'none';
  const gift = spec.mode === 's' && b.gift ? Math.max(2, Math.min(spec.total - 1, Math.round(b.gift.at))) : 0;
  // roadmap3 gaps: a Spin card's last stamp is the wheel, as its preview and customer card draw it; the Challenge days
  // and the one-badge hero draw no stamp edge, so their file name never varies with it (round)
  const wheel = spec.mode === 's' && design.kind === 'spin';
  const edge: StampEdge = spec.mode === 's' ? b.edge : 'round';
  return {
    ...spec, card,
    ...(lined ? { pattern: art, line: hex6(design.lineColor ?? design.stampColor) ?? spec.stamp, op: Math.min(OP_MAX, Math.max(OP_MIN, Math.round(design.lineOpacity ?? BACKGROUNDS.line.default))) } : {}),
    face: f.face, ...(f.mark ? { mark: f.mark } : {}), wm: !!design.watermark && !photo,
    band: { art, edge, gift, ...(wheel ? { wheel } : {}), ...(photo ? { photo: { id: photo.id, crop: photo.crop, shade: photo.shade } } : {}) },
  };
}

export const GEN_ROOT_V5 = '/brand/wallet/gen/v5/';
const isV5 = (s: GenSpec) => s.band !== undefined;
const isV4 = (s: GenSpec) => !isV5(s) && s.mode === 'c';
const isV3 = (s: GenSpec) => !isV4(s) && s.face !== undefined;
const isV2 = (s: GenSpec) => !isV4(s) && !isV3(s) && s.pattern !== undefined;
export type GenVersion = 'v1' | 'v2' | 'v3' | 'v4' | 'v5';
export const genVersion = (s: GenSpec): GenVersion => (isV5(s) ? 'v5' : isV4(s) ? 'v4' : isV3(s) ? 'v3' : isV2(s) ? 'v2' : 'v1');
const EDGE_CODE: Record<StampEdge, string> = { round: 'r', scalloped: 's', rosette: 'o' };
const artCode = (b: NonNullable<GenSpec['band']>) => (b.art === 'p' && b.photo ? `p.${b.photo.id}.${b.photo.crop}.${b.photo.shade}` : b.art);
const faceCode = (s: GenSpec) => (s.face === 'seal' ? 'i' : s.face === 'logo' ? 'l' : 's');
export function genFile(s: GenSpec): string {
  if (isV5(s)) {
    const b = s.band!;
    return `${s.mode}-${s.card}-${s.stamp}-${s.symbol}-${s.total}-${s.filled}-${artCode(b)}-${s.line ?? '000000'}-${s.op ?? 0}-${faceCode(s)}-${s.wm ? 1 : 0}-${EDGE_CODE[b.edge]}-${b.gift}-${s.layout ?? 'x'}-${s.wd ?? 0}-${s.closed ?? 0}-${s.mark ?? 'x'}${b.wheel ? '-w' : ''}.png`;
  }
  if (isV4(s)) return `c-${s.card}-${s.stamp}-${s.symbol}-${s.layout}-${s.total}-${s.filled}-${s.wd ?? 0}-${s.closed ?? 0}-${s.pattern ?? 'v1'}-${s.line ?? '000000'}-${s.op ?? 0}-${faceCode(s)}-${s.wm ? 1 : 0}-${s.mark ?? 'x'}.png`;
  const head = `${s.mode}-${s.card}-${s.stamp}-${s.symbol}-${s.total}-${s.filled}`;
  if (isV3(s)) return `${head}-${s.pattern ?? 'v1'}-${s.line ?? '000000'}-${s.op ?? 0}-${s.face === 'seal' ? 'i' : s.face === 'logo' ? 'l' : 's'}-${s.wm ? 1 : 0}-${s.mark ?? 'x'}.png`;
  return `${head}${isV2(s) ? `-${s.pattern}-${s.line}-${s.op}` : ''}.png`;
}
const ROOTS = { v1: GEN_ROOT, v2: GEN_ROOT_V2, v3: GEN_ROOT_V3, v4: GEN_ROOT_V4, v5: GEN_ROOT_V5 };
export const genUrl = (origin: string, s: GenSpec) => `${origin}${ROOTS[genVersion(s)]}${genFile(s)}`;

const SPEC_RE = /^([sb])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})\.png$/;
const SPEC_V2_RE = /^([sb])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})-([a-z]+)-([0-9a-f]{6})-(\d{1,2})\.png$/;
const SPEC_V3_RE = /^([sb])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})-([a-z0-9]+)-([0-9a-f]{6})-(\d{1,2})-([sil])-([01])-(x|[A-Z0-9]{1,2}|ast_[A-Za-z0-9_-]{22})\.png$/;

const SPEC_V4_RE = /^c-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-([a-z]+)-(\d{1,2})-(\d{1,2})-([0-6])-(\d{1,3})-([a-z0-9]+)-([0-9a-f]{6})-(\d{1,2})-([sil])-([01])-(x|[A-Z0-9]{1,2}|ast_[A-Za-z0-9_-]{22})\.png$/;
function parseV4(file: string): GenSpec | null {
  const m = SPEC_V4_RE.exec(file);
  if (!m) return null;
  const [, card, stamp, symbol, layout, t, f, wd, closed, pattern, line, opS, faceC, wmS, mark] = m;
  const total = Number(t), filled = Number(f), mask = Number(closed);
  if (!(SYMBOLS as readonly string[]).includes(symbol!) || !(CHALLENGE_LAYOUTS as readonly string[]).includes(layout!)) return null;
  if (total < 7 || total > 42 || filled > total || mask >= 0x7f) return null;
  let spec: GenSpec = { mode: 'c', card: card!, stamp: stamp!, symbol: symbol!, total, filled, layout: layout as DayLayout, wd: Number(wd), closed: mask };
  if (pattern !== 'v1') {
    if (!(HERO_PATTERNS as readonly string[]).includes(pattern!) || Number(opS) < OP_MIN || Number(opS) > OP_MAX) return null;
    spec = { ...spec, pattern: pattern!, line: line!, op: Number(opS) };
  }
  const face: FaceStyle = faceC === 'i' ? 'seal' : faceC === 'l' ? 'logo' : 'symbol';
  if ((face === 'symbol') !== (mark === 'x')) return null;
  if (face === 'seal' && !/^[A-Z0-9]{1,2}$/.test(mark!)) return null;
  if (face === 'logo' && !LOGO_RE.test(mark!)) return null;
  if (face !== 'symbol' || wmS === '1') spec = { ...spec, face, ...(mark !== 'x' ? { mark } : {}), wm: wmS === '1' };
  return genFile(spec) === file ? spec : null;
}

const SPEC_V5_RE = /^([sbc])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})-(o|[a-z]+|p\.[a-z0-9-]+\.(?:0|50|100)\.\d{1,2})-([0-9a-f]{6})-(\d{1,2})-([sil])-([01])-([rso])-(\d{1,2})-(x|[a-z]+)-([0-6])-(\d{1,3})-(x|[A-Z0-9]{1,2}|ast_[A-Za-z0-9_-]{22})(-w)?\.png$/;
function parseV5(file: string): GenSpec | null {
  const m = SPEC_V5_RE.exec(file);
  if (!m) return null;
  const [, mode, card, stamp, symbol, t, f, art, line, opS, faceC, wmS, edgeC, giftS, layout, wd, closed, mark, wheelS] = m;
  const total = Number(t), filled = Number(f), gift = Number(giftS), mask = Number(closed), op = Number(opS);
  if (!(SYMBOLS as readonly string[]).includes(symbol!)) return null;
  if (mode === 's' && (total < 4 || total > 12 || filled > total || (gift !== 0 && (gift < 2 || gift > total - 1)))) return null;
  if (mode === 'b' && (total !== 1 || filled !== 0)) return null;
  if (mode === 'c' && (total < 7 || total > 42 || filled > total || mask >= 0x7f || !(CHALLENGE_LAYOUTS as readonly string[]).includes(layout!))) return null;
  if (mode !== 'c' && (layout !== 'x' || wd !== '0' || mask !== 0)) return null;
  if (mode !== 's' && (gift !== 0 || edgeC !== 'r' || wheelS)) return null; // edge, gift and wheel are stamp-band only
  let spec: GenSpec = { mode: mode as GenSpec['mode'], card: card!, stamp: stamp!, symbol: symbol!, total, filled };
  if (mode === 'c') spec = { ...spec, layout: layout as DayLayout, wd: Number(wd), closed: mask };
  let photo: { id: string; crop: number; shade: number } | undefined;
  let code = art!;
  if (code.startsWith('p.')) {
    const pm = /^p\.([a-z0-9-]+)\.(0|50|100)\.(\d{1,2})$/.exec(code)!;
    if (!(PHOTOS as readonly string[]).includes(pm[1]!) || Number(pm[3]) > BACKGROUNDS.photo.shadeMax) return null;
    photo = { id: pm[1]!, crop: Number(pm[2]), shade: Number(pm[3]) };
    code = 'p';
  } else if (code !== 'o' && !(HERO_PATTERNS as readonly string[]).includes(code)) return null;
  const lined = code !== 'p' && code !== 'o' && code !== 'none';
  if (lined) {
    if (op < OP_MIN || op > OP_MAX) return null;
    spec = { ...spec, pattern: code, line: line!, op };
  }
  const face: FaceStyle = faceC === 'i' ? 'seal' : faceC === 'l' ? 'logo' : 'symbol';
  if ((face === 'symbol') !== (mark === 'x')) return null;
  if (face === 'seal' && !/^[A-Z0-9]{1,2}$/.test(mark!)) return null;
  if (face === 'logo' && !LOGO_RE.test(mark!)) return null;
  if (code === 'p' && wmS === '1') return null; // the preview draws no watermark over a photo
  const edge: StampEdge = edgeC === 's' ? 'scalloped' : edgeC === 'o' ? 'rosette' : 'round';
  spec = { ...spec, face, ...(mark !== 'x' ? { mark } : {}), wm: wmS === '1', band: { art: code, edge, gift, ...(wheelS ? { wheel: true } : {}), ...(photo ? { photo } : {}) } };
  return genFile(spec) === file ? spec : null;
}

/** Parse a generated-hero file name; null for anything that is not exactly a valid canonical spec (404). */
export function parseGenFile(file: string, version: GenVersion = 'v1'): GenSpec | null {
  if (version === 'v5') return parseV5(file);
  if (version === 'v4') return parseV4(file);
  const m = (version === 'v3' ? SPEC_V3_RE : version === 'v2' ? SPEC_V2_RE : SPEC_RE).exec(file);
  if (!m) return null;
  const [, mode, card, stamp, symbol, t, f, pattern, line, opS, faceC, wmS, mark] = m;
  const total = Number(t), filled = Number(f);
  if (!(SYMBOLS as readonly string[]).includes(symbol!)) return null;
  if (mode === 's' && (total < 4 || total > 12 || filled > total)) return null;
  if (mode === 'b' && (total !== 1 || filled !== 0)) return null;
  let spec: GenSpec = { mode: mode as 's' | 'b', card: card!, stamp: stamp!, symbol: symbol!, total, filled };
  if (version !== 'v1') {
    const legacy = version === 'v3' && pattern === 'v1';
    if (!legacy) {
      if (!(HERO_PATTERNS as readonly string[]).includes(pattern!) || Number(opS) < OP_MIN || Number(opS) > OP_MAX) return null;
      spec = { ...spec, pattern: pattern!, line: line!, op: Number(opS) };
    }
  }
  if (version === 'v3') {
    const face: FaceStyle = faceC === 'i' ? 'seal' : faceC === 'l' ? 'logo' : 'symbol';
    if ((face === 'symbol') !== (mark === 'x')) return null;
    if (face === 'seal' && !/^[A-Z0-9]{1,2}$/.test(mark!)) return null;
    if (face === 'logo' && !LOGO_RE.test(mark!)) return null;
    if (face === 'symbol' && wmS === '0') return null; // nothing v3 adds: the v1/v2 file is the canonical one
    spec = { ...spec, face, ...(mark !== 'x' ? { mark } : {}), wm: wmS === '1' };
  }
  return genFile(spec) === file ? spec : null; // canonical form only (no leading zeros etc.)
}

// ------------------------------------------------------------------------------------------------ colour

export type RGB = [number, number, number];
export const rgb = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
function lum([r, g, b]: RGB) {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** Same rule as shared/schemas/design inkOn: white or near-black, whichever reads better. */
export const inkFor = (c: RGB): RGB => ((lum(c) + 0.05) / 0.05 > 1.05 / (lum(c) + 0.05) ? [17, 17, 17] : [255, 255, 255]);
export const hexOf = (c: RGB) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

// ------------------------------------------------------------------------------------------------ layout

/** Slot layout (same column rule as the staff mini-card): <=4 one row, <=8 four per row, else six per row. */
export function genLayout(total: number) {
  const cols = total <= 4 ? total : total <= 8 ? 4 : 6;
  const rows = Math.ceil(total / cols);
  const side = 96, minPad = 190;
  const pitch = Math.min((GEN_W - 2 * side) / cols, (GEN_H - 2 * minPad) / rows);
  const r = Math.min(64, pitch * 0.36);
  const gw = pitch * cols, gh = pitch * rows;
  const ox = (GEN_W - gw) / 2, oy = (GEN_H - gh) / 2;
  const slots = Array.from({ length: total }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? total - row * cols : cols;
    const rowOx = (GEN_W - pitch * inRow) / 2; // centre a short last row
    return { x: (row === rows - 1 ? rowOx : ox) + pitch * ((i % cols) + 0.5), y: oy + pitch * (row + 0.5) };
  });
  return { r, slots, cx: GEN_W / 2, cy: GEN_H / 2 };
}

/** The balance every sample preview shows (Today, Card tab, designer, picker, wizard, counter without a customer). */
export const sampleFilled = (total: number) => Math.max(0, Math.min(3, total - 1));

// ------------------------------------------------------------------------------------------------ line patterns

/** Pattern space is the 480x185 card strip, scaled to the hero width and repeated down the 812px height. */
export const PATTERN_SCALE = GEN_W / 480;
export const PATTERN_STROKE = 1.25; // pattern units, as the web card draws it
type Pt = [number, number];
function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}
/** Polylines (and dots) for one 480x185 tile, ported 1:1 from patternSvg. */
export function patternShapes(gen: string): { lines: Pt[][]; dots: [number, number, number][] } {
  const lines: Pt[][] = [], dots: [number, number, number][] = [];
  switch (gen) {
    case 'contour':
      for (let i = 0; i < 15; i++) {
        const y = 12 * i - 65; // M-16 y C70 y+70 128 y-28 239 y+35 S411 y+112 503 y+21 (S mirrors 128,y-28 about 239,y+35)
        lines.push([...cubic([-16, y], [70, y + 70], [128, y - 28], [239, y + 35]), ...cubic([239, y + 35], [350, y + 98], [411, y + 112], [503, y + 21]).slice(1)]);
      }
      break;
    case 'maze':
      for (let i = 0; i < 11; i++) {
        const y = i * 19 - 17, a = 49 + (i % 3) * 15, b = a + 32 + 67 + 17, c = b + 63 + (i % 4) * 19;
        lines.push([[-4, y], [a, y], [a + 32, y + 32], [a + 99, y + 32], [b, y + 15], [c, y + 15], [c + 32, y + 47], [508, y + 47]]);
      }
      break;
    case 'ribbon':
      for (let i = 0; i < 19; i++) { const y = 8 * i - 31; lines.push(cubic([-12, y + 94], [174, y + 125], [298, y - 75], [499, y + 10], 32)); }
      break;
    case 'pinstripe':
      for (let i = 0; i < 32; i++) {
        const x = i * 25 - 260;
        lines.push([[x, 188], [x + 215, -12]]);
        if (i % 4 === 0) lines.push([[x + 4, 188], [x + 219, -12]]);
      }
      break;
    case 'grid':
      for (let i = 0; i < 19; i++) lines.push([[i * 27, 0], [i * 27, 185]]);
      for (let i = 0; i < 9; i++) lines.push([[0, i * 24], [480, i * 24]]);
      break;
    case 'dots':
      for (let j = 0; j < 14; j++) for (let i = 0; i < 42; i++) dots.push([i * 12, j * 15, Math.round((0.5 + 3 * (i / 41) ** 1.7) * 10) / 10]);
      break;
  }
  return { lines, dots };
}
/** Vertical offsets (hero px) of the pattern tile repeats, centred on the hero. */
export function patternOffsets(): number[] {
  const tileH = 185 * PATTERN_SCALE;
  const reps = Math.ceil(GEN_H / tileH) + 2;
  const top = (GEN_H - tileH * Math.round(GEN_H / tileH)) / 2;
  const out: number[] = [];
  for (let k = -1; k < reps - 1; k++) {
    const oy = top + k * tileH;
    if (oy > GEN_H || oy + tileH * 1.4 < 0) continue;
    out.push(oy);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ stroke initials

/**
 * Single-stroke capitals and digits on a 10x14 grid for the "Name initials" stamp face. Google's hero rules allow no
 * text, so initials are drawn as a mark (like a monogram seal), with the same polylines on the web and in the Worker.
 */
const O: Pt[] = [[2, 0], [8, 0], [10, 2], [10, 12], [8, 14], [2, 14], [0, 12], [0, 2], [2, 0]];
const P: Pt[] = [[0, 14], [0, 0], [7, 0], [10, 2], [10, 5], [7, 7], [0, 7]];
export const STROKE_FONT: Record<string, Pt[][]> = {
  A: [[[0, 14], [5, 0], [10, 14]], [[2, 9], [8, 9]]],
  B: [[[0, 7], [7, 7], [10, 9], [10, 12], [8, 14], [0, 14], [0, 0], [7, 0], [9, 2], [9, 5], [7, 7]]],
  C: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 12], [2, 14], [8, 14], [10, 12]]],
  D: [[[0, 0], [0, 14], [6, 14], [10, 10], [10, 4], [6, 0], [0, 0]]],
  E: [[[10, 0], [0, 0], [0, 14], [10, 14]], [[0, 7], [7, 7]]],
  F: [[[10, 0], [0, 0], [0, 14]], [[0, 7], [7, 7]]],
  G: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 12], [2, 14], [8, 14], [10, 12], [10, 8], [6, 8]]],
  H: [[[0, 0], [0, 14]], [[10, 0], [10, 14]], [[0, 7], [10, 7]]],
  I: [[[5, 0], [5, 14]], [[2, 0], [8, 0]], [[2, 14], [8, 14]]],
  J: [[[10, 0], [10, 11], [7, 14], [3, 14], [0, 11]]],
  K: [[[0, 0], [0, 14]], [[10, 0], [0, 8]], [[3, 6], [10, 14]]],
  L: [[[0, 0], [0, 14], [10, 14]]],
  M: [[[0, 14], [0, 0], [5, 8], [10, 0], [10, 14]]],
  N: [[[0, 14], [0, 0], [10, 14], [10, 0]]],
  O: [O],
  P: [P],
  Q: [O, [[6, 10], [10, 14]]],
  R: [P, [[5, 7], [10, 14]]],
  S: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 5], [2, 7], [8, 7], [10, 9], [10, 12], [8, 14], [2, 14], [0, 12]]],
  T: [[[0, 0], [10, 0]], [[5, 0], [5, 14]]],
  U: [[[0, 0], [0, 12], [2, 14], [8, 14], [10, 12], [10, 0]]],
  V: [[[0, 0], [5, 14], [10, 0]]],
  W: [[[0, 0], [2, 14], [5, 6], [8, 14], [10, 0]]],
  X: [[[0, 0], [10, 14]], [[10, 0], [0, 14]]],
  Y: [[[0, 0], [5, 7], [10, 0]], [[5, 7], [5, 14]]],
  Z: [[[0, 0], [10, 0], [0, 14], [10, 14]]],
  0: [O, [[2, 12], [8, 2]]],
  1: [[[2, 3], [5, 0], [5, 14]], [[2, 14], [8, 14]]],
  2: [[[0, 2], [2, 0], [8, 0], [10, 2], [10, 5], [0, 14], [10, 14]]],
  3: [[[0, 2], [2, 0], [8, 0], [10, 2], [10, 5], [8, 7], [4, 7]], [[8, 7], [10, 9], [10, 12], [8, 14], [2, 14], [0, 12]]],
  4: [[[8, 14], [8, 0], [0, 10], [10, 10]]],
  5: [[[10, 0], [0, 0], [0, 6], [7, 6], [10, 8], [10, 12], [8, 14], [2, 14], [0, 12]]],
  6: [[[9, 1], [7, 0], [3, 0], [0, 3], [0, 12], [2, 14], [8, 14], [10, 12], [10, 9], [8, 7], [0, 7]]],
  7: [[[0, 0], [10, 0], [4, 14]]],
  8: [[[2, 7], [0, 5], [0, 2], [2, 0], [8, 0], [10, 2], [10, 5], [8, 7], [2, 7], [0, 9], [0, 12], [2, 14], [8, 14], [10, 12], [10, 9], [8, 7]]],
  9: [[[10, 7], [2, 7], [0, 5], [0, 2], [2, 0], [8, 0], [10, 2], [10, 11], [7, 14], [3, 14], [1, 13]]],
};
/** Initials laid out inside a square of side `size` centred on (cx, cy): polylines in hero px and the stroke width. */
export function initialsStrokes(text: string, cx: number, cy: number, size: number): { lines: Pt[][]; width: number } {
  const chars = [...text].filter((c) => STROKE_FONT[c]);
  const gap = 3, cw = 10, ch = 14;
  const tw = chars.length * cw + Math.max(0, chars.length - 1) * gap;
  const s = Math.min((size * 0.62) / ch, (size * 0.78) / Math.max(tw, 1));
  const x0 = cx - (tw * s) / 2, y0 = cy - (ch * s) / 2;
  const lines: Pt[][] = [];
  chars.forEach((c, i) => {
    for (const pl of STROKE_FONT[c]!) lines.push(pl.map(([x, y]) => [x0 + (i * (cw + gap) + x) * s, y0 + y * s] as Pt));
  });
  return { lines, width: Math.max(2, s * 1.9) };
}

// ------------------------------------------------------------------------------------------------ the scene

export type Face = { type: 'glyph'; name: string } | { type: 'initials'; text: string } | { type: 'logo'; asset: string; fallback: string };
export interface FaceDraw { face: Face; cx: number; cy: number; size: number; color: RGB; alpha: number }
export interface Disc { r0: number; r1: number; color: RGB; alpha: number; dash?: { n: number; on: number } }
/** v5: a filled stamp with a scalloped / rosette rim (stamp-edge.ts), drawn as a filled outline of radius r. */
export interface SlotEdge { kind: Exclude<StampEdge, 'round'>; fill: RGB; stroke: RGB; sw: number }
/** v5: the halfway-gift badge on its stamp (preview: a small brand disc ringed in the card colour with a gift icon). */
export interface SlotGift { x: number; y: number; r: number; fill: RGB; ring: RGB; rw: number; face: FaceDraw; at: number }
export interface SceneSlot { x: number; y: number; r: number; state: 'filled' | 'empty' | 'reward'; discs: Disc[]; face?: FaceDraw; edge?: SlotEdge; after?: Disc[]; gift?: SlotGift }
/** design-2: plain shapes for the Challenge day layouts (rounded boxes, strokes inside the box, and lines). */
export type Shape =
  | { t: 'box'; x: number; y: number; w: number; h: number; r: number; fill?: RGB; stroke?: RGB; sw?: number; alpha: number }
  | { t: 'line'; x0: number; y0: number; x1: number; y1: number; w: number; color: RGB; alpha: number };
export interface Scene {
  w: number;
  h: number;
  /** Challenge day layouts, drawn after the linework/watermark and before the slots. */
  shapes?: Shape[];
  bg: RGB;
  /** v1 look (and pattern 'rings'): 19 concentric ellipses centred on the hero. */
  rings?: { cx: number; cy: number; radii: [number, number][]; color: RGB };
  /** v2 line art: the 480x185 tile scaled by `scale`, repeated at each vertical offset, composited once at `alpha`.
   *  v5 clips each repeat to its own 185-unit band (`clip`) so the middle repeat is exactly the preview band; 'waves' is
   *  the Original artwork (proto-card wavePoints). */
  pattern?: { gen: string; line: RGB; alpha: number; scale: number; stroke: number; offsets: number[]; clip?: boolean };
  /** v5 photo backdrop: the photo placed in the band as the preview slices it (x, y, w, h in hero px), mirrored above
   *  and below the band [top, bottom], then tinted with `base` at `shade` (0..1). */
  photo?: { id: string; x: number; y: number; w: number; h: number; top: number; bottom: number; base: RGB; shade: number };
  watermark?: FaceDraw;
  weekHeader?: { day: string; x: number; y: number; size: number; ink: RGB }[];
  badge?: { cx: number; cy: number; discs: Disc[]; face: FaceDraw };
  halo?: { x: number; y: number; r: number; color: RGB; alpha: number };
  rays?: { x0: number; y0: number; x1: number; y1: number; w: number; color: RGB; alpha: number }[];
  slots: SceneSlot[];
  /** "3 of 6 stamps" for screen readers; '' for the badge. */
  alt: string;
}

function faceOf(s: GenSpec): Face {
  if (s.face === 'logo' && s.mark) return { type: 'logo', asset: s.mark, fallback: s.symbol };
  if (s.face === 'seal' && s.mark) return { type: 'initials', text: s.mark };
  return { type: 'glyph', name: s.symbol };
}

/** The whole hero as data. drawHero (Worker raster) and <CardScene> (web SVG) both draw exactly this. */
export function cardScene(s: GenSpec, webWeekHeader = false): Scene {
  if (s.band) return bandScene(s);
  const bg = rgb(s.card), stamp = rgb(s.stamp), ink = inkFor(bg), stampInk = inkFor(stamp);
  const L = genLayout(s.mode === 's' ? s.total : 4);
  const scene: Scene = { w: GEN_W, h: GEN_H, bg, slots: [], alt: s.mode === 's' ? `${s.filled} of ${s.total} stamps` : '' };
  if (s.pattern === undefined || s.pattern === 'rings') {
    const color = s.pattern === undefined ? mix(bg, ink, 0.16) : mix(bg, rgb(s.line!), s.op! / 100);
    scene.rings = { cx: L.cx, cy: L.cy, radii: Array.from({ length: 19 }, (_, i) => [(13 + i * 19) * 2.15, (11 + i * 16) * 2.15] as [number, number]), color };
  } else if (s.pattern !== 'none') {
    scene.pattern = { gen: s.pattern, line: rgb(s.line!), alpha: s.op! / 100, scale: PATTERN_SCALE, stroke: PATTERN_STROKE * PATTERN_SCALE, offsets: patternOffsets() };
  }
  const face = faceOf(s);
  if (s.wm) scene.watermark = { face, cx: GEN_W - 250, cy: GEN_H / 2, size: 420, color: ink, alpha: 0.07 };
  if (s.mode === 'c') {
    challengeScene(scene, s, { bg, stamp, ink, stampInk, face }, webWeekHeader);
    return scene;
  }
  if (s.mode === 'b') {
    scene.badge = { cx: L.cx, cy: L.cy, discs: [{ r0: 0, r1: 150, color: mix(bg, stamp, 0.22), alpha: 1 }, { r0: 0, r1: 118, color: stamp, alpha: 1 }], face: { face, cx: L.cx, cy: L.cy, size: 150, color: stampInk, alpha: 1 } };
    return scene;
  }
  const outline = mix(bg, ink, 0.45);
  const last = L.slots[s.total - 1]!;
  if (s.filled >= s.total) {
    scene.halo = { x: last.x, y: last.y, r: L.r * 2.25, color: stamp, alpha: 0.5 };
    scene.rays = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4 + Math.PI / 8, r0 = L.r * 1.5, r1 = L.r * 1.95;
      return { x0: last.x + Math.cos(a) * r0, y0: last.y + Math.sin(a) * r0, x1: last.x + Math.cos(a) * r1, y1: last.y + Math.sin(a) * r1, w: 6, color: stamp, alpha: 0.9 };
    });
  }
  const dash = { n: 18, on: 0.55 };
  scene.slots = L.slots.map((p, i) => {
    const isLast = i === s.total - 1;
    if (i < s.filled) {
      return { x: p.x, y: p.y, r: L.r, state: 'filled' as const, discs: [{ r0: 0, r1: L.r, color: stamp, alpha: 1 }], face: { face: isLast ? { type: 'glyph', name: 'gift' } : face, cx: p.x, cy: p.y, size: Math.round(L.r * 1.15), color: stampInk, alpha: 1 } };
    }
    if (isLast) {
      return { x: p.x, y: p.y, r: L.r, state: 'reward' as const, discs: [{ r0: L.r - 4, r1: L.r, color: stamp, alpha: 0.95, dash }], face: { face: { type: 'glyph', name: 'gift' }, cx: p.x, cy: p.y, size: Math.round(L.r * 1.05), color: stamp, alpha: 0.9 } };
    }
    return { x: p.x, y: p.y, r: L.r, state: 'empty' as const, discs: [{ r0: L.r - 3.5, r1: L.r, color: outline, alpha: 1, dash }] };
  });
  return scene;
}


// ------------------------------------------------------------------------------------------------ Challenge days (v4)

/** Content box of a Challenge hero: the same side and top/bottom clearance as the stamp heroes (Google's hero rules). */
const CH_BOX = { x: 96, y: 190, w: GEN_W - 192, h: GEN_H - 380 };
type DayState = 'done' | 'next' | 'todo' | 'closed';
/** State of day i (0-based) for `filled` days done; closed weekdays that are not done draw as closed. */
export function dayStates(s: Pick<GenSpec, 'total' | 'filled' | 'wd' | 'closed'>): DayState[] {
  return Array.from({ length: s.total }, (_, i) => {
    const wd = ((s.wd ?? 0) + i) % 7;
    const closed = ((s.closed ?? 0) >> wd) & 1;
    if (closed) return 'closed';
    if (i < s.filled) return 'done';
    return i === s.filled ? 'next' : 'todo';
  });
}

/** Five day layouts (Weeks, Calendar, Count, Ring, Stamps), text-free like every hero; day labels live in pass fields. */
function challengeScene(scene: Scene, s: GenSpec, c: { bg: RGB; stamp: RGB; ink: RGB; stampInk: RGB; face: Face }, webWeekHeader: boolean) {
  const st = dayStates(s);
  const outline = mix(c.bg, c.ink, 0.42), faint = mix(c.bg, c.ink, 0.22);
  const shapes: Shape[] = [];
  const slots: SceneSlot[] = [];
  const N = s.total, last = N - 1;
  const ready = s.filled >= N;
  const strike = (x: number, y: number, k: number) => shapes.push({ t: 'line', x0: x - k, y0: y + k, x1: x + k, y1: y - k, w: Math.max(3, k * 0.16), color: outline, alpha: 0.9 });
  const giftFace = (x: number, y: number, size: number, on: boolean): FaceDraw => ({ face: { type: 'glyph', name: 'gift' }, cx: x, cy: y, size: Math.round(size), color: on ? c.stampInk : c.stamp, alpha: on ? 1 : 0.95 });
  /** One box per day: done = filled, next = thick stamp-colour outline, closed = struck through. */
  const box = (i: number, x: number, y: number, w: number, h: number, r: number) => {
    const k = st[i]!;
    if (k === 'done') shapes.push({ t: 'box', x, y, w, h, r, fill: c.stamp, alpha: 1 });
    else if (k === 'next') shapes.push({ t: 'box', x, y, w, h, r, stroke: c.stamp, sw: Math.max(4, Math.min(w, h) * 0.09), alpha: 1 });
    else shapes.push({ t: 'box', x, y, w, h, r, stroke: k === 'closed' ? faint : outline, sw: Math.max(2.5, Math.min(w, h) * 0.045), alpha: 1 });
    if (k === 'closed') strike(x + w / 2, y + h / 2, Math.min(w, h) * 0.3);
    if (i === last) slots.push({ x: x + w / 2, y: y + h / 2, r: Math.min(w, h) / 2, state: k === 'done' ? 'filled' : 'reward', discs: [], face: giftFace(x + w / 2, y + h / 2, Math.min(w, h) * 0.62, k === 'done') });
  };
  const B = CH_BOX;
  switch (s.layout) {
    case 'weeks':
    case 'calendar': {
      const showWeekHeader = webWeekHeader && s.layout === 'weeks';
      const off = s.layout === 'calendar' || showWeekHeader ? (s.wd ?? 0) : 0;
      const rows = Math.ceil((N + off) / 7);
      const headerUnits = showWeekHeader ? 0.62 : 0;
      const pitch = Math.min(B.w / 7, B.h / (rows + headerUnits));
      const size = pitch * (s.layout === 'weeks' ? 0.74 : 0.84);
      const ox = (GEN_W - pitch * 7) / 2, oy = (GEN_H - pitch * (rows - headerUnits)) / 2;
      if (showWeekHeader) scene.weekHeader = WEEKDAYS.map((day, col) => ({
        day, x: ox + pitch * (col + 0.5), y: oy - pitch * 0.11, size: Math.min(37, pitch * 0.43), ink: c.ink,
      }));
      if (s.layout === 'calendar') {
        // closed weekday columns get a faint band behind them, like a printed calendar
        for (let wd = 0; wd < 7; wd++) if (((s.closed ?? 0) >> wd) & 1) shapes.push({ t: 'box', x: ox + pitch * wd + pitch * 0.04, y: oy, w: pitch * 0.92, h: pitch * rows, r: pitch * 0.16, fill: mix(c.bg, c.ink, 0.08), alpha: 1 });
      }
      for (let i = 0; i < N; i++) {
        const j = i + off, col = j % 7, row = Math.floor(j / 7);
        box(i, ox + pitch * col + (pitch - size) / 2, oy + pitch * row + (pitch - size) / 2, size, size, size * (s.layout === 'weeks' ? 0.24 : 0.14));
      }
      break;
    }
    case 'count': {
      const rows = N > 21 ? 2 : 1, per = Math.ceil(N / rows);
      const gap = Math.max(4, Math.min(14, 220 / per));
      const segW = (B.w - gap * (per - 1)) / per, segH = rows === 1 ? 96 : 78;
      const total = segH * rows + (rows - 1) * 40;
      const oy = (GEN_H - total) / 2;
      for (let i = 0; i < N; i++) {
        const row = Math.floor(i / per), col = i % per, inRow = row === rows - 1 ? N - row * per : per;
        const ox = (GEN_W - (segW * inRow + gap * (inRow - 1))) / 2;
        box(i, ox + col * (segW + gap), oy + row * (segH + 40), segW, segH, Math.min(12, segW / 3));
      }
      break;
    }
    case 'ring': {
      const cx = GEN_W / 2, cy = GEN_H / 2, R = Math.min(B.h / 2 + 10, 225), len = 46;
      const w = Math.max(5, Math.min(18, ((2 * Math.PI * (R - len)) / N) * 0.5));
      for (let i = 0; i < N; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / N, k = st[i]!;
        const r0 = R - len - (k === 'next' ? 12 : 0), cos = Math.cos(a), sin = Math.sin(a);
        shapes.push({ t: 'line', x0: cx + cos * r0, y0: cy + sin * r0, x1: cx + cos * R, y1: cy + sin * R, w: k === 'next' ? w * 1.3 : w, color: k === 'done' || k === 'next' ? c.stamp : k === 'closed' ? faint : outline, alpha: k === 'closed' ? 0.7 : 1 });
      }
      const rc = R - len - 46;
      slots.push({ x: cx, y: cy, r: rc, state: ready ? 'filled' : 'reward', discs: ready ? [{ r0: 0, r1: rc, color: c.stamp, alpha: 1 }] : [{ r0: 0, r1: rc, color: mix(c.bg, c.stamp, 0.18), alpha: 1 }, { r0: rc - 5, r1: rc, color: c.stamp, alpha: 0.95, dash: { n: 24, on: 0.55 } }], face: giftFace(cx, cy, rc * 0.95, ready) });
      break;
    }
    case 'stamps':
    default: {
      const cols = N <= 14 ? 7 : N <= 30 ? 10 : 7;
      const rows = Math.ceil(N / cols);
      const pitch = Math.min(B.w / cols, B.h / rows);
      const r = Math.min(46, pitch * 0.4);
      const oy = (GEN_H - pitch * rows) / 2;
      const dash = { n: 16, on: 0.55 };
      for (let i = 0; i < N; i++) {
        const row = Math.floor(i / cols), inRow = row === rows - 1 ? N - row * cols : cols;
        const x = (GEN_W - pitch * inRow) / 2 + pitch * ((i % cols) + 0.5), y = oy + pitch * (row + 0.5), k = st[i]!;
        if (i === last) {
          slots.push({ x, y, r, state: k === 'done' ? 'filled' : 'reward', discs: k === 'done' ? [{ r0: 0, r1: r, color: c.stamp, alpha: 1 }] : [{ r0: r - 4, r1: r, color: c.stamp, alpha: 0.95, dash }], face: giftFace(x, y, r * 1.05, k === 'done') });
          if (k === 'closed') strike(x, y, r * 0.7);
          continue;
        }
        if (k === 'done') slots.push({ x, y, r, state: 'filled', discs: [{ r0: 0, r1: r, color: c.stamp, alpha: 1 }], face: { face: c.face, cx: x, cy: y, size: Math.round(r * 1.15), color: c.stampInk, alpha: 1 } });
        else slots.push({ x, y, r, state: 'empty', discs: [{ r0: r - (k === 'next' ? 6 : 3.5), r1: r, color: k === 'next' ? c.stamp : k === 'closed' ? faint : outline, alpha: 1, ...(k === 'next' ? {} : { dash }) }] });
        if (k === 'closed') strike(x, y, r * 0.7);
      }
      break;
    }
  }
  scene.shapes = shapes;
  scene.slots = slots;
  scene.alt = `Day ${s.filled} of ${s.total}`;
}


// ------------------------------------------------------------------------------------------------ v5: the preview band

/** The pass face colour the preview gives Original artwork: the prototype studio pass base (proto.css --wallet-base
 *  fallback), since Original artwork keeps its own colours. The Google class header uses it (programs.ts). */
export const ORIGINAL_HEADER = '#151515';
/** The editor preview band (480 x 185 units) scaled to the hero width and centred: band unit -> hero px. */
export const BAND_SCALE = GEN_W / 480;
export const BAND_TOP = (GEN_H - 185 * BAND_SCALE) / 2;
/** Photo plate size (scripts/wallet-plates.py, scripts/lib/plate-size.mjs): the 760:259 photo at the band's height, as the preview's "slice". */
export const PLATE_H = Math.round(185 * BAND_SCALE);
export const PLATE_W = Math.round(((760 * 185) / 259) * BAND_SCALE);
const GEN_OF_PATTERN: Record<string, string> = { none: 'plain', rings: 'rings', contour: 'contours', maze: 'maze', ribbon: 'ribbon', pinstripe: 'pinstripe', grid: 'grid', dots: 'halftone' };
const hexRgb = (h: string): RGB => rgb(h.replace('#', '').toLowerCase());
const bx = (x: number) => x * BAND_SCALE, by = (y: number) => BAND_TOP + y * BAND_SCALE;
const dashOf = (r: number, on: number, off: number) => ({ n: Math.max(4, Math.round((2 * Math.PI * r) / (on + off))), on: on / (on + off) });

/** The CardDesign the spec stands for (only what bandModel reads), so the hero is drawn by the preview's own model. */
export function bandDesignOf(s: GenSpec): CardDesign {
  const b = s.band!;
  const photo = b.art === 'p' && b.photo;
  return {
    cardColor: `#${s.card.toUpperCase()}`, stampColor: `#${s.stamp.toUpperCase()}`, symbol: s.symbol,
    background: photo ? 'photo' : 'pattern', pattern: b.art === 'o' ? 'legacy' : photo ? 'plain' : GEN_OF_PATTERN[b.art] ?? 'plain',
    photo: photo ? b.photo!.id : PHOTOS[0], photoCrop: photo ? b.photo!.crop : 50, photoShade: photo ? b.photo!.shade : BACKGROUNDS.photo.shadeDefault,
    lineSame: false, lineColor: `#${(s.line ?? s.stamp).toUpperCase()}`, lineOpacity: s.op ?? BACKGROUNDS.line.default,
    stampStyle: s.face ?? 'symbol', stampEdge: b.edge, watermark: !!s.wm,
  } as CardDesign;
}

/** Which slot face a band icon becomes on the hero (glyphs use the preview's own icons, keyed "p.<symbol>"). */
function bandFace(sl: BandSlot, s: GenSpec, x: number, y: number, r: number): FaceDraw | undefined {
  const ic = sl.icon;
  if (ic.t === 'num') return undefined; // the numbered wells stay text-free on the hero (Google: no text on the hero image)
  if (ic.t === 'logo') return { face: { type: 'logo', asset: s.mark!, fallback: `p.${s.symbol}` }, cx: x, cy: y, size: Math.round(24 * BAND_SCALE), color: hexRgb('#ffffff'), alpha: 1 };
  if (ic.t === 'initials') return { face: { type: 'initials', text: s.mark ?? ic.text }, cx: x, cy: y, size: Math.round(20 * BAND_SCALE), color: hexRgb(ic.color), alpha: 1 };
  return { face: { type: 'glyph', name: ic.name === 'wheel' ? 'wheel' : `p.${ic.name}` }, cx: x, cy: y, size: Math.round(28 * BAND_SCALE), color: hexRgb(ic.color), alpha: 1 };
}

/**
 * roadmap3 (21 Dec 2026): the v5 hero is the editor preview band — bandModel (src/shared/proto-card.ts, the ported
 * renderStampArt the designer, hub and customer card draw) scaled ×2.15 into the 1032 × 812 hero and centred. Same
 * stamp rows (two rows of ⌈N/2⌉), stamp colours and wells, scalloped / rosette edge, halfway-gift badge, Original
 * artwork waves and the photo. Above and below the band the backdrop repeats (pattern / waves) or mirrors (photo).
 */
function bandScene(s: GenSpec): Scene {
  const b = s.band!;
  const design = bandDesignOf(s);
  const K = BAND_SCALE;
  const scene: Scene = { w: GEN_W, h: GEN_H, bg: hexRgb(s.card), slots: [], alt: s.mode === 's' ? `${s.filled} of ${s.total} stamps` : '' };
  const tile = 185 * K;
  const offsets = [BAND_TOP - tile, BAND_TOP, BAND_TOP + tile];
  const stamp = rgb(s.stamp);
  if (b.art === 'p' && b.photo) {
    scene.bg = hexRgb('#111116');
    const w = PLATE_W, x = b.photo.crop <= 33 ? 0 : b.photo.crop >= 67 ? GEN_W - w : (GEN_W - w) / 2;
    scene.photo = { id: b.photo.id, x, y: BAND_TOP, w, h: PLATE_H, top: BAND_TOP, bottom: BAND_TOP + tile, base: rgb(s.card), shade: b.photo.shade / 100 };
  } else if (b.art === 'o') {
    scene.bg = hexRgb(ORIGINAL_ART.bg);
    scene.pattern = { gen: 'waves', line: stamp, alpha: ORIGINAL_ART.opacity, scale: K, stroke: ORIGINAL_ART.width * K, offsets, clip: true };
  } else if (b.art !== 'none' && s.pattern) {
    scene.pattern = { gen: s.pattern, line: rgb(s.line!), alpha: s.op! / 100, scale: K, stroke: PATTERN_STROKE * K, offsets, clip: true };
  }
  const face = faceOf(s);
  if (s.wm && b.art !== 'p') {
    // stampWatermark (proto-card): translate(311 18), symbol 124 units at (20,12), initials/logo 104 units; tint = base
    // mixed 62 % to its ink, opacity .25 (.20 for a logo)
    const base = b.art === 'o' ? ORIGINAL_ART.bg : `#${s.card}`;
    const tint = mix(hexRgb(base), hexRgb(cardTextInk(base)), 0.62);
    const logo = face.type === 'logo';
    const size = face.type === 'glyph' ? 124 : 104;
    const wface: Face = face.type === 'glyph' ? { type: 'glyph', name: `p.${s.symbol}` } : face;
    scene.watermark = { face: wface, cx: bx(311 + (face.type === 'glyph' ? 82 : 82)), cy: by(18 + (face.type === 'glyph' ? 74 : 75)), size: Math.round(size * K), color: tint, alpha: logo ? 0.2 : 0.25 };
  }
  if (s.mode === 'c') {
    challengeScene(scene, s, { bg: rgb(s.card), stamp, ink: inkFor(rgb(s.card)), stampInk: inkFor(stamp), face }, true);
    return scene;
  }
  if (s.mode === 'b') {
    const L = genLayout(4), bg = rgb(s.card), stampInk = inkFor(stamp);
    scene.badge = { cx: L.cx, cy: L.cy, discs: [{ r0: 0, r1: 150, color: mix(bg, stamp, 0.22), alpha: 1 }, { r0: 0, r1: 118, color: stamp, alpha: 1 }], face: { face: { type: 'glyph', name: `p.${s.symbol}` }, cx: L.cx, cy: L.cy, size: 150, color: stampInk, alpha: 1 } };
    return scene;
  }
  const m = bandModel({ design, n: s.filled, count: s.total, shopName: '', logoUrl: s.face === 'logo' && s.mark ? `/media/${s.mark}` : null, ...(b.gift ? { previewGift: { at: b.gift, text: '' } } : {}), endMark: b.wheel ? 'wheel' : 'gift' });
  scene.bg = b.art === 'p' ? hexRgb('#111116') : hexRgb(m.bg);
  const ink = hexRgb(m.ink), brand = hexRgb(m.brand), brandInk = hexRgb(cardTextInk(m.brand));
  // the band's top and bottom hairlines (bandSvg: M0 .5H480M0 184.5H480, ink at .19)
  scene.shapes = [0.5, 184.5].map((y) => ({ t: 'line' as const, x0: 0, y0: by(y), x1: GEN_W, y1: by(y), w: K, color: ink, alpha: 0.19 }));
  scene.slots = m.slots.map((sl) => {
    const x = bx(sl.x), y = by(sl.y), r = sl.r * K;
    const fill = hexRgb(sl.fill), stroke = hexRgb(sl.stroke);
    const shaped = sl.state === 'filled' && m.edge !== 'round';
    const discs: Disc[] = [];
    const after: Disc[] = [];
    let edge: SlotEdge | undefined;
    if (shaped) {
      edge = { kind: m.edge as SlotEdge['kind'], fill, stroke, sw: 1.25 * K };
      after.push({ r0: r * 0.73 - 0.55 * K, r1: r * 0.73 + 0.55 * K, color: brandInk, alpha: 0.62 });
    } else {
      const sw = sl.strokeWidth * K;
      discs.push({ r0: 0, r1: r, color: fill, alpha: sl.fillOpacity });
      discs.push({ r0: r - sw / 2, r1: r + sw / 2, color: stroke, alpha: sl.opacity, ...(sl.dashed ? { dash: dashOf(r, 3 * K, 4 * K) } : {}) });
      if (sl.state === 'filled') {
        const r1 = r - 3.2 * K, r2 = r - 6.6 * K;
        after.push({ r0: r1 - 0.925 * K, r1: r1 + 0.925 * K, color: brandInk, alpha: 0.33, dash: dashOf(r1, 1 * K, 3.4 * K) });
        after.push({ r0: r2 - 0.5 * K, r1: r2 + 0.5 * K, color: brandInk, alpha: 0.55 });
      } else if (sl.state === 'reward') {
        const r1 = r - 4.5 * K;
        after.push({ r0: r1 - 0.5 * K, r1: r1 + 0.5 * K, color: brand, alpha: 0.47, dash: dashOf(r1, 2 * K, 3 * K) });
      }
    }
    const out: SceneSlot = { x, y, r, state: sl.state, discs, ...(after.length ? { after } : {}), ...(edge ? { edge } : {}) };
    const f = bandFace(sl, s, x, y, r);
    if (f) out.face = f;
    if (sl.gift) {
      const gx = x + r * 0.73, gy = y - r * 0.73;
      out.gift = { x: gx, y: gy, r: 9.5 * K, fill: brand, ring: hexRgb(m.bg), rw: 2 * K, at: sl.gift.at, face: { face: { type: 'glyph', name: 'p.gift' }, cx: gx, cy: gy, size: Math.round(11 * K), color: brandInk, alpha: 1 } };
    }
    return out;
  });
  return scene;
}

/** Points of the 'waves' (Original artwork) and 'rings' line art for one 480x185 tile, for the Worker raster. */
export function bandArtShapes(gen: string): Pt[][] {
  if (gen === 'waves') return Array.from({ length: 13 }, (_, i) => wavePoints(i));
  if (gen === 'rings') return Array.from({ length: 19 }, (_, i) => {
    const rx = 13 + i * 19, ry = 11 + i * 16, n = Math.max(24, Math.ceil(rx / 3));
    return Array.from({ length: n + 1 }, (_, k) => [437 + rx * Math.cos((k / n) * 2 * Math.PI), 107 + ry * Math.sin((k / n) * 2 * Math.PI)] as Pt);
  });
  return patternShapes(gen).lines;
}
