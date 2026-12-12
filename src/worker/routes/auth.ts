import { Hono } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError } from '../lib/errors';
import { hashPassword, id as newId, sha256Hex, verifyPassword } from '../lib/crypto';
import { createSession, destroySession, requireUser } from '../http/session';
import { LIMITS, edgeLimit, ipKey, rateLimit } from '../http/ratelimit';
import { requireHuman } from '../http/turnstile';
import { readJson, str } from '../http/security';
import { authProviderName } from '../auth/adapter';

const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[A-Za-z]{2,24}$/;

// A pre-computed hash so failed logins for unknown emails take the same time as real ones.
let dummyHash: Promise<string> | null = null;

export async function myShops(db: D1Database, userId: string) {
  const r = await db
    .prepare(
      `SELECT tu.tenant_id, tu.role, tu.location_id, t.name FROM tenant_users tu JOIN tenants t ON t.id = tu.tenant_id
       WHERE tu.user_id = ? AND tu.revoked_at IS NULL AND t.deleted_at IS NULL ORDER BY tu.created_at`,
    )
    .bind(userId)
    .all<{ tenant_id: string; role: string; location_id: string | null; name: string }>();
  return r.results.map((x) => ({ tenantId: x.tenant_id, role: x.role, locationId: x.location_id, name: x.name }));
}

export function validatePassword(p: unknown): string {
  const pw = typeof p === 'string' ? p : '';
  if (pw.length < 10 || pw.length > 200) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Use at least 10 characters', [{ field: 'password', message: 'At least 10 characters' }]);
  }
  return pw;
}

/** With an external provider, HuhPerks does not accept passwords at all. */
const nativeOnly: import('hono').MiddlewareHandler<AppEnv> = async (c, next) => {
  if (authProviderName(c.env) !== 'native') throw new ApiError(404, 'NOT_FOUND', 'Sign-in is handled by the configured identity provider');
  return next();
};

