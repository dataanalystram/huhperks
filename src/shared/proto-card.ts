/**
 * Ram's card face, PORTED from the chatgpt/ prototype (chatgpt/dist on main 1c33ff3 + review/chatgpt-dashboard-8d1edf8):
 *   app.js         renderStampArt, stampSymbols
 *   card-design.js cardDesignClean, cardTextInk, cardInitials, cardPatternPaths, cardBackdropMarkup, challengeProgress
 *   desk.js        studioSampleQR
 *
 * The geometry, colours, opacities and SVG markup are the prototype's own. Only the data plumbing is ours: a saved
 * CardDesign + kind config is mapped to the prototype's `design` object (protoDesign) instead of its localStorage state.
 *
 * The stamp band is built as a small model first (bandModel) and then serialised to the prototype's exact SVG markup
 * (bandSvg). NOT YET on the pass: the Google Wallet hero is still the shared card scene (cardScene ->
 * src/worker/wallet/hero-gen.ts drawScene), so the studio band and the real hero differ until the Worker rasterises
 * this model too (tests/unit/hero-parity.test.ts records the split).
 *
 * Every string that reaches markup goes through esc(); every URL first goes through safeImageUrl()/safeLinkUrl() (https:
 * only, or a same-site path); the rest is numbers and constants from this file.
 */
import type { CardDesign, StampEdge, StampSymbol } from './schemas/design';
import { BACKGROUNDS, mixHex, photoTone, photoUrl } from './schemas/design';
import { WEEKDAYS } from './challenge';
import { normaliseStampEdge, stampEdgePath } from './stamp-edge';

export const esc = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
/** An absolute https: URL, plain http: only for the loopback dev origin (wrangler dev), or a same-site path ("/media/…"). */
function webUrl(v: string): string {
  if (/^\/(?![/\\])/.test(v)) return /[\s\\]/.test(v) ? '' : v; // same-site path; never protocol-relative "//host" or "/\host"
  let u: URL;
  try { u = new URL(v); } catch { return ''; }
  if (u.protocol === 'https:' && u.hostname) return u.href;
  if (u.protocol === 'http:' && LOOPBACK.has(u.hostname)) return u.href;
  return '';
}
/**
 * A URL that ported markup may put in a link href: https: (or a same-site path / the loopback dev origin). Anything else
 * (javascript:, data:, vbscript:, mailto:, protocol-relative …) becomes ''. The caller still esc()s the result.
 */
export function safeLinkUrl(x: unknown): string {
  return typeof x === 'string' ? webUrl(x.trim()) : '';
}
/**
 * A URL that ported markup may put in an <img src> / SVG <image href>: what safeLinkUrl allows, plus an inline raster
 * data: URL (the wizard's not-yet-uploaded logo). SVG data URLs and every other scheme become ''. The caller still esc()s it.
 */
export function safeImageUrl(x: unknown): string {
  if (typeof x !== 'string') return '';
  const v = x.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(v)) return v;
  return webUrl(v);
}

