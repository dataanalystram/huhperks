import { Hono } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError } from '../lib/errors';
import { hashPassword, humanCode, id as newId, sha256Hex, verifyPassword } from '../lib/crypto';
import { createSession, destroySession, requireUser } from '../http/session';
import { LIMITS, edgeLimit, hit, ipKey, rateLimit } from '../http/ratelimit';
import type { Context } from 'hono';
import { requireHuman } from '../http/turnstile';
import { readJson, str } from '../http/security';
import { authProviderName } from '../auth/adapter';
import { withD1Retry } from '../lib/d1-retry';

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

/**
 * B8 (real Wallet test): the new account row, retried on D1's transient errors. A retry after a first attempt that
 * did commit (its answer was lost) finds its own row by id, so that is still 'created', never a false 409.
 */
export async function insertUser(db: D1Database, u: { id: string; email: string; passwordHash: string; displayName: string; now: number }): Promise<'created' | 'exists'> {
  const res = await withD1Retry(() =>
    db.prepare(`INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`)
      .bind(u.id, u.email, u.passwordHash, u.displayName, u.now)
      .run(),
  );
  if (res.meta.changes > 0) return 'created';
  const mine = await withD1Retry(() => db.prepare(`SELECT 1 FROM users WHERE id = ? AND email = ?`).bind(u.id, u.email).first());
  return mine ? 'created' : 'exists';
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
    if ((await insertUser(c.env.DB, { id: uid, email, passwordHash: await hashPassword(password), displayName, now: Date.now() })) === 'exists') {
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
    await accountLimit(c, email);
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
  .post('/invite/:token/accept', rateLimit(LIMITS.invite), async (c) => acceptInvite(c, c.req.param('token'), await readJson(c.req.raw).catch(() => ({}))))
  // HP-SEC-06 (v5): the token travels in the JSON body, not the URL path (paths reach logs and Referer headers).
  // The SPA uses these; the path forms above stay for invite links already sent and are removed next release.
  .post('/invite/describe', rateLimit(LIMITS.invite), async (c) => {
    const b = await readJson(c.req.raw);
    const inv = await findInvite(c.env.DB, typeof b.token === 'string' ? b.token : '');
    return c.json({ shopName: inv.shop_name, role: inv.role, expiresAt: inv.expires_at });
  })
  .post('/invite/accept', rateLimit(LIMITS.invite), async (c) => {
    const b = await readJson(c.req.raw);
    return acceptInvite(c, typeof b.token === 'string' ? b.token : '', b);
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
  })
  /**
   * Password reset without email (v5, free): the signed-in owner makes 8 one-time recovery codes (shown once, stored as
   * SHA-256). Making new codes voids the old ones. Requires the current password.
   */
  .post('/recovery-codes', requireUser, rateLimit(LIMITS.login), async (c) => {
    const u = c.get('user')!;
    const b = await readJson(c.req.raw);
    const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`).bind(u.id).first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(typeof b.current === 'string' ? b.current : '', row.password_hash))) throw new ApiError(403, 'FORBIDDEN', 'Current password is not right');
    const now = Date.now();
    const codes = Array.from({ length: RECOVERY_CODES }, () => humanCode(12));
    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM user_recovery_codes WHERE user_id = ?`).bind(u.id),
      ...(await Promise.all(codes.map(async (k) => c.env.DB.prepare(`INSERT INTO user_recovery_codes (id, user_id, code_hash, hash_alg, created_at) VALUES (?, ?, ?, 'sha256', ?)`).bind(newId('rcv'), u.id, await sha256Hex(`rcv:${k}`), now)))),
    ]);
    return c.json({ codes: codes.map((k) => `${k.slice(0, 4)}-${k.slice(4, 8)}-${k.slice(8)}`) }, 201);
  })
  /** Reset a forgotten password with email + one unused recovery code. Ends every session of that account. */
  .post('/reset', edgeLimit('RL_AUTH', ipKey), rateLimit(LIMITS.login), async (c) => {
    const b = await readJson(c.req.raw);
    await requireHuman(c, b, 'login');
    const email = (typeof b.email === 'string' ? b.email : '').trim().toLowerCase();
    await accountLimit(c, email);
    const code = typeof b.code === 'string' && RECOVERY_RE.test(b.code.trim().toUpperCase()) ? normCode(b.code) : '';
    const password = validatePassword(b.password);
    const h = await sha256Hex(`rcv:${code || 'x'}`);
    const row = await c.env.DB.prepare(
      `SELECT r.id, r.user_id FROM user_recovery_codes r JOIN users u ON u.id = r.user_id WHERE r.code_hash = ? AND r.used_at IS NULL AND u.email = ? AND u.disabled_at IS NULL`,
    ).bind(h, email).first<{ id: string; user_id: string }>();
    if (!row || !code) throw new ApiError(401, 'UNAUTHENTICATED', 'That email and recovery code do not match');
    const now = Date.now();
    const res = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE user_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`).bind(now, row.id),
      c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ? AND EXISTS (SELECT 1 FROM user_recovery_codes WHERE id = ? AND used_at = ?)`).bind(await hashPassword(password), row.user_id, row.id, now),
      c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND EXISTS (SELECT 1 FROM user_recovery_codes WHERE id = ? AND used_at = ?)`).bind(row.user_id, row.id, now),
    ]);
    if ((res[0]?.meta.changes ?? 0) === 0) throw new ApiError(401, 'UNAUTHENTICATED', 'That email and recovery code do not match');
    const left = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL`).bind(row.user_id).first<{ n: number }>())?.n ?? 0;
    await createSession(c, row.user_id);
    return c.json({ ok: true, codesLeft: left });
  })
  /**
   * Delete my account (v5). An owner of an open shop must close the shop first (export, then close). Staff and
   * managers leave every shop. The email is scrubbed so it can sign up again; sessions and recovery codes go.
   */
  .post('/account/delete', requireUser, rateLimit(LIMITS.login), async (c) => {
    const u = c.get('user')!;
    const b = await readJson(c.req.raw);
    const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`).bind(u.id).first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(typeof b.current === 'string' ? b.current : '', row.password_hash))) throw new ApiError(403, 'FORBIDDEN', 'Current password is not right');
    const owns = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM tenant_users tu JOIN tenants t ON t.id = tu.tenant_id WHERE tu.user_id = ? AND tu.role = 'owner' AND tu.revoked_at IS NULL AND t.deleted_at IS NULL`).bind(u.id).first<{ n: number }>();
    if ((owns?.n ?? 0) > 0) throw new ApiError(409, 'CONFLICT', 'You own a shop. Download its data and close the shop first (Shop > Close shop).');
    const now = Date.now();
    await c.env.DB.batch([
      // nosemgrep: huhperks-tenant-write-without-tenant-id -- reviewed: account deletion ends the signed-in user's OWN memberships in every shop (user_id = the session user); no other user's rows are touched
      c.env.DB.prepare(`UPDATE tenant_users SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).bind(now, u.id),
      c.env.DB.prepare(`UPDATE users SET disabled_at = ?, email = ?, display_name = 'Deleted account', password_hash = 'disabled' WHERE id = ?`).bind(now, `deleted-${newId('x')}@deleted.invalid`, u.id),
      c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(u.id),
      c.env.DB.prepare(`DELETE FROM user_recovery_codes WHERE user_id = ?`).bind(u.id),
    ]);
    await destroySession(c);
    return c.json({ deleted: true });
  });

async function acceptInvite(c: Context<AppEnv>, tokenIn: string, bodyIn: Record<string, unknown>) {
    const inv = await findInvite(c.env.DB, tokenIn);
    let user = c.get('user');
    if (!user && authProviderName(c.env) !== 'native') throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first, then open the invite again.');
    if (!user) {
      const b = bodyIn;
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
}

/** HP-SEC-08 (v5): sign-in attempts per account (hashed email), on top of the per-IP limit: 10 per 15 minutes. */
async function accountLimit(c: Context<AppEnv>, email: string) {
  if (!email) return;
  const r = await hit(c.env.DB, `login-acct:${(await sha256Hex(`acct:${email}`)).slice(0, 32)}`, LIMITS.login.max, LIMITS.login.windowMs);
  if (!r.ok) {
    c.header('Retry-After', String(r.retryAfter));
    throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a moment and try again.', undefined, true);
  }
}

export const RECOVERY_CODES = 8;
const RECOVERY_RE = /^[A-Z0-9]{4}-?[A-Z0-9]{4}-?[A-Z0-9]{4}$/;
const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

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