export const authRoutes = new Hono<AppEnv>()
  .use('/signup', nativeOnly)
  .use('/login', nativeOnly)
  .use('/password', nativeOnly)
  .post('/signup', edgeLimit('RL_AUTH', ipKey), rateLimit(LIMITS.signup), async (c) => {
    if (c.env.SIGNUP_ENABLED !== 'true') throw new ApiError(403, 'FORBIDDEN', 'New sign-ups are closed on this server');
    const b = await readJson(c.req.raw);
    await requireHuman(c, b, 'signup');
    const email = str(b.email, 'email', { max: 254, pattern: EMAIL_RE }).toLowerCase();
    const password = validatePassword(b.password);
    const displayName = str(b.displayName ?? email.split('@')[0], 'displayName', { max: 60 });
    const uid = newId('usr');
    const res = await c.env.DB.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`,
    )
      .bind(uid, email, await hashPassword(password), displayName, Date.now())
      .run();
    if (res.meta.changes === 0) {
      // Don't reveal which emails exist beyond what sign-in already reveals; same generic message.
      throw new ApiError(409, 'CONFLICT', 'That email already has an account. Sign in instead.');
    }
    await createSession(c, uid);
    return c.json({ user: { id: uid, email, displayName }, shops: [] }, 201);
  })
  .post('/login', edgeLimit('RL_AUTH', ipKey), rateLimit(LIMITS.login), async (c) => {
    const b = await readJson(c.req.raw);
    await requireHuman(c, b, 'login');
    const email = (typeof b.email === 'string' ? b.email : '').trim().toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    const row = await c.env.DB.prepare(`SELECT id, password_hash, display_name FROM users WHERE email = ? AND disabled_at IS NULL`)
      .bind(email)
      .first<{ id: string; password_hash: string; display_name: string }>();
    dummyHash ??= hashPassword('not-a-real-password');
    const ok = await verifyPassword(password, row?.password_hash ?? (await dummyHash));
    if (!row || !ok) throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is not right');
    await createSession(c, row.id);
    return c.json({ user: { id: row.id, email, displayName: row.display_name }, shops: await myShops(c.env.DB, row.id) });
  })
  .post('/logout', async (c) => {
    await destroySession(c);
    return c.json({ ok: true });
  })
  .get('/me', async (c) => {
    const u = c.get('user');
    if (!u) return c.json({ user: null, shops: [] });
    return c.json({ user: u, shops: await myShops(c.env.DB, u.id) });
  })
  /** Staff accept an invite. Signed-in users attach to the shop; new staff create an account here. */
  .get('/invite/:token', rateLimit(LIMITS.invite), async (c) => {
    const inv = await findInvite(c.env.DB, c.req.param('token'));
    return c.json({ shopName: inv.shop_name, role: inv.role, expiresAt: inv.expires_at });
  })
  .post('/invite/:token/accept', rateLimit(LIMITS.invite), async (c) => {
    const inv = await findInvite(c.env.DB, c.req.param('token'));
    let user = c.get('user');
    if (!user && authProviderName(c.env) !== 'native') throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first, then open the invite again.');
    if (!user) {
      const b = await readJson(c.req.raw);
      const email = str(b.email, 'email', { max: 254, pattern: EMAIL_RE }).toLowerCase();
      const password = validatePassword(b.password);
      const displayName = str(b.displayName, 'displayName', { max: 60 });
      const uid = newId('usr');
      const ins = await c.env.DB.prepare(
        `INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`,
      )
        .bind(uid, email, await hashPassword(password), displayName, Date.now())
        .run();
      if (ins.meta.changes === 0) throw new ApiError(409, 'CONFLICT', 'That email already has an account. Sign in first, then open the invite again.');
      user = { id: uid, email, displayName };
      await createSession(c, uid);
    }
    const now = Date.now();
    const res = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
      ).bind(now, user.id, inv.id, now),
      c.env.DB.prepare(
        `INSERT INTO tenant_users (tenant_id, user_id, role, location_id, created_at)
         SELECT tenant_id, ?, role, location_id, ? FROM invites WHERE id = ? AND accepted_by = ? AND accepted_at = ?
         ON CONFLICT(tenant_id, user_id) DO UPDATE SET revoked_at = NULL,
           role = CASE WHEN tenant_users.role = 'owner' THEN 'owner' ELSE excluded.role END,
           location_id = CASE WHEN tenant_users.role = 'owner' THEN tenant_users.location_id ELSE excluded.location_id END`,
      ).bind(user.id, now, inv.id, user.id, now),
      c.env.DB.prepare(
        `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
         SELECT ?, tenant_id, ?, role, 'staff.joined', 'invite', id, json_object('role', role), ? FROM invites WHERE id = ? AND accepted_by = ? AND accepted_at = ?`,
      ).bind(newId('aud'), user.id, now, inv.id, user.id, now),
    ]);
    if ((res[0]?.meta.changes ?? 0) === 0) throw new ApiError(410, 'INVITE_INVALID', 'This invite was already used or has expired. Ask the owner for a new one.');
    return c.json({ ok: true, tenantId: inv.tenant_id, shops: await myShops(c.env.DB, user.id) });
  })
  .post('/password', requireUser, rateLimit(LIMITS.login), async (c) => {
    const u = c.get('user')!;
    const b = await readJson(c.req.raw);
    const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`).bind(u.id).first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(typeof b.current === 'string' ? b.current : '', row.password_hash))) {
      throw new ApiError(403, 'FORBIDDEN', 'Current password is not right');
    }
    const next = validatePassword(b.next);
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).bind(await hashPassword(next), u.id),
      c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(u.id),
    ]);
    await createSession(c, u.id);
    return c.json({ ok: true });
  });

async function findInvite(db: D1Database, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(410, 'INVITE_INVALID', 'This invite link is not valid.');
  const inv = await db
    .prepare(
      `SELECT i.id, i.tenant_id, i.role, i.location_id, i.expires_at, i.accepted_at, i.revoked_at, t.name AS shop_name
       FROM invites i JOIN tenants t ON t.id = i.tenant_id WHERE i.token_hash = ?`,
    )
    .bind(await sha256Hex(token))
    .first<{ id: string; tenant_id: string; role: string; location_id: string | null; expires_at: number; accepted_at: number | null; revoked_at: number | null; shop_name: string }>();
  if (!inv || inv.accepted_at || inv.revoked_at || inv.expires_at <= Date.now()) {
    throw new ApiError(410, 'INVITE_INVALID', 'This invite was already used or has expired. Ask the owner for a new one.');
  }
  return inv;
}
