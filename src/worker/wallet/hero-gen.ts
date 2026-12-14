/**
 * Generated Google Wallet hero (v3.2, 12 Dec 2026) for every card design that has no pre-rendered theme artwork.
 *
 * Why: only two designs (coffee-rings, barber-navy-8) have build-time artwork (OPEN-ISSUES W7). Every other shop's pass
 * had no hero at all, so it looked bare next to the barber test card. Pre-rendering every colour x symbol x stamp count
 * does not fit the Worker's 3 MB limit, so the Worker draws a simple, text-free 1032x812 PNG itself:
 *   - the card colour with the same 19-ring linework as the theme artwork, centred,
 *   - one slot per stamp: filled slots in the stamp colour with the shop's symbol, empty slots as dashed rings,
 *   - the last slot is the reward (gift), and a full card adds a soft halo and eight rays behind it,
 *   - non-stamp kinds (points, prepaid, ...) get one large badge with the symbol instead of slots.
 * The URL carries only design + balance (never a member): /brand/wallet/gen/v1/<k>-<card>-<stamp>-<symbol>-<N>-<n>.png,
 * so it is public, cacheable and immutable. Google's hero rules: PNG, 1032x812, no text, clear padding top and bottom.
 * Drawing is span/bounding-box based with an indexed palette (no per-pixel work outside shapes) to stay cheap in a Worker.
 */
import { MASKS, MASK_SIZE } from './hero-masks.generated';
import { BACKGROUNDS, STAMP_SYMBOLS as SYMBOLS } from '../../shared/schemas/design';
import { PATTERN_GENERATORS } from '../../shared/patterns';

export const GEN_W = 1032;
export const GEN_H = 812;
export const GEN_VERSION = 'v1';
export const GEN_ROOT = `/brand/wallet/gen/${GEN_VERSION}/`;
/**
 * v2 (v3.2 hero layering, after chatgpt/wallet-layering on main): the hero also carries the designer's line pattern,
 * line colour and intensity, layered under the stamps the way the prototype's renderStampArt does. v1 URLs (no pattern)
 * stay valid and render exactly as before, so passes already saved never change picture.
 */
export const GEN_ROOT_V2 = '/brand/wallet/gen/v2/';
const SPEC_RE = /^([sb])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})\.png$/;
const SPEC_V2_RE = /^([sb])-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-(\d{1,2})-(\d{1,2})-([a-z]+)-([0-9a-f]{6})-(\d{1,2})\.png$/;
/** Line-art generators the hero can draw (src/shared/patterns.ts PATTERN_GENERATORS). */
export const HERO_PATTERNS = PATTERN_GENERATORS;
const OP_MIN = BACKGROUNDS.line.min, OP_MAX = BACKGROUNDS.line.max;

export interface GenSpec {
  /** s = stamp slots; b = one badge (non-stamp kinds) */
  mode: 's' | 'b';
  card: string; // 6 lower-case hex, no '#'
  stamp: string;
  symbol: string;
  total: number;
  filled: number;
  /** v2 only: line pattern generator, line colour (6 hex) and intensity (BACKGROUNDS.line min..max). */
  pattern?: string;
  line?: string;
  op?: number;
}

export const STAMP_LIKE = new Set(['stamps', 'spin']);

export function genSpecFor(design: { kind?: string; cardColor: string; stampColor: string; symbol?: string; pattern?: string; lineColor?: string; lineOpacity?: number }, total: number, filled: number): GenSpec | null {
  const hex = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c.slice(1).toLowerCase() : null);
  const card = hex(design.cardColor), stamp = hex(design.stampColor);
  const symbol = design.symbol && (SYMBOLS as readonly string[]).includes(design.symbol) ? design.symbol : 'star';
  if (!card || !stamp) return null;
  const mode = STAMP_LIKE.has(design.kind ?? 'stamps') ? 's' : 'b';
  const N = mode === 's' ? Math.min(12, Math.max(4, Math.round(total))) : 1;
  const n = mode === 's' ? Math.min(N, Math.max(0, Math.round(filled))) : 0;
  const base: GenSpec = { mode, card, stamp, symbol, total: N, filled: n };
  if (design.pattern === undefined) return base; // v1: no pattern info (photo backgrounds, older callers)
  if (!(HERO_PATTERNS as readonly string[]).includes(design.pattern)) return base;
  const line = hex(design.lineColor ?? design.stampColor) ?? stamp;
  const op = Math.min(OP_MAX, Math.max(OP_MIN, Math.round(design.lineOpacity ?? BACKGROUNDS.line.default)));
  return { ...base, pattern: design.pattern, line, op };
}

