// Builds the public images Google Wallet fetches for passes (Google needs PNG/JPEG at a public https URL):
//   public/brand/wallet/logo-<symbol>.png  660x660 program logo per stamp symbol (used when a shop has no logo)
// Uses ImageMagick (`magick`) when available for optimisation, and needs Playwright's Chromium (CHROMIUM_PATH in the sandbox). Run: node scripts/wallet-art.mjs
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('src/web/app/pass.tsx', 'utf8');
const block = src.slice(src.indexOf('export const SYMBOLS'), src.indexOf('export const SYMBOL_LABEL'));
// every stamp symbol in SYMBOLS except the spin-wheel glyph (kept in step with STAMP_SYMBOLS by tests/unit/hero-gen.test.ts)
const names = [...block.matchAll(/\n  ([a-z]+): /g)].map((m) => m[1]).filter((n) => n !== 'wheel');
const only = process.env.ONLY?.split(',');
const out = 'public/brand/wallet';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 660, height: 660 } });
for (const n of names.filter((x) => !only || only.includes(x))) {
  const m = new RegExp(`\\n  ${n}: (<>.*?</>|<[a-z]+ .*?/>),`).exec(block);
  if (!m) throw new Error(`symbol ${n} not found`);
  const inner = m[1].replace(/^<>|<\/>$/g, '').replace(/([a-z])([A-Z])/g, '$1-$2');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 40 40" width="660" height="660"><rect x="-8" y="-8" width="40" height="40" fill="#ffffff"/><g fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: `${out}/logo-${n}.png`, clip: { x: 0, y: 0, width: 660, height: 660 } });
  try { execFileSync('magick', [`${out}/logo-${n}.png`, '-strip', '-colors', '64', '-define', 'png:compression-level=9', `${out}/logo-${n}.png`]); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}
await browser.close();
// Photo hero banners (hero-<photo>.jpg) are made by scripts/backgrounds.mjs from the src/themes/backgrounds.json table.
console.log('wallet art written to', out);
