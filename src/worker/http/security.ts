import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';
import { ApiError, sendError } from '../lib/errors';

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ');

export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/**
 * CSP, widened only for: the Turnstile widget origin (script + frame) when a site key is configured, and the
 * Clerk Frontend API origin when AUTH_PROVIDER=clerk.
 */
export function cspFor(env: { AUTH_PROVIDER?: string; CLERK_ISSUER?: string; TURNSTILE_SITE_KEY?: string }): string {
  const script = ["'self'"];
  const connect = ["'self'"];
  const img = ["'self'", 'data:', 'blob:'];
  const frame: string[] = [];
  let extra = '';
  if (env.TURNSTILE_SITE_KEY) {
    script.push(TURNSTILE_ORIGIN);
    frame.push(TURNSTILE_ORIGIN);
  }
  if (env.AUTH_PROVIDER === 'clerk' && env.CLERK_ISSUER) {
    try {
      const u = new URL(env.CLERK_ISSUER);
      if (u.protocol === 'https:') {
        script.push(u.origin);
        connect.push(u.origin);
        img.push('https://img.clerk.com');
        frame.push(u.origin);
        extra = "; worker-src 'self' blob:";
      }
    } catch {
      /* ignore a malformed issuer: keep the strict policy */
    }
  }
  let csp = CSP.replace("script-src 'self'", `script-src ${script.join(' ')}`)
    .replace("connect-src 'self'", `connect-src ${connect.join(' ')}`)
    .replace("img-src 'self' data: blob:", `img-src ${img.join(' ')}`);
  if (frame.length) csp += `; frame-src ${frame.join(' ')}`;
  return csp + extra;
}

/** Security headers for every Worker response. Static assets get the same set via public/_headers. */
export const secureHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const h = c.res.headers;
  if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', cspFor(c.env));
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  // same-origin unless the route chose otherwise (Wallet artwork and pass logos are fetched by Google: cross-origin)
  if (!h.has('Cross-Origin-Resource-Policy')) h.set('Cross-Origin-Resource-Policy', 'same-origin');
  h.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
  if (c.env.APP_ORIGIN.startsWith('https://')) h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // API answers are never cached, except a tenant-scoped photo (v5 media), which sets its own private cache header.
  if (c.req.path.startsWith('/api/') && !(c.req.method === 'GET' && /^\/api\/t\/[^/]+\/media\/med_/.test(c.req.path) && c.res.ok)) h.set('Cache-Control', 'no-store');
};

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF / origin defence for every state-changing /api request:
 *  - Origin must equal APP_ORIGIN (Sec-Fetch-Site: same-origin accepted when Origin is absent),
 *  - body must be JSON (or an image for the logo upload), which a cross-site form cannot send without CORS.
 * No CORS headers are ever emitted, so a cross-origin JSON request fails its preflight.
 */
export const originGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!UNSAFE.has(c.req.method)) return next();
  const origin = c.req.header('origin');
  const site = c.req.header('sec-fetch-site');
  const allowed = origin ? origin === c.env.APP_ORIGIN : site === 'same-origin';
  if (!allowed) return sendError(c, new ApiError(403, 'CSRF_REJECTED', 'Request origin not allowed'));
  const ct = (c.req.header('content-type') ?? '').toLowerCase();
  const isLogo = /\/program\/logo$/.test(c.req.path) || /^\/api\/t\/[^/]+\/media$/.test(c.req.path);
  const okType = isLogo ? /^image\/(png|jpeg|webp)$/.test(ct) : ct.startsWith('application/json') || c.req.header('content-length') === '0';
  if (!okType) return sendError(c, new ApiError(415, 'UNSUPPORTED_MEDIA', isLogo ? 'Upload a PNG, JPEG or WebP image' : 'Send JSON'));
  return next();
};

/** Read a JSON body with a size cap. Bad JSON -> 400, oversize -> 413. */
export async function readJson<T = Record<string, unknown>>(req: Request, max = 16_384): Promise<T> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > max) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
  const text = await req.text();
  if (text.length > max) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
  if (!text) return {} as T;
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v as T;
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'Body must be a JSON object');
  }
}

export function str(v: unknown, field: string, opts: { min?: number; max: number; pattern?: RegExp; optional?: boolean }): string {
  if (v == null || v === '') {
    if (opts.optional) return '';
    throw new ApiError(400, 'VALIDATION_FAILED', `${field} is required`, [{ field, message: 'Required' }]);
  }
  if (typeof v !== 'string') throw new ApiError(400, 'VALIDATION_FAILED', `${field} must be text`, [{ field, message: 'Must be text' }]);
  const t = v.trim();
  if (t.length < (opts.min ?? 1) || t.length > opts.max || (opts.pattern && !opts.pattern.test(t))) {
    throw new ApiError(400, 'VALIDATION_FAILED', `${field} is not valid`, [{ field, message: 'Not valid' }]);
  }
  // v4 round 5 (HP-SEC-17): free text refuses angle brackets everywhere, as the card, settings and join schemas do.
  // React escapes on render, but these values also reach Google Wallet (location names, lock-screen text), other
  // team members (display names, labels) and exports, so markup is never stored.
  if (/[<>]/.test(t)) throw new ApiError(400, 'VALIDATION_FAILED', `${field} cannot contain < or >`, [{ field, message: 'Angle brackets are not allowed' }]);
  return t;
}

export const REF_RE = /^[A-Za-z0-9_.:-]{4,64}$/;
