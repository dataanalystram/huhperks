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
import { decodePng } from './png-decode';
import {
  GEN_W, GEN_H, GEN_ROOT, GEN_ROOT_V2, GEN_ROOT_V3, GEN_ROOT_V4, GEN_ROOT_V5, HERO_PATTERNS, STAMP_LIKE, genSpecFor, genFile, genUrl, genVersion, parseGenFile, genLayout, patternShapes,
  cardScene, initialsStrokes, mix, bandArtShapes, type GenSpec, type RGB, type Scene, type FaceDraw, type Disc, type Shape, type SceneSlot,
} from '../../shared/card-scene';
import { stampEdgePoints } from '../../shared/stamp-edge';

// The spec, file names, layout and the whole scene live in src/shared/card-scene.ts (one model for the Wallet hero and
// every web preview). This file only rasterises a scene and encodes the PNG.
export { GEN_W, GEN_H, GEN_ROOT, GEN_ROOT_V2, GEN_ROOT_V3, GEN_ROOT_V4, GEN_ROOT_V5, HERO_PATTERNS, STAMP_LIKE, genSpecFor, genFile, genUrl, genVersion, parseGenFile, genLayout, patternShapes, cardScene };
export type { GenSpec };
export const GEN_VERSION = 'v1';

// ------------------------------------------------------------------------------------------------ drawing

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
  constructor(bg: RGB, reserve: RGB[] = []) {
    this.color(bg);
    // v5: the solid colours of the stamps first, so a photo's many colours can never push them out of the palette
    for (const c of reserve) this.color(c);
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
  /** A logo bitmap scaled into a circle of diameter `size` centred on (cx, cy) (cover fit), nearest-colour quantised. */
  image(b: LogoBitmap, cx: number, cy: number, size: number, alpha = 1) {
    const r = size / 2, k = Math.min(b.w, b.h) / size;
    const ox = (b.w - size * k) / 2, oy = (b.h - size * k) / 2;
    const x0 = Math.round(cx - r), y0 = Math.round(cy - r);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - r, dy = y + 0.5 - r, d = Math.sqrt(dx * dx + dy * dy);
      const edge = Math.min(1, Math.max(0, r - d + 0.5));
      if (edge <= 0) continue;
      const sx = Math.min(b.w - 1, Math.floor(ox + (x + 0.5) * k)), sy = Math.min(b.h - 1, Math.floor(oy + (y + 0.5) * k));
      const i = (sy * b.w + sx) * 4;
      const a = (b.rgba[i + 3]! / 255) * edge * alpha;
      if (a <= 0.03) continue;
      // quantise to 5 bits per channel so a photo logo cannot overflow the 256-colour palette
      const q = (v: number) => Math.min(255, Math.round(v / 8) * 8);
      this.blend(x0 + x, y0 + y, [q(b.rgba[i]!), q(b.rgba[i + 1]!), q(b.rgba[i + 2]!)], a);
    }
  }
  /**
   * design-2: rounded box (Challenge days). Filled, or a stroke of width sw drawn INSIDE the box edge (the web draws
   * the same stroke centred on a box inset by sw/2). Coverage from the signed distance to the rounded rectangle.
   */
  box(x: number, y: number, w: number, h: number, r: number, c: RGB, alpha = 1, sw?: number) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2)), hx = w / 2, hy = h / 2, cx = x + hx, cy = y + hy;
    const x0 = Math.max(0, Math.floor(x - 1)), x1 = Math.min(GEN_W - 1, Math.ceil(x + w + 1));
    const y0 = Math.max(0, Math.floor(y - 1)), y1 = Math.min(GEN_H - 1, Math.ceil(y + h + 1));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const qx = Math.abs(px + 0.5 - cx) - (hx - rr), qy = Math.abs(py + 0.5 - cy) - (hy - rr);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
      let a = Math.min(1, Math.max(0, 0.5 - d));
      if (sw !== undefined) a = Math.min(a, Math.min(1, Math.max(0, d + sw + 0.5)));
      if (a > 0) this.blend(px, py, c, a * alpha);
    }
  }
  /**
   * v5: a star-shaped outline around (cx, cy) given as its boundary radius per angle (rim[i] for angle i/rim.length·2π,
   * clockwise from +x): filled with `fill`, then a stroke of width sw centred on the rim. One sqrt + atan2 per pixel.
   */
  rim(cx: number, cy: number, rim: Float32Array, fill: RGB, stroke: RGB, sw: number) {
    let rmax = 0;
    for (const v of rim) rmax = Math.max(rmax, v);
    const n = rim.length, R = rmax + sw;
    const x0 = Math.max(0, Math.floor(cx - R - 1)), x1 = Math.min(GEN_W - 1, Math.ceil(cx + R + 1));
    const y0 = Math.max(0, Math.floor(cy - R - 1)), y1 = Math.min(GEN_H - 1, Math.ceil(cy + R + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > R + 1) continue;
      const t = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * n, i = Math.floor(t) % n, f = t - Math.floor(t);
      const b = rim[i]! * (1 - f) + rim[(i + 1) % n]! * f;
      const a = Math.min(1, Math.max(0, b - d + 0.5));
      if (a > 0) this.blend(x, y, fill, a);
      const sa = Math.min(1, Math.max(0, sw / 2 - Math.abs(d - b) + 0.5));
      if (sa > 0) this.blend(x, y, stroke, sa);
    }
  }
  /**
   * v5: the photo plate (RGBA, PLATE_W x PLATE_H) at (px, py), tinted towards `base` by `shade`. Rows above `top` and
   * below `bottom` mirror the band, like a reflection, so the full hero has no empty bands. The plate's colours are few
   * (40-colour PNG), so the tint is worked out once per colour.
   */
  plate(b: LogoBitmap, px: number, py: number, top: number, bottom: number, base: RGB, shade: number) {
    const memo = new Map<number, number>();
    const h = bottom - top;
    for (let y = 0; y < GEN_H; y++) {
      let v = y + 0.5;
      while (v < top || v >= bottom) v = v < top ? 2 * top - v : 2 * bottom - v; // mirror at the band edges
      if (h <= 0) break;
      const sy = Math.min(b.h - 1, Math.max(0, Math.floor(v - py)));
      for (let x = 0; x < GEN_W; x++) {
        const sx = Math.min(b.w - 1, Math.max(0, Math.floor(x + 0.5 - px)));
        const i = (sy * b.w + sx) * 4;
        const key = (b.rgba[i]! << 16) | (b.rgba[i + 1]! << 8) | b.rgba[i + 2]!;
        let idx = memo.get(key);
        if (idx === undefined) { idx = this.color(mix([b.rgba[i]!, b.rgba[i + 1]!, b.rgba[i + 2]!], base, shade)); memo.set(key, idx); }
        this.px[y * GEN_W + x] = idx;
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


/** A decoded logo (RGBA, row-major) for the "Your logo" stamp face. */
export interface LogoBitmap { w: number; h: number; rgba: Uint8Array }

function drawDisc(cv: Canvas, x: number, y: number, d: Disc) {
  cv.ring(x, y, d.r0, d.r1, d.color, d.alpha, d.dash);
}
function drawFace(cv: Canvas, f: FaceDraw, logos?: Map<string, LogoBitmap>) {
  if (f.face.type === 'glyph') return cv.glyph(f.face.name, f.cx, f.cy, f.size, f.color, f.alpha);
  if (f.face.type === 'initials') {
    const { lines, width } = initialsStrokes(f.face.text, f.cx, f.cy, f.size);
    for (const pl of lines) for (let i = 1; i < pl.length; i++) cv.line(pl[i - 1]![0], pl[i - 1]![1], pl[i]![0], pl[i]![1], width, f.color, f.alpha);
    return;
  }
  const bmp = logos?.get(f.face.asset);
  // A logo the Worker cannot read (not a PNG, or gone) shows the stamp symbol instead of an empty stamp.
  if (bmp) cv.image(bmp, f.cx, f.cy, f.size, f.alpha);
  else cv.glyph(f.face.fallback, f.cx, f.cy, f.size, f.color, f.alpha);
}

function drawShape(cv: Canvas, sh: Shape) {
  if (sh.t === 'line') return cv.line(sh.x0, sh.y0, sh.x1, sh.y1, sh.w, sh.color, sh.alpha);
  if (sh.fill) cv.box(sh.x, sh.y, sh.w, sh.h, sh.r, sh.fill, sh.alpha);
  if (sh.stroke) cv.box(sh.x, sh.y, sh.w, sh.h, sh.r, sh.stroke, sh.alpha, sh.sw ?? 2);
}

/** v5: the rim of a scalloped / rosette stamp as a radius per angle (720 steps), from stamp-edge.ts's own outline. */
const rimCache = new Map<string, Float32Array>();
export function edgeRim(kind: 'scalloped' | 'rosette', r: number): Float32Array {
  const key = `${kind}:${r.toFixed(2)}`;
  const hit = rimCache.get(key);
  if (hit) return hit;
  const pts = stampEdgePoints(kind, r, 16);
  const dense: [number, number][] = [];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]!; for (let k = 0; k < 8; k++) dense.push([p[0] + ((q[0] - p[0]) * k) / 8, p[1] + ((q[1] - p[1]) * k) / 8]); });
  const N = 720, rim = new Float32Array(N), seen = new Uint8Array(N);
  const polar = dense.map(([x, y]) => [((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * N, Math.hypot(x, y)] as const).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < polar.length; i++) {
    const [t0, r0] = polar[i]!, [t1raw, r1] = polar[(i + 1) % polar.length]!;
    const t1 = t1raw < t0 ? t1raw + N : t1raw;
    for (let t = Math.ceil(t0); t <= t1; t++) { const f = t1 === t0 ? 0 : (t - t0) / (t1 - t0); rim[t % N] = r0 + (r1 - r0) * f; seen[t % N] = 1; }
  }
  for (let i = 0; i < N; i++) if (!seen[i]) rim[i] = rim[(i + N - 1) % N]!;
  rimCache.set(key, rim);
  return rim;
}

function drawSlot(cv: Canvas, sl: SceneSlot, logos?: Map<string, LogoBitmap>) {
  for (const d of sl.discs) drawDisc(cv, sl.x, sl.y, d);
  if (sl.edge) cv.rim(sl.x, sl.y, edgeRim(sl.edge.kind, sl.r), sl.edge.fill, sl.edge.stroke, sl.edge.sw);
  for (const d of sl.after ?? []) drawDisc(cv, sl.x, sl.y, d);
  if (sl.face) drawFace(cv, sl.face, logos);
  if (sl.gift) {
    const g = sl.gift;
    cv.ring(g.x, g.y, 0, g.r + g.rw / 2, g.ring, 1);
    cv.ring(g.x, g.y, 0, g.r - g.rw / 2, g.fill, 1);
    drawFace(cv, g.face, logos);
  }
}

/** Rasterise a scene (src/shared/card-scene.ts). Same order as the web SVG: base, photo, linework, watermark, badge,
 *  weekday header, shapes, halo, rays, slots. `plates` holds the v5 photo plates by photo id. */
export function drawScene(sc: Scene, logos?: Map<string, LogoBitmap>, plates?: Map<string, LogoBitmap>): { pal: RGB[]; px: Uint8Array } {
  const reserve: RGB[] = [];
  if (sc.photo) for (const sl of sc.slots) {
    for (const d of [...sl.discs, ...(sl.after ?? [])]) if (d.alpha >= 0.97) reserve.push(d.color);
    if (sl.edge) reserve.push(sl.edge.fill, sl.edge.stroke);
    if (sl.face) reserve.push(sl.face.color);
    if (sl.gift) reserve.push(sl.gift.fill, sl.gift.ring, sl.gift.face.color);
  }
  const cv = new Canvas(sc.bg, reserve);
  if (sc.photo) {
    const plate = plates?.get(sc.photo.id);
    // no plate (asset missing): the band's tint colour, like the preview before its image loads
    if (plate) cv.plate(plate, sc.photo.x, sc.photo.y, sc.photo.top, sc.photo.bottom, sc.photo.base, sc.photo.shade);
    else cv.box(0, 0, GEN_W, GEN_H, 0, mix(sc.bg, sc.photo.base, Math.max(sc.photo.shade, 0.5)), 1);
  }
  if (sc.rings) for (const [rx, ry] of sc.rings.radii) cv.ellipse(sc.rings.cx, sc.rings.cy, rx, ry, sc.rings.color);
  if (sc.pattern) drawPattern(cv, sc.pattern.gen, sc.pattern.line, sc.pattern.alpha, sc.pattern.offsets, sc.pattern.clip ? { stroke: sc.pattern.stroke / sc.pattern.scale } : undefined);
  if (sc.watermark) drawFace(cv, sc.watermark, logos);
  if (sc.badge) {
    for (const d of sc.badge.discs) drawDisc(cv, sc.badge.cx, sc.badge.cy, d);
    drawFace(cv, sc.badge.face, logos);
  }
  for (const h of sc.weekHeader ?? []) {
    // the web draws the weekday's first letter as text; the raster draws the same letter in the stroke font
    const { lines, width } = initialsStrokes(h.day[0]!, h.x, h.y - h.size * 0.36, h.size * 1.25);
    for (const pl of lines) for (let i = 1; i < pl.length; i++) cv.line(pl[i - 1]![0], pl[i - 1]![1], pl[i]![0], pl[i]![1], width, h.ink, 0.85);
  }
  for (const sh of sc.shapes ?? []) drawShape(cv, sh);
  if (sc.halo) cv.halo(sc.halo.x, sc.halo.y, sc.halo.r, sc.halo.color, sc.halo.alpha);
  for (const r of sc.rays ?? []) cv.line(r.x0, r.y0, r.x1, r.y1, r.w, r.color, r.alpha);
  for (const sl of sc.slots) drawSlot(cv, sl, logos);
  return { pal: cv.pal, px: cv.px };
}

/** Draw the hero; returns palette + indexed pixels (PNG encoding is separate so tests can inspect pixels). */
export function drawHero(s: GenSpec, logos?: Map<string, LogoBitmap>, plates?: Map<string, LogoBitmap>): { pal: RGB[]; px: Uint8Array } {
  return drawScene(cardScene(s), logos, plates);
}

// ------------------------------------------------------------------------------------------------ line patterns (v2)

/**
 * The designer's line art (src/shared/patterns.ts, same paths as the prototype's cardPatternPaths) drawn into the hero.
 * Strokes are stamped into a coverage mask first and composited once, so crossing lines never darken and the line
 * intensity is exact.
 */
const PS = GEN_W / 480; // pattern units -> hero px
const STROKE = 1.25;
function drawPattern(cv: Canvas, gen: string, line: RGB, alpha: number, offsets: number[], band?: { stroke: number }) {
  // v5 (band): each repeat is clipped to its own 185-unit tile, waves/rings come from bandArtShapes, stroke per scene
  const lines = band ? bandArtShapes(gen) : patternShapes(gen).lines;
  const dots = patternShapes(gen).dots;
  if (!lines.length && !dots.length) return;
  const cov = new Uint8Array(GEN_W * GEN_H);
  let clipTop = 0, clipBottom = GEN_H;
  const dab = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(GEN_W - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1), Math.ceil(clipTop - 0.5)), y1 = Math.min(GEN_H - 1, Math.ceil(cy + r + 1), Math.ceil(clipBottom - 0.5) - 1);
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
  const r = ((band?.stroke ?? STROKE) * PS) / 2;
  for (const oy of offsets) {
    if (band) { clipTop = oy; clipBottom = oy + 185 * PS; }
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

export async function renderHeroPng(s: GenSpec, logos?: Map<string, LogoBitmap>, plates?: Map<string, LogoBitmap>): Promise<Uint8Array> {
  const { pal, px } = drawHero(s, logos, plates);
  return encodePng(pal, px);
}

/**
 * Worker route body for GET /brand/wallet/gen/<v1|v2|v3>/<file>; null = 404. A v3 "Your logo" face names the logo's
 * asset id; `loadLogo` reads those bytes (the same public file /media/<id> serves) and only PNGs are drawn.
 */
export async function genHeroResponse(pathname: string, loadLogo?: (assetId: string) => Promise<Uint8Array | null>, loadPlate?: (photoId: string) => Promise<Uint8Array | null>): Promise<Response | null> {
  const version = pathname.startsWith(GEN_ROOT_V5) ? 'v5' : pathname.startsWith(GEN_ROOT_V4) ? 'v4' : pathname.startsWith(GEN_ROOT_V3) ? 'v3' : pathname.startsWith(GEN_ROOT_V2) ? 'v2' : pathname.startsWith(GEN_ROOT) ? 'v1' : null;
  if (!version) return null;
  const root = version === 'v5' ? GEN_ROOT_V5 : version === 'v4' ? GEN_ROOT_V4 : version === 'v3' ? GEN_ROOT_V3 : version === 'v2' ? GEN_ROOT_V2 : GEN_ROOT;
  const spec = parseGenFile(pathname.slice(root.length), version);
  if (!spec) return null;
  const logos = new Map<string, LogoBitmap>();
  if (spec.face === 'logo' && spec.mark && loadLogo) {
    const bytes = await loadLogo(spec.mark).catch(() => null);
    const bmp = bytes ? await decodePng(bytes).catch(() => null) : null;
    if (bmp) logos.set(spec.mark, bmp);
  }
  const plates = new Map<string, LogoBitmap>();
  const photo = spec.band?.photo;
  if (photo && loadPlate) {
    const bytes = await loadPlate(photo.id).catch(() => null);
    const bmp = bytes ? await decodePng(bytes).catch(() => null) : null;
    if (bmp) plates.set(photo.id, bmp);
  }
  const png = await renderHeroPng(spec, logos, plates);
  return new Response(png as Uint8Array<ArrayBuffer>, {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'public, max-age=31536000, immutable',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
    },
  });
}
