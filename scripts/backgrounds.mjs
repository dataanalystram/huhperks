// Re-encodes every designer background photo listed in src/themes/backgrounds.json (the prototype's gallery on main:
// chatgpt/dist/assets/card-backgrounds, the extra studio assets and the background-pack collections) into:
//   public/brand/bg/<id>.webp            card background, cropped to the card's 1032x352 shape, 760 px wide, WebP q58
//   public/brand/bg/thumb/<id>.webp      designer thumbnail (240 px, lazy-loaded)
//   public/brand/wallet/hero-<id>.jpg    Google Wallet hero banner (1032x336, JPEG q50; Google takes PNG/JPEG only)
// and refreshes each row's `tone` (average colour). Needs ImageMagick and git. Run: node scripts/backgrounds.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const TABLE = 'src/themes/backgrounds.json';
const ref = process.env.BG_REF ?? 'origin/main';
const data = JSON.parse(readFileSync(TABLE, 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'bg-'));
mkdirSync('public/brand/bg/thumb', { recursive: true });
for (const p of data.photos) {
  const src = join(tmp, `${p.id}${extname(p.source)}`);
  writeFileSync(src, execFileSync('git', ['show', `${ref}:${p.source}`], { maxBuffer: 64 * 1024 * 1024 }));
  const card = join(tmp, `${p.id}-card.png`);
  execFileSync('magick', [src, '-resize', '1032x352^', '-gravity', 'center', '-extent', '1032x352', card]);
  execFileSync('magick', [card, '-resize', '760x', '-strip', '-quality', '58', '-define', 'webp:method=6', `public/brand/bg/${p.id}.webp`]);
  execFileSync('magick', [card, '-resize', '240x', '-strip', '-quality', '50', '-define', 'webp:method=6', `public/brand/bg/thumb/${p.id}.webp`]);
  execFileSync('magick', [src, '-resize', '1032x336^', '-gravity', 'center', '-extent', '1032x336', '-strip', '-quality', '50', '-sampling-factor', '4:2:0', `public/brand/wallet/hero-${p.id}.jpg`]);
  p.tone = '#' + execFileSync('magick', [card, '-scale', '1x1!', '-format', '%[hex:p{0,0}]', 'info:']).toString().trim().slice(0, 6).toUpperCase();
}
writeFileSync(TABLE, JSON.stringify(data, null, 2) + '\n');
console.log('backgrounds:', data.photos.length);
