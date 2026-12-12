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
 * Google's hero guidance (brand-guidelines#hero-images): PNG, 1032x812 (about 5:4), 20dp padding top and bottom, and no
 * text in the image (it would not be localised). The renderer draws a 480x185 strip with the slots in a grid, Arcade
 * Rings linework centred off to the right and a thin divider line near the bottom. For the hero we keep the renderer's
 * own slot drawings (every <g data-slot>, unchanged apart from dropping the slot numerals) and re-compose them:
 *   - the grid is scaled up and centred in 1032x812 (HERO.side px clear left/right, >= HERO.minPad px top/bottom),
 *   - the same ring linework (same stroke, opacity, 19-ring progression) is drawn centred on the grid, not off to one
 *     side, so the eye reads the grid as centred,
 *   - the divider line is not drawn (it read as a stray line across the pass),
 *   - the full card (n = N) adds a soft halo and eight short rays behind the reward slot: the reward-ready state.
 * The count lives in loyaltyPoints ("2/9"), which Google renders and localises.
 */
const HERO = { w: 1032, h: 812, side: 72, minPad: 180 };
const SLOT_R = 28; // renderer slot radius (circle r="28")
const slotsOf = (strip) => strip.match(/<g data-slot="\d+"[^>]*>[\s\S]*?<\/g>/g) ?? [];
const centreOf = (g) => g.match(/translate\(([-\d.]+) ([-\d.]+)\)/).slice(1, 3).map(Number);
function layout(strip) {
  const cs = slotsOf(strip).map(centreOf);
  const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
  const box = { x0: Math.min(...xs) - SLOT_R - 2, x1: Math.max(...xs) + SLOT_R + 2, y0: Math.min(...ys) - SLOT_R - 2, y1: Math.max(...ys) + SLOT_R + 2 };
  const s = Math.min((HERO.w - 2 * HERO.side) / (box.x1 - box.x0), (HERO.h - 2 * HERO.minPad) / (box.y1 - box.y0));
  return { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, s, last: cs[cs.length - 1], centres: cs };
}
const rings = (cx, cy, line) =>
  `<g fill="none" stroke="${line}" stroke-width="1.25" opacity="0.13">${Array.from({ length: 19 }, (_, i) => `<ellipse cx="${cx}" cy="${cy}" rx="${13 + i * 19}" ry="${11 + i * 16}"/>`).join('')}</g>`;
/** Halo + rays behind the reward slot; t = 0..1 (fade/grow in, used by the motion test). */
function halo([x, y], fill, t = 1) {
  if (t <= 0) return '';
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const r0 = SLOT_R + 9, r1 = SLOT_R + 9 + 11 * t;
    return `<line x1="${(x + Math.cos(a) * r0).toFixed(2)}" y1="${(y + Math.sin(a) * r0).toFixed(2)}" x2="${(x + Math.cos(a) * r1).toFixed(2)}" y2="${(y + Math.sin(a) * r1).toFixed(2)}"/>`;
  }).join('');
  return `<defs><radialGradient id="hp-halo"><stop offset="0" stop-color="${fill}" stop-opacity="${(0.55 * t).toFixed(3)}"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></radialGradient></defs>` +
    `<circle cx="${x}" cy="${y}" r="${(SLOT_R * 2.1).toFixed(2)}" fill="url(#hp-halo)"/>` +
    `<g stroke="${fill}" stroke-width="3" stroke-linecap="round" opacity="${(0.85 * t).toFixed(3)}">${rays}</g>`;
}
/**
 * One hero frame. `strip` = renderer output for the balance shown. Options (used only by the motion test frames):
 * pop = scale of the last slot (taken from `popStrip`), haloT = halo strength, shine = x of the light band (0..1).
 */
