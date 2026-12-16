#!/usr/bin/env node
/**
 * npm run size — the Worker size gate. Builds the web app, embeds it the way the staging deploy does
 * (scripts/embed-assets.mjs + wrangler.embedded.jsonc), runs `wrangler deploy --dry-run` (uploads nothing) and fails
 * when the gzip size is not under the Workers Free plan limit of 3 MiB (3072 KiB).
 * Flags: --no-build  reuse dist/client.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bad, buildWeb, capture, ok, run, WRANGLER_ENV, wranglerArgs } from './lib/local.mjs';

const LIMIT_KIB = 3072;
if (!process.argv.includes('--no-build')) buildWeb();
run(process.execPath, ['scripts/embed-assets.mjs']);
const out = mkdtempSync(path.join(tmpdir(), 'hp-size-'));
const r = capture(process.execPath, wranglerArgs(['deploy', '--dry-run', '-c', 'wrangler.embedded.jsonc', '--env', 'staging', '--outdir', out]), { env: { ...WRANGLER_ENV, WRANGLER_LOG: 'log', CI: '1' } });
rmSync(out, { recursive: true, force: true });
const m = /Total Upload:\s*([\d.]+) KiB \/ gzip:\s*([\d.]+) KiB/.exec(r.out);
if (!m) { bad(`could not read the size from wrangler:\n${r.out.slice(-1500)}`); process.exit(1); }
const gz = Number(m[2]);
if (gz < LIMIT_KIB) { ok(`Worker ${m[1]} KiB, gzip ${gz} KiB (< ${LIMIT_KIB} KiB, ${(LIMIT_KIB - gz).toFixed(1)} KiB headroom)`); process.exit(0); }
bad(`Worker gzip ${gz} KiB is over the ${LIMIT_KIB} KiB Free plan limit`); process.exit(1);