/** Prototype stampSymbols (app.js), keyed by OUR symbol ids (prototype key in the comment). */
export const PROTO_SYMBOLS: Record<StampSymbol | 'custom', string> = {
  scissors: '<circle cx="7" cy="7" r="3.2"/><circle cx="7" cy="17" r="3.2"/><path d="M10 9l11 9M10 15l11-9"/>', // barber
  cup: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2M3 22h17M8 3v2m4-2v2"/>', // cafe
  sparkle: '<path d="M12 2c1.6 6 3.5 8 9.5 10-6 2-8 4-9.5 10C10 16 8 14 2 12c6-2 8-4 10-10Z"/>', // beauty
  croissant: '<path d="M2 16c1-6 5-10 10-10s9 4 10 10l-6-3-4 4-4-4-6 3Zm6-8 2 7m6-7-2 7"/>', // bakery
  dumbbell: '<path d="M3 7v10M6 4v16M18 4v16M21 7v10M6 12h12"/>', // fitness
  paw: '<ellipse cx="5" cy="9" rx="1.7" ry="2.7"/><ellipse cx="10" cy="5" rx="1.6" ry="2.5"/><ellipse cx="15" cy="6" rx="1.6" ry="2.5"/><ellipse cx="20" cy="10" rx="1.65" ry="2.6"/><path d="M5 18c0-2 4-6 7-6s7 4 7 6c0 3-3 4-7 2-4 2-7 1-7-2Z"/>', // pet
  cloche: '<path d="M3 16h18v2H3zM5 15a7 7 0 1 1 14 0M12 6V3"/>', // restaurant
  bag: '<path d="M5 7h14l2 14H3L5 7Zm4 2V5a3 3 0 1 1 6 0v4"/>', // retail
  flower: '<path d="M12 14c-6 2-9-4-4-6-2-5 5-7 6-2 5-3 8 3 3 5 1 4-4 5-5 3Zm0 0v8m0-4c-3-3-6-2-7-1 2 3 5 4 7 1Z"/>', // florist
  car: '<path d="M3 17v3m18-3v3M5 10l2-5h10l2 5M3 11h18v6H3zM6 14h2m8 0h2"/>', // auto
  star: '<path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z"/>', // custom
  custom: '<path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>',
  heart: '<path d="M12 21 3.8 13A5 5 0 0 1 12 7a5 5 0 0 1 8.2 6Z"/>',
  gift: '<path d="M4 10h16v11H4zM3 6h18v5H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z"/>',
  tea: '<path d="M5 8h13l-1.6 12H6.6L5 8Zm-1 0h15M6 4h11v4m-4 4 2-2m-5 5 2-2"/>',
  pizza: '<path d="M3 5a18 18 0 0 1 18 0l-9 16L3 5Zm2 3a14 14 0 0 1 14 0"/><circle cx="10" cy="10" r="1"/><circle cx="14" cy="12" r="1"/>',
  icecream: '<path d="M7 12a5 5 0 1 1 10 0H7Zm0 0 5 9 5-9m-9 3 4 2 4-2"/>',
  book: '<path d="M12 6C9 3 6 3 3 4v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Zm0 0v15"/>',
  camera: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.1"/><path d="M8 6l1-2h6l1 2m2 3h.1"/>',
  bike: '<circle cx="5.5" cy="16.5" r="3.8"/><circle cx="18.5" cy="16.5" r="3.8"/><path d="m5.5 16.5 4-7h5l4 7m-13 0h7l4-11h3M8 7h3"/>',
  music: '<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17" rx="3" ry="2.3"/><ellipse cx="18" cy="15" rx="3" ry="2.3"/>',
  massage: '<path d="M12 19c-6 0-9-3-9-8 4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 8-9 8Zm0-3c-3-2-4-7 0-11 4 4 3 9 0 11Z"/>',
  // ours only (no prototype key): same 24x24 line style
  leaf: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15Zm0 0 8-8"/>',
  drop: '<path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12Z"/>',
};
export const protoGlyph = (s: string, stroke = 'currentColor', width = 1.5) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PROTO_SYMBOLS[s as StampSymbol] ?? PROTO_SYMBOLS.custom}</svg>`;

// ------------------------------------------------------------------------------------------------ card-design.js

function cardLum(hex: string) {
  const v = hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return v[0]! * 0.2126 + v[1]! * 0.7152 + v[2]! * 0.0722;
}
/** Prototype cardTextInk. */
export const cardTextInk = (hex: string) => (cardLum(hex) > 0.179 ? '#08080c' : '#ffffff');
/** Prototype cardInitials. */
export function cardInitials(v: string): string {
  return ((String(v || '').trim().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 2).map((s) => Array.from(s)[0]).join('').toUpperCase().slice(0, 4)) || 'HP';
}

/** Prototype cardPatternPaths (card-design.js). */
export function cardPatternPaths(mode: string): string {
  const list = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const path = (d: string) => `<path d="${d}"/>`;
  switch (mode) {
    case 'rings': return list(19, (i) => `<ellipse cx="437" cy="107" rx="${13 + i * 19}" ry="${11 + i * 16}" />`);
    case 'contour': return list(15, (i) => { const y = 12 * i - 65; return path(`M-16 ${y} C70 ${y + 70} 128 ${y - 28} 239 ${y + 35} S411 ${y + 112} 503 ${y + 21}`); });
    case 'maze': return list(11, (i) => { const y = i * 19 - 17; return path(`M-4 ${y} H${49 + (i % 3) * 15} l32 32 h67 l17 -17 h${63 + (i % 4) * 19} l32 32 H508`); });
    case 'ribbon': return list(19, (i) => { const y = 8 * i - 31; return path(`M-12 ${y + 94} C174 ${y + 125} 298 ${y - 75} 499 ${y + 10}`); });
    case 'pinstripe': return list(32, (i) => { const x = i * 25 - 260; return path(`M${x} 188 l215 -200`) + (i % 4 === 0 ? path(`M${x + 4} 188 l215 -200`) : ''); });
    case 'grid': return list(19, (i) => path(`M${i * 27} 0 v185`)) + list(9, (i) => path(`M0 ${i * 24} H480`));
    case 'dots': return `<g fill="currentColor" stroke="none">${list(14, (j) => list(42, (i) => `<circle cx="${i * 12}" cy="${j * 15}" r="${Math.round((0.5 + 3 * (i / 41) ** 1.7) * 10) / 10}"/>`))}</g>`;
    default: return '';
  }
}

/** The prototype's card design object (cardDesignClean), built from our saved CardDesign. */
export interface ProtoDesign {
  mode: 'legacy' | 'photo' | 'plain' | 'rings' | 'contour' | 'maze' | 'ribbon' | 'pinstripe' | 'grid' | 'dots';
  base: string; line: string; fill: string; same: boolean; opacity: number; shade: number; crop: number;
  photo: string; badge: 'symbol' | 'seal' | 'logo'; watermark: boolean;
}
const MODE_OF: Record<string, ProtoDesign['mode']> = { legacy: 'legacy', plain: 'plain', rings: 'rings', contours: 'contour', contour: 'contour', maze: 'maze', ribbon: 'ribbon', pinstripe: 'pinstripe', grid: 'grid', halftone: 'dots', dots: 'dots' };
const lc = (h: string | undefined, f: string) => (h && /^#[0-9a-fA-F]{6}$/.test(h) ? h.toLowerCase() : f);
export function protoDesign(d: CardDesign): ProtoDesign {
  const mode: ProtoDesign['mode'] = d.background === 'photo' ? 'photo' : MODE_OF[d.pattern] ?? 'legacy';
  const fill = lc(d.stampColor, '#d5ff39');
  return {
    mode,
    base: lc(d.cardColor, '#14141a'),
    line: lc(d.lineColor, fill),
    fill,
    same: d.lineSame || !d.lineColor,
    opacity: d.lineOpacity ?? BACKGROUNDS.line.default,
    shade: d.photoShade ?? BACKGROUNDS.photo.shadeDefault,
    crop: d.photoCrop ?? 50,
    photo: d.photo,
    badge: d.stampStyle,
    watermark: !!d.watermark,
  };
}

/** Etch the chosen mark directly into the linework. No filled backplate or rim to compete with occupied slots. */
function stampWatermark(d: ProtoDesign, label: string, mark?: string, logoUrl?: string | null): string {
  if (!d.watermark || d.mode === 'photo') return '';
  const tint = mixHex(d.base, cardTextInk(d.base), .62);
  const logo = d.badge === 'logo' ? safeImageUrl(logoUrl) : '';
  const face = logo
    ? `<image x="30" y="23" width="104" height="104" preserveAspectRatio="xMidYMid meet" href="${esc(logo)}"/>`
    : d.badge !== 'symbol'
      ? `<text x="82" y="98" text-anchor="middle" fill="none" stroke="${tint}" stroke-width="1.7" font-family="system-ui,sans-serif" font-weight="830" font-size="68">${esc(cardInitials(label))}</text>`
      : `<svg x="20" y="12" width="124" height="124" viewBox="0 0 24 24" fill="none" stroke="${tint}" stroke-width=".92" stroke-linecap="round" stroke-linejoin="round">${PROTO_SYMBOLS[mark as StampSymbol] ?? PROTO_SYMBOLS.custom}</svg>`;
  return `<g data-stamp-watermark="${logo ? 'logo' : d.badge === 'symbol' ? 'symbol' : 'initials'}" aria-hidden="true" pointer-events="none" transform="translate(311 18)"><g opacity="${logo ? '.20' : '.25'}">${face}</g></g>`;
}

/** Prototype cardBackdropMarkup (patterns and photos; the original artwork is drawn by bandSvg). */
export function cardBackdropMarkup(d: ProtoDesign, stampColor: string, label: string, mark?: string, logoUrl?: string | null): string {
  const tint = d.same ? stampColor : d.line;
  let out = `<rect width="480" height="185" fill="${d.base}"/>`;
  if (d.mode === 'photo') {
    const position = d.crop < 34 ? 'xMinYMin' : d.crop > 66 ? 'xMaxYMax' : 'xMidYMid';
    out += `<image data-artwork-photo href="${esc(safeImageUrl(photoUrl(d.photo)))}" width="480" height="185" preserveAspectRatio="${position} slice"/><rect width="480" height="185" fill="${d.base}" opacity="${d.shade / 100}"/>`;
  } else {
    out += `<g data-linework="${d.mode}" fill="none" stroke="${tint}" color="${tint}" stroke-width="1.25" opacity="${d.opacity / 100}">${cardPatternPaths(d.mode === 'legacy' ? 'contour' : d.mode)}</g>`;
  }
  return out + stampWatermark(d, label, mark, logoUrl);
}

// ------------------------------------------------------------------------------------------------ app.js renderStampArt

/** Prototype "Original artwork" (renderStampArt, look 'arcade', not layered): navy card with 13 wave lines. */
export const ORIGINAL_ART = { bg: '#142143', ink: '#f3f5ff', opacity: 0.27, width: 0.75 } as const;
export const wavePath = (i: number) => `M-25 ${i * 15 - 9} Q103 ${i * 14 - 45} 240 ${i * 15 + 9} T505 ${i * 15 + 10}`;
/** The wave as points (quadratic + its smooth reflection), for the Worker raster. */
export function wavePoints(i: number, steps = 40): [number, number][] {
  const p0: [number, number] = [-25, i * 15 - 9], c1: [number, number] = [103, i * 14 - 45], p1: [number, number] = [240, i * 15 + 9];
  const c2: [number, number] = [2 * p1[0] - c1[0], 2 * p1[1] - c1[1]], p2: [number, number] = [505, i * 15 + 10];
  const q = (a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  const pts: [number, number][] = [];
  for (let s = 0; s <= steps; s++) pts.push(q(p0, c1, p1, s / steps));
  for (let s = 1; s <= steps; s++) pts.push(q(p1, c2, p2, s / steps));
  return pts;
}

export interface PreviewStampGift { at: number; text: string; status?: 'upcoming' | 'reached' | 'collected' }

/** Gift artwork is a merchant preview. It does not award or redeem a gift. */
export function previewStampGift(gift: { on?: boolean; atStamp?: number | null; text?: string } | null | undefined, total: number): PreviewStampGift | undefined {
  if (gift?.on !== true || !Number.isInteger(total) || total < 4 || total > 12) return;
  const at = Number.isInteger(gift.atStamp) ? gift.atStamp! : Math.round(total / 2);
  return { at: Math.max(2, Math.min(total - 1, at)), text: typeof gift.text === 'string' ? gift.text.trim().slice(0, 40) || 'A small treat' : 'A small treat' };
}

export type BandIcon =
  | { t: 'glyph'; name: string; color: string }
  | { t: 'num'; text: string; color: string }
  | { t: 'initials'; text: string; color: string }
  | { t: 'logo' };
export interface BandSlot {
  n: number; x: number; y: number; r: number; state: 'filled' | 'reward' | 'empty';
  fill: string; fillOpacity: number; stroke: string; strokeWidth: number; dashed: boolean; opacity: number;
  icon: BandIcon;
  gift?: PreviewStampGift;
}
export interface BandModel {
  bg: string; ink: string; brand: string; label: string; n: number; count: number; redeemed: boolean;
  /** 'original' = the prototype's navy wave artwork; otherwise the layered backdrop (pattern or photo). */
  art: { t: 'original'; color: string; design: ProtoDesign } | { t: 'layered'; design: ProtoDesign; brand: string };
  mark: StampSymbol;
  edge: StampEdge;
  slots: BandSlot[];
  visitPack?: boolean;
}

export interface BandInput {
  design: CardDesign;
  n: number;
  count: number;
  shopName: string;
  logoUrl?: string | null;
  redeemed?: boolean;
  /** fullTicketCard: the final slot shows the stamp itself once it is filled. */
  finishWithStamp?: boolean;
  /** Each slot is a visit used, with no different reward slot at the end. */
  visitPack?: boolean;
  endMark?: 'gift' | 'wheel';
  previewGift?: PreviewStampGift;
}

/** Shared stamp positions and state for the web card, designer and reward preview. */
export function bandModel(p: BandInput): BandModel {
  const d = protoDesign(p.design);
  const count = Math.max(1, Math.min(p.visitPack ? 20 : 12, Math.round(p.count)));
  const n = Math.max(0, Math.min(count, Math.round(p.n)));
  const layered = d.mode !== 'legacy';
  const photoBackdrop = layered && d.mode === 'photo';
  const ink = layered ? (photoBackdrop ? '#f3f5ff' : cardTextInk(d.base)) : ORIGINAL_ART.ink;
  const bg = photoBackdrop ? '#111116' : layered ? d.base : ORIGINAL_ART.bg;
  const brand = d.fill;
  const fillInk = cardTextInk(brand);
  const rewardTint = mixHex(bg, brand, .18);
  const cols = Math.ceil(count / 2), gap = Math.min(122, Math.floor(432 / cols)), radius = Math.min(28, Math.round(gap * 0.34));
  const label = p.shopName;
  const symbol = p.design.symbol;
  const slots: BandSlot[] = Array.from({ length: count }, (_, i) => {
    const row = i < cols ? 0 : 1, j = row ? i - cols : i, rowCount = row ? count - cols : cols;
    const x = 240 + (j - (rowCount - 1) / 2) * gap, y = row ? 127 : 57, last = !p.visitPack && i === count - 1, on = i < n;
    const stroke = on ? mixHex(brand, '#000000', .32) : last ? brand : ink;
    const opacity = on || last ? 1 : .48;
    let icon: BandIcon;
    if (on && !last && d.badge !== 'symbol') icon = d.badge === 'logo' && safeImageUrl(p.logoUrl) ? { t: 'logo' } : { t: 'initials', text: cardInitials(label), color: fillInk };
    else if (on || last) icon = { t: 'glyph', name: last && !(on && p.finishWithStamp) ? (p.endMark ?? 'gift') : symbol, color: on ? fillInk : last ? cardTextInk(rewardTint) : ink };
    else icon = { t: 'num', text: String(i + 1), color: ink };
    return {
      n: i + 1, x, y, r: radius, state: on ? 'filled' : last ? 'reward' : 'empty',
      fill: on ? brand : last ? rewardTint : bg, fillOpacity: on || last ? 1 : photoBackdrop ? .82 : .48, stroke, strokeWidth: on ? 1.6 : 1.5, dashed: !on && !last, opacity,
      icon, ...(p.previewGift?.at === i + 1 && !last ? { gift: p.previewGift } : {}),
    };
  });
  return { bg, ink, brand, label, n, count, redeemed: !!p.redeemed, mark: symbol, visitPack: p.visitPack, edge: normaliseStampEdge(p.design.stampEdge), art: layered ? { t: 'layered', design: d, brand } : { t: 'original', color: brand, design: d }, slots };
}

/** Render pressed medallions, quiet numbered wells and a distinct reward slot. No ID-based gradients, so several
 * bands on one page can be compared without one SVG picking up another card's palette. */
export function bandSvg(m: BandModel, opts: { interactive?: boolean; logoUrl?: string | null; idPrefix?: string } = {}): string {
  const { interactive, logoUrl } = opts;
  const gift = m.slots.find((s) => s.gift)?.gift;
  const slot = (s: BandSlot) => {
    const { r } = s;
    const earned = s.state === 'filled';
    const reward = s.state === 'reward';
    const shaped = earned && m.edge !== 'round';
    const shape = shaped ? `<path data-stamp-edge="${m.edge}" d="${stampEdgePath(m.edge, r)}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="1.25" stroke-linejoin="round"/>`
      : `<circle r="${r}" fill="${s.fill}" fill-opacity="${s.fillOpacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" ${s.dashed ? 'stroke-dasharray="3 4"' : ''} stroke-opacity="${s.opacity}"/>`;
    const seal = shaped
      ? `<circle data-stamp-bevel="" r="${r * .73}" fill="none" stroke="${cardTextInk(m.brand)}" stroke-opacity=".62" stroke-width="1.1" pointer-events="none"/>`
      : earned
      ? `<g data-stamp-bevel="" fill="none" pointer-events="none"><circle r="${r - 3.2}" stroke="${cardTextInk(m.brand)}" stroke-opacity=".33" stroke-width="1.85" stroke-dasharray="1 3.4"/><circle r="${r - 6.6}" stroke="${cardTextInk(m.brand)}" stroke-opacity=".55" stroke-width="1"/><path d="M${-r + 4} -5 A${r - 4} ${r - 4} 0 0 1 ${r - 9} ${-r + 9}" stroke="#fff" stroke-opacity=".64" stroke-width="1.25" stroke-linecap="round"/><path d="M${r - 7} 11 A${r - 3} ${r - 3} 0 0 1 ${-r + 7} 11" stroke="#000" stroke-opacity=".31" stroke-width="1.4" stroke-linecap="round"/></g>`
      : reward ? `<circle r="${r - 4.5}" fill="none" stroke="${m.brand}" stroke-opacity=".47" stroke-width="1" stroke-dasharray="2 3"/>` : '';
    const ic = s.icon;
    const glyph = ic.t === 'logo' ? `<image x="-12" y="-12" width="24" height="24" href="${esc(safeImageUrl(logoUrl))}"/>`
      : ic.t === 'initials' ? `<text x="0" y="5" text-anchor="middle" fill="${ic.color}" font-size="13" font-weight="850">${esc(ic.text)}</text>`
      : ic.t === 'glyph' ? `<svg x="-14" y="-14" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${ic.color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${ic.name === 'wheel' ? '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>' : PROTO_SYMBOLS[ic.name as StampSymbol] ?? PROTO_SYMBOLS.custom}</svg>`
      : `<text x="0" y="6" text-anchor="middle" fill="${ic.color}" fill-opacity=".85" font-size="17" font-weight="760">${ic.text}</text>`;
    const giftState = s.gift?.status ?? (earned ? 'reached' : 'upcoming');
    const badge = s.gift ? `<g data-preview-gift-stamp="${s.n}" data-gift-state="${giftState}" transform="translate(${r * .73} ${-r * .73})"><title>${giftState === 'collected' ? 'Gift collected' : 'Gift at stamp ' + s.n}: ${esc(s.gift.text)}</title><circle r="9.5" fill="${m.brand}" stroke="${m.bg}" stroke-width="2"/><svg x="-5.5" y="-5.5" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${cardTextInk(m.brand)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${giftState === 'collected' ? '<path d="m5 12 4 4L19 6"/>' : PROTO_SYMBOLS.gift}</svg></g>` : '';
    const act = interactive ? `role="button" tabindex="0" aria-label="Preview ${s.n} of ${m.count} stamps${s.gift ? ` · Gift: ${esc(s.gift.text)}` : ''}" data-studio-slot="${s.n}" data-hp-id="${esc(opts.idPrefix ?? 'card.preview.slot')}-${s.n}" ` : '';
    return `<g data-slot="${s.n}" data-state="${s.state}" ${act}transform="translate(${s.x} ${s.y})">${shape}${seal}${m.visitPack && earned && r < 21 ? `<g transform="scale(${r / 21})">${glyph}</g>` : glyph}${badge}${interactive ? `<circle r="${s.r + 8}" fill="transparent"/>` : ''}</g>`;
  };
  const art = m.art.t === 'layered'
    ? cardBackdropMarkup(m.art.design, m.art.brand, m.label, m.mark, logoUrl)
    : `<g fill="none" stroke="${m.art.color}" opacity="${ORIGINAL_ART.opacity}" stroke-width="${ORIGINAL_ART.width}">${Array.from({ length: 13 }, (_, i) => `<path d="${wavePath(i)}"/>`).join('')}</g>` + stampWatermark({ ...m.art.design, base: m.bg }, m.label, m.mark, logoUrl);
  return `<svg class="stamp-panel" data-band-finish="pressed" viewBox="0 0 480 185" role="${interactive ? 'group' : 'img'}" aria-label="${m.n} of ${m.count} ${m.visitPack ? 'visits used' : 'stamps'}${m.redeemed ? ', reward redeemed' : ''}${gift ? `, ${gift.status === 'collected' ? 'gift collected' : 'gift at stamp ' + gift.at}: ${esc(gift.text)}` : ''}"><rect width="480" height="185" fill="${m.bg}"/>${art}<path d="M0 .5H480M0 184.5H480" stroke="${m.ink}" opacity=".19" aria-hidden="true"/>${m.slots.map(slot).join('')}</svg>`;
}

