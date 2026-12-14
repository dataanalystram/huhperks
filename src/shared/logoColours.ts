/**
 * "Suggest colours from your logo" (v3.2): the logo's dominant colours, turned into card + stamp pairs that read well
 * together. Pure maths on RGBA pixels (the browser draws the logo into a small canvas and passes its pixels here), so
 * it is unit-tested without a DOM. Nothing is hardcoded per logo: colours come only from the pixels.
 */

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const lum = (h: string) => { const [r, g, b] = h.slice(1).match(/../g)!.map((x) => parseInt(x, 16)); return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!); };
/** WCAG contrast ratio of two #RRGGBB colours (1..21). */
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

/**
 * Dominant colours of an RGBA pixel buffer, most common first. Transparent pixels are ignored; similar shades share a
 * bucket (4 bits a channel) and the bucket's average colour is returned. Buckets under `minShare` of the opaque
 * pixels are dropped (anti-aliasing noise).
 */
export function dominantColours(px: ArrayLike<number>, max = 5, minShare = 0.02): string[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let opaque = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3]! < 128) continue;
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
    opaque++;
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(k, e);
  }
  if (!opaque) return [];
  const out: string[] = [];
  for (const e of [...buckets.values()].sort((a, b) => b.n - a.n)) {
    if (e.n / opaque < minShare) break;
    const c = hex(e.r / e.n, e.g / e.n, e.b / e.n);
    // merge near-duplicates that landed in neighbouring buckets
    if (out.some((o) => contrast(o, c) < 1.15 && Math.abs(lum(o) - lum(c)) < 0.03)) continue;
    out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Card + stamp pairs from the logo's colours. The card is a logo colour; the stamp is the logo colour with the best
 * contrast against it (at least 3:1, the WCAG non-text minimum), or the card's own ink (near black / white) when no
 * logo colour stands out enough. A logo that is only white or only black still gets one pair.
 */
export function logoPairs(colours: string[], max = 3): { card: string; stamp: string }[] {
  const pairs: { card: string; stamp: string }[] = [];
  for (const card of colours) {
    const others = colours.filter((c) => c !== card).sort((a, b) => contrast(card, b) - contrast(card, a));
    const best = others.find((c) => contrast(card, c) >= 3);
    const stamp = best ?? (lum(card) > 0.179 ? '#111111' : '#F6F4EE');
    if (contrast(card, stamp) < 3) continue;
    if (pairs.some((p) => p.card === card && p.stamp === stamp)) continue;
    pairs.push({ card, stamp });
    if (pairs.length >= max) break;
  }
  return pairs;
}