const isV2 = (s: GenSpec) => s.pattern !== undefined;
export const genFile = (s: GenSpec) => `${s.mode}-${s.card}-${s.stamp}-${s.symbol}-${s.total}-${s.filled}${isV2(s) ? `-${s.pattern}-${s.line}-${s.op}` : ''}.png`;
export const genUrl = (origin: string, s: GenSpec) => `${origin}${isV2(s) ? GEN_ROOT_V2 : GEN_ROOT}${genFile(s)}`;

/** Parse a generated-hero file name; null for anything that is not exactly a valid spec (404). */
export function parseGenFile(file: string, version: 'v1' | 'v2' = 'v1'): GenSpec | null {
  const m = (version === 'v2' ? SPEC_V2_RE : SPEC_RE).exec(file);
  if (!m) return null;
  const [, mode, card, stamp, symbol, t, f, pattern, line, opS] = m;
  if (version === 'v2' && (!(HERO_PATTERNS as readonly string[]).includes(pattern!) || Number(opS) < OP_MIN || Number(opS) > OP_MAX)) return null;
  const total = Number(t), filled = Number(f);
  if (!(SYMBOLS as readonly string[]).includes(symbol!)) return null;
  if (mode === 's' && (total < 4 || total > 12 || filled > total)) return null;
  if (mode === 'b' && (total !== 1 || filled !== 0)) return null;
  const spec: GenSpec = { mode: mode as 's' | 'b', card: card!, stamp: stamp!, symbol: symbol!, total, filled, ...(version === 'v2' ? { pattern: pattern!, line: line!, op: Number(opS) } : {}) };
  return genFile(spec) === file ? spec : null; // canonical form only (no leading zeros etc.)
}

// ------------------------------------------------------------------------------------------------ drawing