/** Convenience: renderStampArt(design, balance) as markup. */
export const renderStampArt = (p: BandInput, opts: { interactive?: boolean; idPrefix?: string } = {}) => bandSvg(bandModel(p), { ...opts, logoUrl: p.logoUrl });

/** The colour the photo backdrop is drawn in on the Wallet hero (the Worker cannot decode the photo). */
export const heroPhotoBase = (d: CardDesign) => lc(photoTone(d.photo) ?? undefined, '#111116');

// ------------------------------------------------------------------------------------------------ card-design.js challengeProgress

export type ChallengeKind = 'weeks' | 'calendar' | 'count' | 'ring' | 'stamps';
export interface ChallengeArt { base: string; accent: string; pattern?: string; design?: ProtoDesign | null; name?: string; mark?: string; branding?: string | null; stampEdge?: StampEdge; startWeekday?: number; statusLine?: string; rewardLabel?: string; previewTiming?: { time: string } | null; pendingCheckIn?: boolean }
/** Prototype challengeProgress, unchanged apart from types (480x185 SVG markup). */
export function challengeProgress(layout: string, length: number, progress: number, art: ChallengeArt, closed: readonly boolean[] = []): string {
  const accent = art.accent, base = art.base, ink = cardTextInk(base), full = progress >= length;
  const edge = normaliseStampEdge(art.stampEdge);
  const kind: ChallengeKind = (['weeks', 'calendar', 'count', 'ring', 'stamps'] as const).includes(layout as ChallengeKind) ? (layout as ChallengeKind) : 'weeks';
  const count = Math.max(0, Math.min(length, progress));
  const waiting = art.pendingCheckIn && count > 0;
  const credited = waiting ? count - 1 : count;
  const windowSize = kind === 'calendar' || kind === 'stamps' ? 30 : kind === 'weeks' ? 35 : length;
  const start = windowSize < length ? Math.min(length - windowSize, Math.floor(count / windowSize) * windowSize) : 0;
  const stop = Math.min(length, start + windowSize);
  const inactive = ink + '32';
  const svgText = (x: number, y: number, n: number, value: string | number, extra = '') => `<text x="${x}" y="${y}" font-size="${n}" ${extra}>${value}</text>`;
  const weekOffset = ((art.startWeekday ?? 0) + start) % WEEKDAYS.length;
  const weekX = (col: number) => 267 + col * 27;
  let artBody = kind === 'weeks' ? WEEKDAYS.map((day, col) =>
    svgText(weekX(col), 29, 13, day[0]!, `data-weekday="${col}" aria-label="${day}" text-anchor="middle" fill-opacity=".85" font-weight="760"`)).join('') : '';
  const left = length - count;
  const toGo = `${left} ${left === 1 ? 'day' : 'days'} to go`;
  const status = art.statusLine?.startsWith('Counts at ') ? `Today c${art.statusLine.slice(1)}` : art.statusLine;
  if (kind === 'weeks') {
    artBody += svgText(25, 45, 13, 'STREAK', `fill="${accent}" letter-spacing="2.1" font-weight="760"`);
    artBody += svgText(23, 89, 49, `${credited}<tspan font-size="21" font-weight="660"> ${credited === 1 ? 'day' : 'days'}</tspan>`, 'font-weight="850"');
    artBody += svgText(25, 114, 15, esc(full ? (status || 'Reward ready') : status || 'Keep your streak going'), 'font-weight="640"');
    if (!full) artBody += svgText(25, 136, 15, esc(toGo), 'font-weight="560" fill-opacity=".85"');
  } else if (kind === 'ring' || kind === 'count') {
    const showTiming = kind === 'ring' && count > 0 && !full && !!art.previewTiming;
    artBody += svgText(25, 40, 13, showTiming ? 'TODAY COUNTS AT' : kind === 'ring' ? 'DAILY PROGRESS' : `${length}-DAY CHALLENGE`, `fill="${showTiming ? accent : ink}" letter-spacing="2.1"`);
    artBody += svgText(23, 91, 47, showTiming ? esc(art.previewTiming!.time) : `Day ${count}`, 'font-weight="850"');
    artBody += svgText(25, 118, 17, showTiming ? 'Sample scan at 6:05 am' : full ? esc(status || 'Reward ready') : (kind === 'count' || waiting) && status?.startsWith('Today counts') ? esc(`${status} · ${toGo}`) : toGo, 'font-weight="560"');
    if (kind === 'count') {
      artBody += svgText(453, 40, 13, `DAY ${length}`, `text-anchor="end" fill="${accent}" font-weight="760" letter-spacing="1.2"`);
      artBody += `<svg x="427" y="46" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${accent}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PROTO_SYMBOLS.gift}</svg>`;
    } else if (art.rewardLabel) {
      // The card details below the image always carry the full reward name.
      const reward = Array.from(art.rewardLabel);
      const short = reward.length > 29 ? reward.slice(0, 28).join('') + '…' : art.rewardLabel;
      artBody += svgText(25, 146, 13, esc(`Day ${length}: ${short}`), `fill="${accent}" font-weight="690"`);
    }
  }
  for (let i = start; i < stop; i++) {
    const j = i - start, off = !!closed[i % 7], done = i < credited && !off, final = i === length - 1, checkInPending = waiting && i === credited && !off, today = i === credited && credited < length && !off;
    const pendingAttr = checkInPending ? ' data-check-in="pending"' : '';
    const tone = done ? accent : off ? ink + '14' : base;
    const stroke = done || today || final ? accent : inactive;
    if (kind === 'ring' || kind === 'count') {
      const a = -Math.PI / 2 + ((i + 0.5) / length) * Math.PI * 2;
      const x = kind === 'ring' ? 379 + 67 * Math.cos(a) : 24 + (j * 432) / length, y = kind === 'ring' ? 88 + 67 * Math.sin(a) : 153;
      const width = kind === 'ring' ? Math.min(14, 330 / length) : Math.max(3, 432 / length - 2);
      artBody += `<rect data-day="${i + 1}"${pendingAttr} width="${width}" height="${kind === 'ring' ? 11 : 16}" rx="1.5" x="${kind === 'ring' ? -width / 2 : 0}" y="${kind === 'ring' ? -5 : 0}" transform="translate(${x} ${y})${kind === 'ring' ? ` rotate(${(a * 180) / Math.PI + 90})` : ''}" fill="${done ? accent : inactive}" stroke="${today ? accent : 'none'}"/>`;
    } else {
      const cols = kind === 'weeks' ? WEEKDAYS.length : 10;
      const slot = kind === 'weeks' ? j + weekOffset : j;
      const col = slot % cols, row = Math.floor(slot / cols);
      const x = kind === 'weeks' ? weekX(col) : 51 + col * 42;
      const y = kind === 'weeks' ? 49 + row * 22 : 43 + row * 44;
      const r = kind === 'weeks' ? 8.5 : 15;
      const shape = kind === 'stamps'
        ? done && !final && edge !== 'round' ? `<path data-stamp-edge="${edge}" d="${stampEdgePath(edge, r)}" stroke-linejoin="round"` : `<circle r="${r}"`
        : `<rect x="${-r}" y="${-r}" width="${r * 2}" height="${r * 2}" rx="4"`;
      const glyphInk = done ? cardTextInk(accent) : ink;
      const stampSymbol = art.mark ?? 'custom';
      const badge = art.design?.badge;
      const custom = kind === 'stamps' && done && !final && badge && badge !== 'symbol'
        ? (badge === 'logo' && safeImageUrl(art.branding) ? `<image x="-11" y="-11" width="22" height="22" href="${esc(safeImageUrl(art.branding))}"/>` : svgText(0, 4, 10, esc(cardInitials(art.name ?? '')), `text-anchor="middle" fill="${glyphInk}" font-weight="830"`)) : '';
      const stamps = custom || (kind === 'stamps' && (done || final) ? `<svg x="-10" y="-10" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${glyphInk}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PROTO_SYMBOLS[(final ? 'gift' : stampSymbol) as StampSymbol] ?? PROTO_SYMBOLS.custom}</svg>` : '');
      artBody += `<g data-day="${i + 1}"${pendingAttr}${kind === 'weeks' ? ` data-weekday-column="${col}"` : ''} transform="translate(${x} ${y})">${shape} fill="${tone}" stroke="${stroke}" stroke-width="${today ? 2 : 1.2}"/>${off && !done ? `<path d="M-${r - 2} ${r - 2} L${r - 2} -${r - 2}" stroke="${inactive}"/>` : ''}` +
        (stamps || (kind === 'weeks' && !final ? '' : svgText(0, 4, kind === 'weeks' ? 10 : 12, final ? '✧' : i + 1, `text-anchor="middle" fill="${done ? cardTextInk(accent) : ink}" font-weight="${done || today ? 800 : 560}"`))) + '</g>';
    }
  }
  if (kind === 'ring') {
    artBody += svgText(379, 90, 28, full && !waiting ? '100%' : String(credited), 'text-anchor="middle" font-weight="830"');
    artBody += svgText(379, 110, 12, full && !waiting ? `${count} / ${length}` : `OF ${length}`, 'text-anchor="middle" font-weight="650" fill-opacity=".85"');
  }
  if (start > 0 || stop < length) artBody += svgText(25, kind === 'weeks' ? 169 : 173, 10, `Days ${start + 1}–${stop} of ${length}`);
  const bd: ProtoDesign = art.design ? { ...art.design, base } : { mode: (MODE_OF[art.pattern ?? 'plain'] ?? 'plain'), base, line: accent, fill: '', same: true, opacity: 12, shade: 22, crop: 50, photo: 'topography', badge: 'symbol', watermark: false };
  const background = cardBackdropMarkup(bd, accent, art.name ?? '', art.mark, art.branding);
  return `<svg class="challenge-art" viewBox="0 0 480 185" role="img" aria-label="Day ${count} of ${length}" data-challenge-layout="${kind}" fill="${ink}" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="185" fill="${base}"/>${background}${artBody}</svg>`;
}

