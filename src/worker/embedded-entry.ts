// Worker entry that serves the SPA from embedded files (see scripts/embed-assets.mjs).
import type { Env } from './env';
import { handle, runMaintenance } from './index';
import { EMBEDDED } from './embedded-assets.generated';
import { cspFor } from './http/security';
import { errorPage } from './http/error-page';
import { resolveThemeAsset } from './wallet/artwork';
import { isKnownPage } from '../shared/routes';
import { brotliDecompressSync } from 'node:zlib';

const decoded = new Map<string, Uint8Array>();
const fromB64 = (b64: string) => {
  const s = atob(b64);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
};
/** Stored bytes: the brotli stream for `br` entries (scripts/embed-assets.mjs), else the file itself. */
function stored(path: string): Uint8Array {
  const k = `s:${path}`;
  let b = decoded.get(k);
  if (!b) {
    const f = EMBEDDED[path]!;
    b = f.br !== undefined ? fromB64(f.br) : f.text !== undefined ? new TextEncoder().encode(f.text) : fromB64(f.b64 ?? '');
    decoded.set(k, b);
  }
  return b;
}
/** The plain file (a `br` entry is decompressed once per isolate, only for clients that do not accept br). */
function bytes(path: string): Uint8Array {
  if (EMBEDDED[path]!.br === undefined) return stored(path);
  let b = decoded.get(path);
  if (!b) {
    b = new Uint8Array(brotliDecompressSync(stored(path)));
    decoded.set(path, b);
  }
  return b;
}
const acceptsBr = (req: Request) => /(^|[\s,])br(\s*;\s*q=(?!0(\.0+)?\s*(,|$))[\d.]+)?\s*(,|$)/i.test(req.headers.get('accept-encoding') ?? '');
const SEC: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};
const WORKER_PATHS = /^\/(api\/|apple\/|media\/|brand\/wallet\/gen\/|openapi\.json$|healthz$)/;

function serve(path: string, req: Request, env: Env, alias = false, status = 200): Response {
  const f = EMBEDDED[path]!;
  const headers = new Headers({
    'content-type': f.type,
    // an older theme folder served from the current one is not immutable: its content may change again
    'cache-control': alias ? 'public, max-age=86400' : f.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...(path.startsWith('/brand/wallet/themes/') ? { 'cross-origin-resource-policy': 'cross-origin' } : {}),
    'content-security-policy': cspFor(env),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
  });
  if (f.br !== undefined) {
    headers.set('vary', 'accept-encoding');
    if (acceptsBr(req)) {
      headers.set('content-encoding', 'br');
      return new Response(req.method === 'HEAD' ? null : stored(path), { status, headers, encodeBody: 'manual' });
    }
  }
  return new Response(req.method === 'HEAD' ? null : bytes(path), { status, headers });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (!WORKER_PATHS.test(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (EMBEDDED[url.pathname] && url.pathname !== '/index.html') return serve(url.pathname, req, env);
      const alias = resolveThemeAsset(url.pathname); // saved passes keep older theme folders working
      if (alias && EMBEDDED[alias]) return serve(alias, req, env, true);
      // SPA routes: a known page gets 200; anything else still gets the app shell (it draws the not-found page) but with
      // HTTP 404, so crawlers, monitors and tests see a real 404 (v5, src/shared/routes.ts).
      if (!url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/brand/')) return serve('/index.html', req, env, false, isKnownPage(url.pathname) ? 200 : 404);
      const r = errorPage(404, req.method);
      for (const [k, v] of Object.entries(SEC)) r.headers.set(k, v);
      r.headers.set('content-security-policy', cspFor(env));
      return r;
    }
    return handle(req, env, ctx);
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runMaintenance(env));
  },
} satisfies ExportedHandler<Env>;
