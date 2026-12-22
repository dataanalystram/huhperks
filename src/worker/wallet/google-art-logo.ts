/**
 * QA 21 Dec 2026 (P0): the shop logo is drawn 22-24 px wide on the 480 px compact Google artwork, about 52 px at the
 * 1032 px output. Uploads can be up to 256 KB and 2048 px, and the SVG repeats the logo once per filled stamp, so resvg
 * decoded and resampled the full-size image up to 12 times per render. The logo is decoded once here (pure JS,
 * png-decode.ts), downscaled to LOGO_SIDE and re-encoded, so resvg only sees a small PNG. Anything that is not a PNG
 * we can read passes through unchanged (uploads are converted to PNG in the browser).
 */
import { decodePng } from './png-decode';

export const LOGO_SIDE = 128;

/** Area-average downscale so the longer side is at most `side` (never upscales). Premultiplied, so edges keep colour. */
export function shrinkRgba(src: { w: number; h: number; rgba: Uint8Array }, side = LOGO_SIDE): { w: number; h: number; rgba: Uint8Array } {
  const scale = Math.min(1, side / Math.max(src.w, src.h));
  if (scale === 1) return src;
  const w = Math.max(1, Math.round(src.w * scale)), h = Math.max(1, Math.round(src.h * scale));
  const out = new Uint8Array(w * h * 4);
  const fx = src.w / w, fy = src.h / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * src.w + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const al = src.rgba[i + 3]!;
          r += src.rgba[i]! * al; g += src.rgba[i + 1]! * al; b += src.rgba[i + 2]! * al; a += al; n++;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
      out[o + 3] = Math.round(a / n);
    }
  }
  return { w, h, rgba: out };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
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
  const res = new Response(new Blob([raw as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate')));
  return new Uint8Array(await res.arrayBuffer());
}

/** 8-bit RGBA PNG, filter 0 on every row. */
export async function encodeRgbaPng(img: { w: number; h: number; rgba: Uint8Array }): Promise<Uint8Array> {
  const { w, h, rgba } = img;
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** A logo ready to embed: small or unreadable input unchanged, larger PNGs shrunk to LOGO_SIDE. */
export async function smallLogo(asset: { bytes: Uint8Array; mime: string }, side = LOGO_SIDE): Promise<{ bytes: Uint8Array; mime: string }> {
  if (asset.mime !== 'image/png') return asset;
  const bmp = await decodePng(asset.bytes).catch(() => null);
  if (!bmp || Math.max(bmp.w, bmp.h) <= side) return asset;
  return { bytes: await encodeRgbaPng(shrinkRgba(bmp, side)), mime: 'image/png' };
}
