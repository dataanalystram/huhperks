/**
 * Minimal PNG reader for the "Your logo" stamp face on the generated Wallet hero (design pass 1, P5). The Worker has no
 * image decoder, and logos are only ever drawn small, so this reads the common, non-interlaced PNGs (greyscale, RGB,
 * palette, grey+alpha, RGBA; 8-bit, palettes also 1/2/4-bit) and refuses everything else (the hero then shows the
 * stamp symbol). Uploads are converted to PNG in the browser (cardState.uploadLogo), so new logos always qualify.
 */
import type { LogoBitmap } from './hero-gen';

const MAX_SIDE = 2048;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const res = new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds));
  return new Uint8Array(await res.arrayBuffer());
}

export async function decodePng(b: Uint8Array): Promise<LogoBitmap | null> {
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 33 || SIG.some((v, i) => b[i] !== v)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let w = 0, h = 0, depth = 0, ctype = 0, interlace = 0;
  let pal: Uint8Array | null = null, trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let o = 8; o + 8 <= b.length; ) {
    const len = dv.getUint32(o), type = String.fromCharCode(b[o + 4]!, b[o + 5]!, b[o + 6]!, b[o + 7]!);
    if (o + 12 + len > b.length) return null;
    const d = b.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = dv.getUint32(o + 8); h = dv.getUint32(o + 12); depth = d[8]!; ctype = d[9]!; interlace = d[12]!; }
    else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (!w || !h || w > MAX_SIDE || h > MAX_SIDE || interlace !== 0) return null;
  const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype];
  if (!ch || (ctype === 3 ? ![1, 2, 4, 8].includes(depth) || !pal : depth !== 8)) return null;
  const bpp = Math.max(1, (ch * depth) >> 3), stride = Math.ceil((w * ch * depth) / 8);
  const all = new Uint8Array(idat.reduce((a, x) => a + x.length, 0));
  let k = 0;
  for (const x of idat) { all.set(x, k); k += x.length; }
  const raw = await inflate(all);
  if (raw.length < h * (stride + 1)) return null;
  const cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!, row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0, up = prev[i]!, c = i >= bpp ? prev[i - bpp]! : 0;
      let v = row[i]!;
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      else if (f !== 0) return null;
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ctype === 3) {
        const per = 8 / depth, byte = cur[Math.floor(x / per)]!, shift = 8 - depth * ((x % per) + 1), idx = (byte >> shift) & ((1 << depth) - 1);
        rgba[o] = pal![idx * 3] ?? 0; rgba[o + 1] = pal![idx * 3 + 1] ?? 0; rgba[o + 2] = pal![idx * 3 + 2] ?? 0; rgba[o + 3] = trns && idx < trns.length ? trns[idx]! : 255;
      } else {
        const i = x * ch;
        const g = cur[i]!;
        if (ctype === 0) { rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = 255; }
        else if (ctype === 4) { rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = cur[i + 1]!; }
        else { rgba[o] = g; rgba[o + 1] = cur[i + 1]!; rgba[o + 2] = cur[i + 2]!; rgba[o + 3] = ctype === 6 ? cur[i + 3]! : 255; }
      }
    }
    prev.set(cur);
  }
  return { w, h, rgba };
}