type RGB = [number, number, number];
const rgb = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
function lum([r, g, b]: RGB) {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** Same rule as shared/schemas/design inkOn: white or near-black, whichever reads better. */
const inkFor = (c: RGB): RGB => ((lum(c) + 0.05) / 0.05 > 1.05 / (lum(c) + 0.05) ? [17, 17, 17] : [255, 255, 255]);

const maskCache = new Map<string, Uint8Array>();
function mask(name: string): Uint8Array | null {
  const hit = maskCache.get(name);
  if (hit) return hit;
  const b64 = MASKS[name];
  if (!b64) return null;
  const bin = atob(b64);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  maskCache.set(name, a);
  return a;
}

class Canvas {
  px = new Uint8Array(GEN_W * GEN_H);
  pal: RGB[] = [];
  private idx = new Map<number, number>();
  constructor(bg: RGB) {
    this.color(bg);
  }
  color(c: RGB): number {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    const hit = this.idx.get(k);
    if (hit !== undefined) return hit;
    if (this.pal.length >= 256) {
      // Palette full (never in practice): nearest existing colour.
      let best = 0, bd = Infinity;
      this.pal.forEach((p, i) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; best = i; } });
      return best;
    }
    this.pal.push(c);
    this.idx.set(k, this.pal.length - 1);
    return this.pal.length - 1;
  }
  /** Paint colour c at (x, y) with coverage a (0..1), quantised to 1/16 so the palette stays small. */
  blend(x: number, y: number, c: RGB, a: number) {
    if (x < 0 || y < 0 || x >= GEN_W || y >= GEN_H || a <= 0.03) return;
    const i = y * GEN_W + x;
    if (a >= 0.97) { this.px[i] = this.color(c); return; }
    const q = Math.round(a * 16) / 16;
    this.px[i] = this.color(mix(this.pal[this.px[i]!]!, c, q));
  }
  /** Ring or disc: inner radius r0 (0 = disc) to r1, optional dashes (count, on-fraction). */
  ring(cx: number, cy: number, r0: number, r1: number, c: RGB, alpha = 1, dash?: { n: number; on: number }) {
    const x0 = Math.max(0, Math.floor(cx - r1 - 1)), x1 = Math.min(GEN_W - 1, Math.ceil(cx + r1 + 1));
    const y0 = Math.max(0, Math.floor(cy - r1 - 1)), y1 = Math.min(GEN_H - 1, Math.ceil(cy + r1 + 1));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        let a = Math.min(1, Math.max(0, r1 - d + 0.5));
        if (r0 > 0) a = Math.min(a, Math.max(0, d - r0 + 0.5));
        if (a <= 0) continue;
        if (dash) {
          const t = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1.25) * dash.n) % 1;
          if (t > dash.on) continue;
        }
        this.blend(x, y, c, a * alpha);
      }
    }
  }
  /** Thin ellipse outline by parametric stepping (cheap; used for the faint background rings). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB) {
    const steps = Math.ceil(2 * Math.PI * Math.max(rx, ry) * 1.5);
    const col = this.color(c);
    for (let s = 0; s < steps; s++) {
      const t = (s / steps) * 2 * Math.PI;
      const x = Math.round(cx + rx * Math.cos(t)), y = Math.round(cy + ry * Math.sin(t));
      if (x >= 0 && y >= 0 && x < GEN_W - 1 && y < GEN_H) { this.px[y * GEN_W + x] = col; this.px[y * GEN_W + x + 1] = col; }
    }
  }
  /** Soft radial glow (alpha falls off with distance), one pass. */
  halo(cx: number, cy: number, r: number, c: RGB, alpha: number) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(GEN_W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(GEN_H - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
      if (d2 < r2) { const f = 1 - Math.sqrt(d2) / r; this.blend(x, y, c, alpha * f * f); }
    }
  }
  /** Blit a 96x96 alpha mask scaled to `size`, centred on (cx, cy), bilinear. */
  glyph(name: string, cx: number, cy: number, size: number, c: RGB, alpha = 1) {
    const m = mask(name);
    if (!m) return;
    const x0 = Math.round(cx - size / 2), y0 = Math.round(cy - size / 2);
    const k = MASK_SIZE / size;
    for (let y = 0; y < size; y++) {
      const sy = Math.min(MASK_SIZE - 1.001, (y + 0.5) * k - 0.5);
      const iy = Math.max(0, Math.floor(sy)), fy = sy - iy;
      for (let x = 0; x < size; x++) {
        const sx = Math.min(MASK_SIZE - 1.001, (x + 0.5) * k - 0.5);
        const ix = Math.max(0, Math.floor(sx)), fx = sx - ix;
        const a00 = m[iy * MASK_SIZE + ix]!, a10 = m[iy * MASK_SIZE + ix + 1]!, a01 = m[(iy + 1) * MASK_SIZE + ix]!, a11 = m[(iy + 1) * MASK_SIZE + ix + 1]!;
        const a = ((a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy) / 255;
        if (a > 0.03) this.blend(x0 + x, y0 + y, c, a * alpha);
      }
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB, alpha = 1) {
    const minX = Math.floor(Math.min(x0, x1) - w), maxX = Math.ceil(Math.max(x0, x1) + w);
    const minY = Math.floor(Math.min(y0, y1) - w), maxY = Math.ceil(Math.max(y0, y1) + w);
    const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy || 1;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      const t = Math.max(0, Math.min(1, (px * vx + py * vy) / L2));
      const d = Math.hypot(px - t * vx, py - t * vy);
      const a = Math.min(1, Math.max(0, w / 2 - d + 0.5));
      if (a > 0) this.blend(x, y, c, a * alpha);
    }
  }
}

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

