#!/usr/bin/env node
/**
 * npm run size — the Worker size gate. Runs `wrangler deploy --dry-run --outdir` (uploads nothing), reads wrangler's
 * own "Total Upload: … / gzip: …" line, cross-checks it with node's gzip of the output and fails over the limit.
 *
 * Two modes:
 *   --mode=assets    (default) the normal deploy: wrangler.jsonc, dist/client served by Workers Static Assets.
 *                    Only Worker code counts. Limit 1536 KiB gzip (our own budget, raised from 1024 on 22 Dec 2026
 *                    for the resvg-wasm artwork renderer; Free allows 3072).
 *   --mode=embedded  the sandbox fallback: scripts/embed-assets.mjs inlines dist/client into the script
 *                    (wrangler.embedded.jsonc). Everything counts. Limit 3072 KiB gzip (Workers Free).
 *
 * Flags: --no-build (reuse dist/client)  --limit-kib=N  --headroom-kib=N  --json=out.json
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { bad, buildWeb, capture, ok, run, WRANGLER_ENV, wranglerArgs } from './lib/local.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const MODE = arg('mode', 'assets');
if (!['assets', 'embedded'].includes(MODE)) { bad(`unknown --mode=${MODE} (assets | embedded)`); process.exit(2); }
const LIMIT = Number(arg('limit-kib', MODE === 'assets' ? 1536 : 3072));
const HEADROOM = Number(arg('headroom-kib', 0));
const JSON_OUT = arg('json', '');

if (!process.argv.includes('--no-build')) buildWeb();
if (!existsSync('dist/client/index.html')) { bad('no dist/client: run `npm run build` first'); process.exit(2); }
const config = MODE === 'embedded' ? 'wrangler.embedded.jsonc' : 'wrangler.jsonc';
if (MODE === 'embedded') run(process.execPath, ['scripts/embed-assets.mjs']);

const out = mkdtempSync(path.join(tmpdir(), 'hp-size-'));
const r = capture(process.execPath, wranglerArgs(['deploy', '--dry-run', '-c', config, '--env', 'staging', '--outdir', out]), { env: { ...WRANGLER_ENV, WRANGLER_LOG: 'log', CI: '1' } });
const js = existsSync(out) ? readdirSync(out).filter((f) => /\.m?js$/.test(f)) : [];
const raw = js.reduce((n, f) => n + statSync(path.join(out, f)).size, 0);
const nodeGzip = js.reduce((n, f) => n + gzipSync(readFileSync(path.join(out, f)), { level: 9 }).length, 0) / 1024;
rmSync(out, { recursive: true, force: true });

const m = /Total Upload:\s*([\d.]+)\s*KiB\s*\/\s*gzip:\s*([\d.]+)\s*KiB/.exec(r.out);
if (!m) { bad(`could not read the size from wrangler:\n${r.out.slice(-1500)}`); process.exit(1); }
const gz = Number(m[2]);
const result = { mode: MODE, config, wranglerTotalKiB: Number(m[1]), wranglerGzipKiB: gz, nodeGzipKiB: Math.round(nodeGzip * 100) / 100, rawKiB: Math.round((raw / 1024) * 100) / 100, limitKiB: LIMIT, headroomKiB: Math.round((LIMIT - gz) * 100) / 100 };
console.log(JSON.stringify(result));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(result, null, 2) + '\n');
if (gz + HEADROOM < LIMIT) { ok(`Worker (${MODE}) ${m[1]} KiB, gzip ${gz} KiB (< ${LIMIT} KiB, ${(LIMIT - gz).toFixed(1)} KiB headroom)`); process.exit(0); }
bad(`Worker (${MODE}) gzip ${gz} KiB (+${HEADROOM} headroom) is not under the ${LIMIT} KiB limit`); process.exit(1);
