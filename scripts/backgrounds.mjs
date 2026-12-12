// Re-encodes the designer background photos listed in src/themes/backgrounds.json from HuhPerks' own background pack
// (chatgpt/dist/assets/card-backgrounds on main) into:
//   public/brand/bg/<id>.webp            card background (760 px wide, WebP q58)
//   public/brand/wallet/hero-<id>.jpg    Google Wallet hero banner (1032x336, JPEG q50; Google takes PNG/JPEG only)
// and refreshes each row's `tone` (average colour). Needs ImageMagick and git. Run: node scripts/backgrounds.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TABLE = 'src/themes/backgrounds.json';
const ref = process.env.BG_REF ?? 'origin/main';
const data = JSON.parse(readFileSync(TABLE, 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'bg-'));
for (const p of data.photos) {
  const src = join(tmp, `${p.id}.webp`);
  writeFileSync(src, execFileSync('git', ['show', `${ref}:${p.source}`]));
  execFileSync('magick', [src, '-resize', '760x>', '-strip', '-quality', '58', '-define', 'webp:method=6', `public/brand/bg/${p.id}.webp`]);
  execFileSync('magick', [src, '-resize', '1032x336^', '-gravity', 'center', '-extent', '1032x336', '-strip', '-quality', '50', '-sampling-factor', '4:2:0', `public/brand/wallet/hero-${p.id}.jpg`]);
  p.tone = '#' + execFileSync('magick', [src, '-scale', '1x1!', '-format', '%[hex:p{0,0}]', 'info:']).toString().trim().slice(0, 6).toUpperCase();
}
writeFileSync(TABLE, JSON.stringify(data, null, 2) + '\n');
console.log('backgrounds:', data.photos.length);