/** Draw the hero; returns palette + indexed pixels (PNG encoding is separate so tests can inspect pixels). */
export function drawHero(s: GenSpec): { pal: RGB[]; px: Uint8Array } {
  const bg = rgb(s.card), stamp = rgb(s.stamp), ink = inkFor(bg), stampInk = inkFor(stamp);
  const cv = new Canvas(bg);
  const L = genLayout(s.mode === 's' ? s.total : 4);
  if (s.pattern === undefined || s.pattern === 'rings') {
    // v1 look (and v2 'rings'): the theme artwork's 19 rings, centred. v2 takes the designer's line colour + intensity.
    const ringC = s.pattern === undefined ? mix(bg, ink, 0.16) : mix(bg, rgb(s.line!), s.op! / 100);
    for (let i = 0; i < 19; i++) cv.ellipse(L.cx, L.cy, (13 + i * 19) * 2.15, (11 + i * 16) * 2.15, ringC);
  } else if (s.pattern !== 'none') {
    drawPattern(cv, s.pattern, rgb(s.line!), s.op! / 100);
  }
  if (s.mode === 'b') {
    cv.ring(L.cx, L.cy, 0, 150, mix(bg, stamp, 0.22));
    cv.ring(L.cx, L.cy, 0, 118, stamp);
    cv.glyph(s.symbol, L.cx, L.cy, 150, stampInk);
    return { pal: cv.pal, px: cv.px };
  }
  const outline = mix(bg, ink, 0.45);
  const full = s.filled >= s.total;
  const last = L.slots[s.total - 1]!;
  if (full) {
    // reward-ready halo + rays behind the reward slot
    cv.halo(last.x, last.y, L.r * 2.25, stamp, 0.5);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const r0 = L.r * 1.5, r1 = L.r * 1.95;
      cv.line(last.x + Math.cos(a) * r0, last.y + Math.sin(a) * r0, last.x + Math.cos(a) * r1, last.y + Math.sin(a) * r1, 6, stamp, 0.9);
    }
  }
  L.slots.forEach((p, i) => {
    const isLast = i === s.total - 1;
    if (i < s.filled) {
      cv.ring(p.x, p.y, 0, L.r, stamp);
      cv.glyph(isLast ? 'gift' : s.symbol, p.x, p.y, Math.round(L.r * 1.15), stampInk);
    } else if (isLast) {
      cv.ring(p.x, p.y, L.r - 4, L.r, stamp, 0.95, { n: 18, on: 0.55 });
      cv.glyph('gift', p.x, p.y, Math.round(L.r * 1.05), stamp, 0.9);
    } else {
      cv.ring(p.x, p.y, L.r - 3.5, L.r, outline, 1, { n: 18, on: 0.55 });
    }
  });
  return { pal: cv.pal, px: cv.px };
}

// ------------------------------------------------------------------------------------------------ line patterns (v2)

/**
 * The designer's line art (src/shared/patterns.ts, same paths as the prototype's cardPatternPaths) drawn into the hero.
 * Pattern space is the 480x185 card strip; it is scaled to the hero width and repeated down the 812px height, so the
 * hero reads as the same card the designer shows. Strokes are stamped into a coverage mask first and composited once,
 * so crossing lines never darken and the line intensity is exact.
 */
