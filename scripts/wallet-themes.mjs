// Pre-renders the Google Wallet stamp artwork (hero strips + class badge) with the SHARED Card Studio renderer in
// chatgpt/wallet-layering (brought over from main, unchanged). Nothing here draws stamps itself: the strips come from
// `stampStrip()` / `coffeeBadge()` for the reference coffee theme and from the same `renderStampArt()` that
// render.mjs wraps for any other theme. Output:
//   public/brand/wallet/themes/<id>-<hash8>/huhperks-rings-NN.png   one 1032x812 hero per balance 0..N
//   public/brand/wallet/themes/<id>-<hash8>/badge.png               660x660 class badge
//   src/worker/wallet/themes.generated.ts                           manifest the Worker matches programs against
// The folder hash makes every URL versioned and immutable (Google caches images by URL).
// Needs Playwright's Chromium (CHROMIUM_PATH + LD_LIBRARY_PATH in the sandbox) and ImageMagick. Run:
//   node scripts/wallet-themes.mjs
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { chromium } from '@playwright/test';
import { stampStrip, coffeeBadge } from '../chatgpt/wallet-layering/render.mjs';

// Same loading as render.mjs (trusted repo source only, no DOM/network/customer data), so other themes use the
// identical renderStampArt(). Checked below: for the coffee theme this produces byte-identical SVG to stampStrip().
const studio = (n) => readFileSync(join('chatgpt', 'dist', n), 'utf8');
const app = studio('app.js');
const ctx = vm.createContext({ esc: (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) });
vm.runInContext(studio('card-design.js') + '\n' + app.slice(app.indexOf('const stampSymbols='), app.indexOf('function previewHTML(')), ctx);
const wrap = (svg) => svg.replace('<svg class="stamp-panel"', '<svg xmlns="http://www.w3.org/2000/svg" width="1032" height="352" preserveAspectRatio="xMidYMid slice" font-family="DejaVu Sans, sans-serif"');
const coffeeDesign = { mode: 'rings', base: '#191918', line: '#efe6cf', fill: '#d5ff39', same: false, opacity: 13, badge: 'symbol' };
for (let n = 0; n <= 9; n++) {
  const mine = wrap(ctx.renderStampArt({ id: 'cafe' }, '#d5ff39', 'arcade', n, 9, false, undefined, coffeeDesign, 'Flat Out Coffee'));
  if (mine !== stampStrip(n)) throw new Error('shared renderer drifted from render.mjs; update this script');
}

/**
 * Google's hero guidance (brand-guidelines#hero-images): PNG, 1032x812 (about 5:4), padding top and bottom, and no text
 * in the image (it would not be localised). The renderer draws a 480x185 panel; we keep its drawing and only widen the
 * viewBox to 5:4 around the stamps (extending the same background colour, under the same ring linework) and drop the
 * slot numerals of empty slots. The count lives in loyaltyPoints ("2/9"), which Google renders and localises.
 */
const HERO = { w: 1032, h: 812, viewBox: '20 -81 440 346' };
function heroSvg(strip, base) {
  const noText = strip.replace(/<text\b[^>]*>[^<]*<\/text>/g, '');
  if (/<text\b/.test(noText)) throw new Error('hero still has text');
  return noText
    .replace('width="1032" height="352"', `width="${HERO.w}" height="${HERO.h}"`)
    .replace('viewBox="0 0 480 185"', `viewBox="${HERO.viewBox}"`)
    .replace(/(<svg[^>]*>)/, `$1<rect x="20" y="-81" width="440" height="346" fill="${base}"/>`);
}

const hex = (h) => h.slice(1).match(/../g).map((x) => parseInt(x, 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const ink = (h) => (hex(h).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0) > 0.179 ? '#17180f' : '#ffffff');

/** Badge for a non-reference theme: the reference coffee badge with its colours and glyph swapped. */
function badgeFor(t) {
  const glyph = vm.runInContext(`stampSymbols[${JSON.stringify(t.template)}]`, ctx);
  const cup = vm.runInContext('stampSymbols.cafe', ctx);
  return coffeeBadge()
    .replaceAll('#191918', t.base)
    .replace('#efffa2', mix(t.fill, '#ffffff', 0.45))
    .replace('stop-color="#d5ff39"', `stop-color="${t.fill}"`)
    .replace('#a8d134', mix(t.fill, '#000000', 0.2))
    .replace('#17180f', ink(t.fill))
    .replace(cup, glyph);
}

// match = the program's own design (src/shared/schemas/design.ts, colours upper-case as the schema stores them).
const THEMES = [
  {
    id: 'coffee-rings',
    label: 'Arcade Rings coffee (reference artwork from chatgpt/wallet-layering)',
    match: { kind: 'stamps', symbol: 'cup', stamps: 9, cardColor: '#191918', stampColor: '#D5FF39' },
    unit: 'coffee stamps',
    base: '#191918',
    strip: (n) => stampStrip(n),
    badge: () => coffeeBadge(),
  },
  {
    id: 'barber-navy-8',
    label: 'Arcade Rings barber, Navy preset, 8 stamps (staging test shop)',
    match: { kind: 'stamps', symbol: 'scissors', stamps: 8, cardColor: '#1B2A41', stampColor: '#E9B44C' },
    unit: 'stamps',
    template: 'barber', base: '#1b2a41', fill: '#e9b44c',
    strip(n) {
      const d = { mode: 'rings', base: this.base, line: '#efe6cf', fill: this.fill, same: false, opacity: 13, badge: 'symbol' };
      return wrap(ctx.renderStampArt({ id: 'barber' }, this.fill, 'arcade', n, this.match.stamps, false, undefined, d, 'HuhPerks'));
    },
    badge() {
      return badgeFor(this);
    },
  },
];

const root = 'public/brand/wallet/themes';
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1032, height: 812 }, deviceScaleFactor: 1 });
async function png(svg, w, h, out) {
  await page.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`);
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: w, height: h } });
  execFileSync('magick', [out, '-strip', '-colors', '128', '-define', 'png:compression-level=9', out]);
}
const manifest = [];
for (const t of THEMES) {
  const tmp = join(root, `${t.id}-tmp`);
  mkdirSync(tmp, { recursive: true });
  for (let n = 0; n <= t.match.stamps; n++) await png(heroSvg(t.strip(n), t.base), HERO.w, HERO.h, join(tmp, `huhperks-rings-${String(n).padStart(2, '0')}.png`));
  await png(t.badge(), 660, 660, join(tmp, 'badge.png'));
  const h = createHash('sha256');
  const files = readdirSync(tmp).sort();
  for (const f of files) h.update(f).update(readFileSync(join(tmp, f)));
  const version = h.digest('hex').slice(0, 8);
  const dir = `${t.id}-${version}`;
  execFileSync('mv', [tmp, join(root, dir)]);
  manifest.push({ id: t.id, label: t.label, path: `/brand/wallet/themes/${dir}`, unit: t.unit, match: t.match });
  console.log(`${dir}: ${files.length} files`);
}
await browser.close();
writeFileSync(
  'src/worker/wallet/themes.generated.ts',
  `// @generated by scripts/wallet-themes.mjs from chatgpt/wallet-layering — do not edit by hand.\n` +
    `import type { WalletTheme } from './artwork';\n\nexport const THEMES: WalletTheme[] = ${JSON.stringify(manifest, null, 2)};\n`,
);
console.log('wrote', manifest.length, 'themes');
