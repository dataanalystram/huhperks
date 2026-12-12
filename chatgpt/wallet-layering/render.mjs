import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = fileURLToPath(new URL('.', import.meta.url));
const readStudio = (name) => readFileSync(join(here, '..', 'dist', name), 'utf8');
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
);

// Load only the two artwork sections of this repo's trusted Card Studio source.
// No DOM, network, secrets, or customer data. Do not feed it untrusted code.
const app = readStudio('app.js');
const start = app.indexOf('const stampSymbols=');
const end = app.indexOf('function previewHTML(');
if (start < 0 || end <= start) throw new Error('Card Studio renderer moved; update the export.');
const ctx = vm.createContext({ esc: escapeHtml });
vm.runInContext(readStudio('card-design.js') + '\n' + app.slice(start, end), ctx);

const total = 9;
const brand = '#d5ff39';
const design = { mode: 'rings', base: '#191918', line: '#efe6cf', fill: brand,
  same: false, opacity: 13, badge: 'symbol' };

export function stampStrip(earned) {
  if (!Number.isInteger(earned) || earned < 0 || earned > total) {
    throw new RangeError('Earned stamps must be an integer from 0 to 9.');
  }
  const svg = ctx.renderStampArt({ id: 'cafe' }, brand, 'arcade', earned, total,
    false, undefined, design, 'Flat Out Coffee');
  return svg.replace('<svg class="stamp-panel"', '<svg xmlns="http://www.w3.org/2000/svg" width="1032" height="352" preserveAspectRatio="xMidYMid slice" font-family="DejaVu Sans, sans-serif"');
}

export function coffeeBadge() {
  const cup = vm.runInContext('stampSymbols.cafe', ctx);
  return '<svg xmlns="http://www.w3.org/2000/svg" width="660" height="660" viewBox="0 0 660 660"><defs><linearGradient id="lime" x2="1" y2="1"><stop stop-color="#efffa2"/><stop offset=".35" stop-color="#d5ff39"/><stop offset="1" stop-color="#a8d134"/></linearGradient></defs><rect width="660" height="660" fill="#191918"/><circle cx="330" cy="330" r="220" fill="url(#lime)"/><circle cx="330" cy="330" r="197" fill="none" stroke="#191918" stroke-width="8"/><circle cx="330" cy="330" r="178" fill="none" stroke="#191918" stroke-width="3" stroke-opacity=".62"/><g transform="translate(205 205) scale(10.4)" fill="none" stroke="#17180f" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+cup+'</g></svg>';
}

// The approved artwork-only write. The caller must GET the existing pass and
// supply the hero file matching its current balance. This function never calls Google.
export function artworkPatch(imageUrl, earned) {
  stampStrip(earned);
  const u = new URL(imageUrl);
  const filename = 'huhperks-rings-' + String(earned).padStart(2, '0') + '.png';
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash ||
      !u.pathname.endsWith('/' + filename)) throw new Error('Expected the matching public HTTPS PNG.');
  return { heroImage: {
    sourceUri: { uri: u.href },
    contentDescription: { defaultValue: { language: 'en', value: earned + ' of 9 coffee stamps' } },
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || './wallet-art');
  mkdirSync(out, { recursive: true });
  for (let n = 0; n <= total; n++) {
    writeFileSync(join(out, 'huhperks-rings-' + String(n).padStart(2, '0') + '.svg'), stampStrip(n));
  }
  writeFileSync(join(out, 'huhperks-coffee-badge.svg'), coffeeBadge());
  console.log('Wrote 10 Wallet stamp strips and one badge to ' + out);
}
