#!/usr/bin/env node
/**
 * Pre-upload Workers Static Assets for a deploy from a sandbox whose egress proxy injects the Cloudflare API token.
 *
 * Why: `wrangler deploy` uploads static assets with a short-lived upload JWT (Authorization: Bearer <jwt>). An
 * auth-injecting proxy replaces that header with the API token, so the upload answers 401 and the deploy fails
 * (this is why scripts/embed-assets.mjs exists). This script does the same three steps wrangler does, but sends the
 * upload itself directly (not through the proxy), so the JWT arrives intact:
 *   1. POST /accounts/:acc/workers/scripts/:name/assets-upload-session {manifest}   (through the proxy: needs the token)
 *   2. POST /accounts/:acc/workers/assets/upload?base64=true, per bucket             (direct: Bearer <upload jwt>)
 *   3. you then run `wrangler deploy`: its own session finds nothing missing and deploys with the completion token.
 * The manifest is built exactly like wrangler 4 builds it (paths, blake3 hash of base64 + extension, size, ignores,
 * content types), so wrangler's own session asks for zero files.
 *
 *   node scripts/assets-preupload.mjs --script=huhperks-staging [--dir=dist/client] [--dry-run]
 *
 * In GitHub Actions (no proxy) plain `wrangler deploy` uploads assets itself; this script is not needed there.
 * Needs: curl on PATH, wrangler's own login or CLOUDFLARE_API_TOKEN handled by the proxy. Prints no secrets.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { hash as blake3 } from 'blake3-wasm';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=').slice(1).join('=');
const DIR = path.resolve(arg('dir', 'dist/client'));
const SCRIPT = arg('script', '');
const DRY = process.argv.includes('--dry-run');
const API = 'https://api.cloudflare.com/client/v4';
if (!/^[a-z0-9-]{1,63}$/.test(SCRIPT)) { console.error('usage: node scripts/assets-preupload.mjs --script=<worker-name> [--dir=dist/client] [--dry-run]'); process.exit(2); }

// wrangler 4 (mime v4) content types for the file types we ship; text/* gets "; charset=utf-8" like wrangler adds.
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', html: 'text/html', htm: 'text/html', json: 'application/json', map: 'application/json', txt: 'text/plain', md: 'text/markdown', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/vnd.microsoft.icon', woff: 'font/woff', woff2: 'font/woff2', webmanifest: 'application/manifest+json', xml: 'text/xml', pdf: 'application/pdf', wasm: 'application/wasm' };
function contentType(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  const t = TYPES[ext];
  if (!t) throw new Error(`no content type for .${ext} (${file}); add it to TYPES matching wrangler's mime table`);
  return t.startsWith('text/') ? `${t}; charset=utf-8` : t;
}

// Same ignores as wrangler: /.assetsignore, /_redirects, /_headers at the root. We have no .assetsignore.
const IGNORE = new Set(['.assetsignore', '_redirects', '_headers']);
if (readdirSync(DIR).includes('.assetsignore')) throw new Error('.assetsignore present: extend this script to honour it before using it');
const manifest = {};
for (const rel of readdirSync(DIR, { recursive: true })) {
  if (IGNORE.has(rel)) continue;
  const abs = path.join(DIR, rel);
  const st = statSync(abs);
  if (!st.isFile()) continue;
  if (st.size > 25 * 1024 * 1024) throw new Error(`asset over 25 MiB: ${rel}`);
  const b64 = readFileSync(abs).toString('base64');
  const h = blake3(Buffer.from(b64 + path.extname(abs).slice(1))).toString('hex').slice(0, 32);
  manifest['/' + rel.split(path.sep).join('/')] = { hash: h, size: st.size };
}
const files = Object.keys(manifest).length;
console.log(`assets-preupload: ${files} files in ${path.relative(process.cwd(), DIR) || DIR}`);

// Through the proxy (curl honours HTTPS_PROXY; the proxy adds the account token). Never prints headers.
function cfProxied(method, url, body) {
  const out = execFileSync('curl', ['-sS', '-m', '60', '-X', method, '-H', 'Content-Type: application/json', ...(body ? ['--data-binary', '@-'] : []), API + url], { input: body ? JSON.stringify(body) : undefined, maxBuffer: 64 << 20 }).toString();
  const j = JSON.parse(out);
  if (!j.success) throw new Error(`${method} ${url} failed: ${JSON.stringify(j.errors)}`);
  return j.result;
}

const accounts = cfProxied('GET', '/accounts');
const account = process.env.CLOUDFLARE_ACCOUNT_ID || (accounts.length === 1 ? accounts[0].id : '');
if (!account) throw new Error('several accounts: set CLOUDFLARE_ACCOUNT_ID');
const session = cfProxied('POST', `/accounts/${account}/workers/scripts/${SCRIPT}/assets-upload-session`, { manifest });
const buckets = session.buckets ?? [];
const missing = buckets.flat().length;
console.log(`assets-preupload: ${missing} of ${files} files are new to Cloudflare (${buckets.length} buckets)`);
if (!missing || DRY) process.exit(0);

let single = false;
try { single = JSON.parse(Buffer.from(session.jwt.split('.')[1], 'base64url').toString()).wrangler_single_asset_uploads === true; } catch { /* bulk */ }
const byHash = new Map(Object.entries(manifest).map(([p, m]) => [m.hash, p]));

// Direct (Node's fetch ignores HTTPS_PROXY), so the upload JWT reaches Cloudflare unchanged.
async function upload(bucket) {
  for (let attempt = 1; ; attempt++) {
    let res;
    if (single) {
      const p = byHash.get(bucket[0]);
      res = await fetch(`${API}/accounts/${account}/workers/assets/upload/${bucket[0]}`, { method: 'POST', headers: { Authorization: `Bearer ${session.jwt}`, 'Content-Type': contentType(p) }, body: readFileSync(path.join(DIR, p)) });
    } else {
      const form = new FormData();
      for (const h of bucket) {
        const p = byHash.get(h);
        form.append(h, new File([readFileSync(path.join(DIR, p)).toString('base64')], h, { type: contentType(p) }), h);
      }
      res = await fetch(`${API}/accounts/${account}/workers/assets/upload?base64=true`, { method: 'POST', headers: { Authorization: `Bearer ${session.jwt}` }, body: form });
    }
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.success !== false) return j.result ?? {};
    if (attempt >= 5) throw new Error(`upload failed (${res.status}): ${JSON.stringify(j.errors ?? j)}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}
const queue = single ? buckets.flat().map((h) => [h]) : buckets;
let done = 0;
let completion = '';
const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
  while (queue.length) {
    const b = queue.shift();
    const r = await upload(b);
    if (r.jwt) completion = r.jwt;
    done += b.length;
  }
});
await Promise.all(workers);
console.log(`assets-preupload: uploaded ${done} files${completion ? ' (completion token received)' : ''}. Now run: wrangler deploy --env <env>`);
