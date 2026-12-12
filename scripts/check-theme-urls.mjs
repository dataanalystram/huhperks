// After every staging deploy: every theme folder ever published (src/worker/wallet/theme-history.json) must still answer
// 200 image/png for its badge and every balance, so saved Google Wallet passes never lose their picture.
// Usage: node scripts/check-theme-urls.mjs [base]   (default: staging). Exit 1 on any failure.
import fs from 'node:fs';
const BASE = process.argv[2] ?? process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const hist = JSON.parse(fs.readFileSync(new URL('../src/worker/wallet/theme-history.json', import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../src/worker/wallet/themes.generated.ts', import.meta.url), 'utf8');
const themes = JSON.parse(src.slice(src.indexOf('= [') + 2, src.lastIndexOf(']') + 1));
let bad = 0, n = 0;
for (const folder of hist.folders) {
  const t = themes.find((x) => folder.startsWith(`${x.id}-`));
  if (!t) { console.log(`FAIL ${folder}: theme id gone`); bad++; continue; }
  const files = ['badge.png', ...Array.from({ length: t.match.stamps + 1 }, (_, i) => `huhperks-rings-${String(i).padStart(2, '0')}.png`)];
  for (const f of files) {
    const r = await fetch(`${BASE}/brand/wallet/themes/${folder}/${f}`);
    const ct = r.headers.get('content-type') ?? '';
    const buf = new Uint8Array(await r.arrayBuffer());
    const png = buf[0] === 0x89 && buf[1] === 0x50;
    n++;
    if (r.status !== 200 || ct !== 'image/png' || !png) { console.log(`FAIL ${folder}/${f}: ${r.status} ${ct}`); bad++; }
  }
  console.log(`${folder}: ${files.length} files checked`);
}
console.log(`${n - bad}/${n} OK`);
process.exit(bad ? 1 : 0);
