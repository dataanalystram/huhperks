// Photo plates for the v5 Google Wallet hero (roadmap3, 21 Dec 2026). The editor preview draws the card's photo
// (public/brand/bg/<id>.webp) behind the stamps with preserveAspectRatio "slice" in the 480x185 band; the Worker cannot
// decode WebP or JPEG, so each photo is pre-scaled here to the band's height in hero pixels (185 x 1032/480 = 398 px)
// and saved as a 40-colour PNG the Worker's png-decode reads:
//   public/brand/wallet/plate/<id>.png      1167 x 398 (the photo's own 760:259 shape), indexed colour
// The Worker picks the crop (left / centre / right) and the tint itself, so one plate serves every design.
// Needs sharp (a dev dependency). Run after scripts/backgrounds.mjs: node scripts/wallet-plates.mjs
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { PLATE_H, PLATE_W } from './lib/plate-size.mjs';

const data = JSON.parse(readFileSync('src/themes/backgrounds.json', 'utf8'));
mkdirSync('public/brand/wallet/plate', { recursive: true });
let bytes = 0;
for (const p of data.photos) {
  const out = `public/brand/wallet/plate/${p.id}.png`;
  await sharp(`public/brand/bg/${p.id}.webp`).resize(PLATE_W, PLATE_H, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha()
    .png({ palette: true, colours: 40, dither: 0.6, compressionLevel: 9, effort: 10 }).toFile(out);
  bytes += statSync(out).size;
}
console.log(`plates: ${data.photos.length}, ${(bytes / 1024).toFixed(0)} KiB`);
