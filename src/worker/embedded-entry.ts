// Worker entry that serves the SPA from embedded files (see scripts/embed-assets.mjs).
import type { Env } from './env';
import { app, runMaintenance } from './index';
import { EMBEDDED } from './embedded-assets.generated';
import { cspFor } from './http/security';
import { errorPage } from './http/error-page';

const decoded = new Map<string, Uint8Array>();
function bytes(path: string): Uint8Array {
  let b = decoded.get(path);
  if (!b) {
    const s = atob(EMBEDDED[path]!.b64);
    b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    decoded.set(path, b);
  }
  return b;
}
const SEC: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};
const WORKER_PATHS = /^\/(api\/|media\/|openapi\.json$|healthz$)/;

function serve(path: string, req: Request, env: Env): Response {
  const f = EMBEDDED[path]!;
  const headers = new Headers({
    'content-type': f.type,
    'cache-control': f.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'content-security-policy': cspFor(env),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
  });
  return new Response(req.method === 'HEAD' ? null : bytes(path), { headers });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (!WORKER_PATHS.test(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (EMBEDDED[url.pathname] && url.pathname !== '/index.html') return serve(url.pathname, req, env);
      if (!url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/brand/')) return serve('/index.html', req, env); // SPA routes
      const r = errorPage(404, req.method);
      for (const [k, v] of Object.entries(SEC)) r.headers.set(k, v);
      r.headers.set('content-security-policy', cspFor(env));
      return r;
    }
    return app.fetch(req, env, ctx);
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runMaintenance(env));
  },
} satisfies ExportedHandler<Env>;
