/**
 * Session cookies (server-side sessions, no JWTs in the browser).
 *  - 32-byte random token in a Secure, HttpOnly, SameSite=Lax cookie (__Host- prefix on https).
 *  - Only sha256(token) is stored in D1, so a database leak does not leak live sessions.
 *  - 14-day absolute expiry; last_seen refreshed at most hourly; logout deletes the row.
 *  - Session id is rotated on every sign-in (no fixation).
 */
import { withD1Retry } from '../lib/d1-retry';
import type { Role } from '../env';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, SessionUser } from './types';
import { sha256Hex, token } from '../lib/crypto';
import { ApiError, sendError } from '../lib/errors';
import { authProviderName, clerkAdapter } from '../auth/adapter';

export const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;

export function cookieName(c: Context<AppEnv>): string {
  return c.env.APP_ORIGIN.startsWith('https://') ? '__Host-hp_session' : 'hp_session';
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const old = getCookie(c, cookieName(c));
  if (old) {
    const oldHash = await sha256Hex(old);
    await withD1Retry(() => c.env.DB.prepare(`DELETE FROM sessions WHERE id_hash = ?`).bind(oldHash).run());
  }
  const t = token();
  const now = Date.now();
  const idHash = await sha256Hex(t);
  // B8: retried on D1's transient errors; ON CONFLICT makes a second send of the same fresh 256-bit token harmless.
  await withD1Retry(() =>
    c.env.DB.prepare(`INSERT INTO sessions (id_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id_hash) DO NOTHING`)
      .bind(idHash, userId, now, now + SESSION_TTL_MS, now)
      .run(),
  );
  setCookie(c, cookieName(c), t, {
    path: '/',
    httpOnly: true,
    secure: c.env.APP_ORIGIN.startsWith('https://'),
    sameSite: 'Lax',
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const t = getCookie(c, cookieName(c));
  if (t) await c.env.DB.prepare(`DELETE FROM sessions WHERE id_hash = ?`).bind(await sha256Hex(t)).run();
  deleteCookie(c, cookieName(c), { path: '/', secure: c.env.APP_ORIGIN.startsWith('https://') });
}

/** Loads the user through the configured auth adapter. Never fails the request. */
export const loadSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionHash', null);
  if (authProviderName(c.env) === 'clerk') {
    const r = await clerkAdapter.currentUser(c);
    if (r) c.set('user', r.user);
    return next();
  }
  const t = getCookie(c, cookieName(c));
  if (t && /^[A-Za-z0-9_-]{43}$/.test(t)) {
    const h = await sha256Hex(t);
    const now = Date.now();
    const row = await c.env.DB.prepare(
      `SELECT s.user_id, s.last_seen_at, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
    )
      .bind(h, now)
      .first<{ user_id: string; last_seen_at: number; email: string; display_name: string }>();
    if (row) {
      c.set('user', { id: row.user_id, email: row.email, displayName: row.display_name } satisfies SessionUser);
      c.set('sessionHash', h);
      if (now - row.last_seen_at > 3600_000) {
        c.executionCtx.waitUntil(c.env.DB.prepare(`UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?`).bind(now, h).run());
      }
    }
  }
  await next();
};

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user')) return sendError(c, new ApiError(401, 'UNAUTHENTICATED', 'Please sign in'));
  return next();
};

/**
 * Resolves the caller's role in /api/t/:tid/*. Unknown or foreign tenant -> 404 (no existence probing).
 * Revoked staff lose access immediately.
 */
export function requireRole(...roles: Array<'owner' | 'staff' | 'owner-only'>): MiddlewareHandler<AppEnv> {
  // 'owner' admits managers too (the Team page's "Who can do what": card, messages, team, shop settings);
  // 'owner-only' is the strict form for plan & billing, diagnostics and managing managers.
  return async (c, next) => {
    const user = c.get('user');
    if (!user) return sendError(c, new ApiError(401, 'UNAUTHENTICATED', 'Please sign in'));
    const tid = c.req.param('tid');
    const row = tid
      ? await c.env.DB.prepare(
          `SELECT tu.role, tu.location_id FROM tenant_users tu JOIN tenants t ON t.id = tu.tenant_id
           WHERE tu.tenant_id = ? AND tu.user_id = ? AND tu.revoked_at IS NULL AND t.deleted_at IS NULL`,
        )
          .bind(tid, user.id)
          .first<{ role: Role; location_id: string | null }>()
      : null;
    if (!row) return sendError(c, new ApiError(404, 'NOT_FOUND', 'Shop not found'));
    const allowed =
      row.role === 'owner' ? roles.includes('owner') || roles.includes('owner-only')
      : row.role === 'manager' ? roles.includes('owner') || roles.includes('staff')
      : roles.includes('staff');
    if (!allowed) return sendError(c, new ApiError(403, 'FORBIDDEN', roles.includes('owner-only') ? 'Only the shop owner can do this' : 'Only the shop owner or a manager can do this'));
    c.set('actor', { userId: user.id, tenantId: tid!, role: row.role, locationId: row.location_id });
    return next();
  };
}