function heroSvg(strip, t, full, o = {}) {
  const L = layout(strip);
  let slots = slotsOf(strip).map((g) => g.replace(/<text\b[^>]*>[^<]*<\/text>/g, ''));
  if (o.popStrip) {
    const lastNew = slotsOf(o.popStrip).at(-1).replace(/<text\b[^>]*>[^<]*<\/text>/g, '');
    const [x, y] = L.last;
    const sc = o.pop ?? 1;
    slots = slots.slice(0, -1);
    if (sc > 0) slots.push(`<g transform="translate(${x} ${y}) scale(${sc}) translate(${-x} ${-y})" opacity="${Math.min(1, sc * 1.4).toFixed(3)}">${lastNew}</g>`);
  }
  const body = slots.join('');
  if (/<text\b/.test(body)) throw new Error('hero still has text');
  const haloT = o.haloT ?? (full ? 1 : 0);
  let shine = '';
  if (o.shine != null) {
    const clip = L.centres.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${SLOT_R}"/>`).join('');
    const x = (L.cx - 300) + o.shine * 600;
    shine = `<defs><clipPath id="hp-clip">${clip}</clipPath><linearGradient id="hp-shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
      `<g clip-path="url(#hp-clip)"><rect x="${x - 40}" y="${L.cy - 200}" width="80" height="400" fill="url(#hp-shine)" transform="rotate(20 ${x} ${L.cy})"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${HERO.w}" height="${HERO.h}" viewBox="0 0 ${HERO.w} ${HERO.h}">` +
    `<rect width="${HERO.w}" height="${HERO.h}" fill="${t.base}"/>` +
    `<g transform="translate(${HERO.w / 2} ${HERO.h / 2}) scale(${L.s.toFixed(4)}) translate(${-L.cx} ${-L.cy})">` +
    rings(L.cx, L.cy, t.line ?? '#efe6cf') + halo(L.last, t.fill, haloT) + body + shine + `</g></svg>`;
}

/**
 * Animated reward-ready hero, a DEVICE TEST ONLY (Google documents PNG as preferred and says nothing about animation;
 * see docs/GOOGLE-WALLET-SETUP.md section 9). Frames: the card one stamp short (hold), the last stamp pops in with the
 * halo, a light band sweeps across the stamps, then it holds on a frame identical to the static full-card PNG.
 * Returns [{ svg, delayCs }]. Loops forever (GIF loop 0).
 */
function motionFrames(t) {
  const N = t.match.stamps;
  const before = t.strip(N - 1), full = t.strip(N);
  const f = [{ svg: heroSvg(before, t, false), delayCs: 60 }];
  const pops = [0.35, 0.7, 1.08, 1.16, 1.06, 1];
  pops.forEach((p, i) => f.push({ svg: heroSvg(before, t, false, { popStrip: full, pop: p, haloT: (i + 1) / pops.length }), delayCs: 5 }));
  for (let i = 0; i <= 6; i++) f.push({ svg: heroSvg(full, t, true, { shine: i / 6 }), delayCs: 7 });
  f.push({ svg: heroSvg(full, t, true), delayCs: 260 });
  return f;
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
    base: '#191918', fill: '#d5ff39', line: '#efe6cf',
    strip: (n) => stampStrip(n),
    badge: () => coffeeBadge(),
  },
  {
    id: 'barber-navy-8',
    label: 'Arcade Rings barber, Navy preset, 8 stamps (staging test shop)',
    match: { kind: 'stamps', symbol: 'scissors', stamps: 8, cardColor: '#1B2A41', stampColor: '#E9B44C' },
    unit: 'stamps',
    motionTest: true, // the staging test shop's theme carries the animated reward-ready GIF for the device test
    template: 'barber', base: '#1b2a41', fill: '#e9b44c', line: '#efe6cf',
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
const MOTION_FILE = 'huhperks-full-motion.gif';
for (const t of THEMES) {
  const tmp = join(root, `${t.id}-tmp`);
  mkdirSync(tmp, { recursive: true });
  for (let n = 0; n <= t.match.stamps; n++) await png(heroSvg(t.strip(n), t, n === t.match.stamps), HERO.w, HERO.h, join(tmp, `huhperks-rings-${String(n).padStart(2, '0')}.png`));
  await png(t.badge(), 660, 660, join(tmp, 'badge.png'));
  // Motion test GIF (reward-ready), only for themes flagged `motionTest` (bundle size: GIFs barely compress). Frames are
  // rendered with the same heroSvg; the last frame equals the full-card PNG.
  if (t.motionTest) {
  const fdir = join(root, `${t.id}-frames`);
  mkdirSync(fdir, { recursive: true });
  const frames = motionFrames(t);
  const args = ['-loop', '0'];
  for (let i = 0; i < frames.length; i++) {
    const out = join(fdir, `f${String(i).padStart(2, '0')}.png`);
    await page.setContent(`<html><body style="margin:0;background:#000">${frames[i].svg}</body></html>`);
    await page.screenshot({ path: out, clip: { x: 0, y: 0, width: HERO.w, height: HERO.h } });
    args.push('-delay', String(frames[i].delayCs), out);
  }
  const gif = join(tmp, MOTION_FILE);
  execFileSync('magick', [...args, '-dither', 'None', '-colors', '64', '-layers', 'Optimize', gif]);
  // Second pass: one coalesced sequence, then frame differencing + transparency (about 3x smaller, same frames/timing).
  execFileSync('magick', [gif, '-coalesce', '+dither', '-layers', 'OptimizePlus', '-layers', 'OptimizeTransparency', '-loop', '0', gif]);
  rmSync(fdir, { recursive: true, force: true });
  }
  // Centring check on the full card WITHOUT the reward halo (the halo deliberately reaches past the last slot): the
  // bounding box of stamp-colour pixels must sit in the middle of 1032x812 (within 6 px) with at least 60 px (20dp at
  // 3x) clear above and below. Fails the build otherwise. The check image is not shipped.
  const full = join(root, `${t.id}-centre-check.png`);
  await png(heroSvg(t.strip(t.match.stamps), t, false), HERO.w, HERO.h, full);
  const geo = execFileSync('magick', [full, '-alpha', 'off', '-fuzz', '12%', '-fill', 'white', '-opaque', t.fill, '-fill', 'black', '+opaque', 'white', '-trim', '-format', '%w %h %X %Y', 'info:']).toString().trim().split(' ').map((v) => parseInt(v, 10));
  const [bw, bh, bx, by] = geo;
  const dx = Math.abs(bx + bw / 2 - HERO.w / 2), dy = Math.abs(by + bh / 2 - HERO.h / 2);
  if (dx > 6 || dy > 6 || by < 60 || HERO.h - (by + bh) < 60) throw new Error(`${t.id}: stamps not centred (box ${bw}x${bh}+${bx}+${by})`);
  rmSync(full);
  console.log(`${t.id}: stamp box ${bw}x${bh}+${bx}+${by}, off-centre ${dx.toFixed(1)}/${dy.toFixed(1)} px`);
  const h = createHash('sha256');
  const files = readdirSync(tmp).sort();
  for (const f of files) h.update(f).update(readFileSync(join(tmp, f)));
  const version = h.digest('hex').slice(0, 8);
  const dir = `${t.id}-${version}`;
  execFileSync('mv', [tmp, join(root, dir)]);
  const motionBytes = t.motionTest ? readFileSync(join(root, dir, MOTION_FILE)).length : 0;
  if (motionBytes > 1_000_000) throw new Error(`${dir}/${MOTION_FILE} is ${motionBytes} bytes (> 1 MB)`);
  manifest.push({ id: t.id, label: t.label, path: `/brand/wallet/themes/${dir}`, unit: t.unit, match: t.match, ...(t.motionTest ? { motion: MOTION_FILE } : {}) });
  console.log(`${dir}: ${files.length} files${t.motionTest ? `, motion GIF ${motionBytes} bytes` : ''}`);
}
await browser.close();
writeFileSync(
  'src/worker/wallet/themes.generated.ts',
  `// @generated by scripts/wallet-themes.mjs from chatgpt/wallet-layering — do not edit by hand.\n` +
    `import type { WalletTheme } from './artwork';\n\nexport const THEMES: WalletTheme[] = ${JSON.stringify(manifest, null, 2)};\n`,
);
console.log('wrote', manifest.length, 'themes');
// Saved passes keep the URL they were last PATCHed with. Record every published folder (never pruned) and refuse to
// drop a theme id that saved passes may still point at: the Worker serves its current artwork for older folders.
const HISTORY = 'src/worker/wallet/theme-history.json';
const hist = JSON.parse(readFileSync(HISTORY, 'utf8'));
for (const t of manifest) { const f = t.path.split('/').pop(); if (!hist.folders.includes(f)) hist.folders.push(f); }
const ids = new Set(manifest.map((t) => t.id));
const lost = hist.folders.filter((f) => !ids.has(f.replace(/-[0-9a-f]{8}$/, '')));
if (lost.length) throw new Error(`theme removed but saved passes may use it: ${lost.join(', ')} (keep the theme id)`);
writeFileSync(HISTORY, JSON.stringify(hist, null, 2) + '\n');
console.log('theme history:', hist.folders.length, 'folders');