const PS = GEN_W / 480; // pattern units -> hero px
const STROKE = 1.25; // pattern units, as the web card draws it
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
function drawPattern(cv: Canvas, gen: string, line: RGB, alpha: number) {
  const { lines, dots } = patternShapes(gen);
  if (!lines.length && !dots.length) return;
  const cov = new Uint8Array(GEN_W * GEN_H);
  const dab = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(GEN_W - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(GEN_H - 1, Math.ceil(cy + r + 1));
    const lim = (r + 0.5) * (r + 0.5);
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy, row = y * GEN_W;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, d2 = dx * dx + dy * dy;
        if (d2 >= lim) continue;
        const a = r - Math.sqrt(d2) + 0.5;
        const v = a >= 1 ? 255 : (a * 255) | 0, i = row + x;
        if (v > cov[i]!) cov[i] = v;
      }
    }
  };
  const tileH = 185 * PS;
  const reps = Math.ceil(GEN_H / tileH) + 2;
  const top = (GEN_H - tileH * Math.round(GEN_H / tileH)) / 2; // centre the repeats
  const r = (STROKE * PS) / 2;
  for (let k = -1; k < reps - 1; k++) {
    const oy = top + k * tileH;
    if (oy > GEN_H || oy + tileH * 1.4 < 0) continue;
    for (const pl of lines) for (let i = 1; i < pl.length; i++) {
      const [ax, ay] = pl[i - 1]!, [bx, by] = pl[i]!;
      const x0 = ax * PS, y0 = ay * PS + oy, x1 = bx * PS, y1 = by * PS + oy;
      if (Math.max(y0, y1) < -r || Math.min(y0, y1) > GEN_H + r) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let st = 0; st <= steps; st++) dab(x0 + ((x1 - x0) * st) / steps, y0 + ((y1 - y0) * st) / steps, r);
    }
    for (const [x, y, rr] of dots) { const cy = y * PS + oy; if (cy > -10 && cy < GEN_H + 10) dab(x * PS, cy, rr * PS); }
  }
  // composite: one palette lookup per (underlying colour, coverage) pair instead of per pixel
  const memo = new Map<number, number>();
  for (let i = 0; i < cov.length; i++) {
    const c = cov[i]!;
    if (!c) continue;
    const q = Math.round((c / 255) * alpha * 16);
    if (q === 0) continue;
    const key = (cv.px[i]! << 5) | q;
    let idx = memo.get(key);
    if (idx === undefined) { idx = cv.color(mix(cv.pal[cv.px[i]!]!, line, q / 16)); memo.set(key, idx); }
    cv.px[i] = idx;
  }
}

// ------------------------------------------------------------------------------------------------ PNG

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(parts: Uint8Array[]) {
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC[(c ^ p[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  const t = new TextEncoder().encode(type);
  out.set(t, 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32([t, data]));
  return out;
}
async function zlib(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate'); // zlib wrapper (RFC 1950), which PNG IDAT expects
  const res = new Response(new Blob([raw as Uint8Array<ArrayBuffer>]).stream().pipeThrough(cs));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodePng(pal: RGB[], px: Uint8Array, w = GEN_W, h = GEN_H): Promise<Uint8Array> {
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(px.subarray(y * w, (y + 1) * w), y * (w + 1) + 1); // filter byte 0 per row
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 3, 0, 0, 0], 8); // 8-bit, indexed colour
  const plte = new Uint8Array(pal.length * 3);
  pal.forEach((c, i) => plte.set(c, i * 3));
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function renderHeroPng(s: GenSpec): Promise<Uint8Array> {
  const { pal, px } = drawHero(s);
  return encodePng(pal, px);
}

/** Worker route body for GET /brand/wallet/gen/v1/<file>; null = 404. */
export async function genHeroResponse(pathname: string): Promise<Response | null> {
  const version = pathname.startsWith(GEN_ROOT_V2) ? 'v2' : pathname.startsWith(GEN_ROOT) ? 'v1' : null;
  if (!version) return null;
  const spec = parseGenFile(pathname.slice((version === 'v2' ? GEN_ROOT_V2 : GEN_ROOT).length), version);
  if (!spec) return null;
  const png = await renderHeroPng(spec);
  return new Response(png as Uint8Array<ArrayBuffer>, {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'public, max-age=31536000, immutable',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
    },
  });
}
