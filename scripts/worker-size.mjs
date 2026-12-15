// Worker size gate (celebration-lottie, 15 Dec 2026). The Cloudflare Free plan rejects a Worker over 3 MiB gzip; the
// sandbox deploy embeds dist/client into the script (scripts/embed-assets.mjs, wrangler.embedded.jsonc), so that is the
// bundle that has to fit. This runs the real thing: embed + `wrangler deploy --dry-run --outdir`, reads wrangler's own
// "Total Upload: ... / gzip: ..." line, cross-checks it with node's gzip of the output, and fails over the limit.
//
//   npm run build && node scripts/worker-size.mjs [--limit-kib=3072] [--headroom-kib=0] [--json=out.json]
//
// Needs dist/client from a build. Nothing is uploaded (--dry-run).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const LIMIT = Number(arg('limit-kib', 3072));
const HEADROOM = Number(arg('headroom-kib', 0));
const JSON_OUT = arg('json', '');
if (!existsSync('dist/client/index.html')) { console.error('worker-size: run `npm run build` first (no dist/client)'); process.exit(2); }

execFileSync('node', ['scripts/embed-assets.mjs'], { stdio: 'inherit' });
const out = mkdtempSync(join(tmpdir(), 'hp-worker-size-'));
let log = '';
try {
  log = execFileSync('npx', ['wrangler', 'deploy', '--dry-run', '--outdir', out, '--config', 'wrangler.embedded.jsonc', '--env', 'staging'], { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  console.error(String(e.stdout ?? '') + String(e.stderr ?? ''));
  process.exit(1);
}
const m = log.match(/Total Upload:\s*([\d.]+)\s*KiB\s*\/\s*gzip:\s*([\d.]+)\s*KiB/);
const js = readdirSync(out).filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
const raw = js.reduce((n, f) => n + statSync(join(out, f)).size, 0);
const nodeGzip = js.reduce((n, f) => n + gzipSync(readFileSync(join(out, f)), { level: 9 }).length, 0) / 1024;
rmSync(out, { recursive: true, force: true });
if (!m) { console.error('worker-size: wrangler did not print a Total Upload line\n' + log); process.exit(1); }
const result = { wranglerTotalKiB: Number(m[1]), wranglerGzipKiB: Number(m[2]), nodeGzipKiB: Math.round(nodeGzip * 100) / 100, rawKiB: Math.round((raw / 1024) * 100) / 100, limitKiB: LIMIT, headroomKiB: Math.round((LIMIT - Number(m[2])) * 100) / 100 };
console.log(JSON.stringify(result));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(result, null, 2) + '\n');
if (result.wranglerGzipKiB + HEADROOM >= LIMIT) {
  console.error(`worker-size: FAIL ${result.wranglerGzipKiB} KiB gzip (+${HEADROOM} headroom) is not under ${LIMIT} KiB`);
  process.exit(1);
}
console.log(`worker-size: OK ${result.wranglerGzipKiB} KiB gzip < ${LIMIT} KiB (${result.headroomKiB} KiB left)`);