// ------------------------------------------------------------------------------------------------ desk.js studioSampleQR

/** Prototype studioSampleQR: a decorative QR pattern that deliberately carries no QR format or payload. */
export const studioSampleQR = (() => {
  const size = 29, cells: string[] = [];
  const finders = [[0, 0], [22, 0], [0, 22]] as const;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const box = finders.find(([a, b]) => x >= a - 1 && x < a + 8 && y >= b - 1 && y < b + 8);
    let dark: boolean;
    if (box) { const u = x - box[0], v = y - box[1]; dark = u >= 0 && u <= 6 && v >= 0 && v <= 6 && (u === 0 || u === 6 || v === 0 || v === 6 || (u >= 2 && u <= 4 && v >= 2 && v <= 4)); }
    else dark = ((x * 89 + y * 41 + x * y * 23 + (x ^ y) * 11) % 101) < 49;
    if (dark) cells.push(`M${x} ${y}h1v1h-1z`);
  }
  return `<svg aria-hidden="true" viewBox="-2 -2 33 33" shape-rendering="crispEdges"><path fill="#111" d="${cells.join('')}"/></svg>`;
})();

/**
 * The pass title the prototype's Google face shows (desk.js studioFrame: `<name> stamp card`; program-studio.js
 * programmeWallet: `<name> <kind> card`). Design preview only: the real Google pass keeps programTitle()
 * (src/shared/wallet-rules.ts), which follows Google's rule that the program name does not repeat the issuer name.
 */
const KIND_TITLE: Record<string, string> = { stamps: 'stamp', spin: 'spin to win', challenge: 'challenge', points: 'points', levels: 'levels', prepaid: 'prepaid', membership: 'membership', visit_pack: 'visit pack', pack: 'visit pack', coupon: 'coupon' };
export function protoPassTitle(shopName: string, kind = 'stamps', cardName?: string | null): string {
  const own = cardName?.trim(), shop = shopName.trim();
  // a card name that only repeats the shop name (the designer saves that by default) is not a title of its own
  if (own && own.toLowerCase().replace(/\s+/g, ' ') !== shop.toLowerCase().replace(/\s+/g, ' ')) return own;
  return `${shop} ${KIND_TITLE[kind] ?? 'loyalty'} card`;
}
