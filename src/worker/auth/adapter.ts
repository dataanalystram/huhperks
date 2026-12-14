/**
 * Auth adapter. Everything else in the app asks the adapter "who is this request?" and gets back a
 * HuhPerks user (a row in `users`). Roles, tenants, invites and every authorization decision stay in
 * HuhPerks/D1 regardless of the provider, so swapping providers never changes who can see what.
 *
 *  native (default): email + password, PBKDF2-SHA256 in WebCrypto, server-side sessions in D1 (EU).
 *  clerk:            Clerk-hosted sign-in. The Worker verifies Clerk's session JWT (RS256) with the
 *                    instance's PUBLIC JWT key — no Clerk secret is needed — and provisions a mirror
 *                    `users` row keyed by the Clerk user id. Clerk is a US processor (see docs).
 */
import type { Context } from 'hono';
import type { AppEnv, SessionUser } from '../http/types';
import type { Env } from '../env';
import { b64urlDecode } from '../lib/crypto';

export type AuthProviderName = 'native' | 'clerk';

export interface AuthAdapter {
  readonly name: AuthProviderName;
  /** Password sign-up/sign-in/password routes are served by HuhPerks only for `native`. */
  readonly ownsPasswords: boolean;
  currentUser(c: Context<AppEnv>): Promise<{ user: SessionUser; sessionRef: string } | null>;
}

export function authProviderName(env: Env): AuthProviderName {
  return env.AUTH_PROVIDER === 'clerk' ? 'clerk' : 'native';
}

// ------------------------------------------------------------------ Clerk session verification

const keyCache = new Map<string, Promise<CryptoKey>>();
function importSpki(pem: string): Promise<CryptoKey> {
  let k = keyCache.get(pem);
  if (!k) {
    const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PUBLIC KEY-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0));
    k = crypto.subtle.importKey('spki', der as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    keyCache.set(pem, k);
    k.catch(() => keyCache.delete(pem));
  }
  return k;
}

export interface ClerkClaims {
  sub: string;
  iss: string;
  exp: number;
  nbf?: number;
  iat?: number;
  azp?: string;
  sid?: string;
  email?: string;
  name?: string;
}

/**
 * Verify a Clerk session token. Returns claims or null. Checks: RS256 only, signature, exp/nbf with
 * 5 s skew, issuer (exact match to CLERK_ISSUER), authorized party (azp) = APP_ORIGIN when present.
 */
export async function verifyClerkToken(token: string, env: Pick<Env, 'CLERK_JWT_KEY' | 'CLERK_ISSUER' | 'APP_ORIGIN'>, now = Date.now()): Promise<ClerkClaims | null> {
  if (!env.CLERK_JWT_KEY || !env.CLERK_ISSUER) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const dec = new TextDecoder();
    const header = JSON.parse(dec.decode(b64urlDecode(parts[0]!))) as { alg?: string };
    if (header.alg !== 'RS256') return null;
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await importSpki(env.CLERK_JWT_KEY), b64urlDecode(parts[2]!) as BufferSource, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const c = JSON.parse(dec.decode(b64urlDecode(parts[1]!))) as ClerkClaims;
    const t = Math.floor(now / 1000);
    if (typeof c.exp !== 'number' || c.exp < t - 5) return null;
    if (typeof c.nbf === 'number' && c.nbf > t + 5) return null;
    if (c.iss !== env.CLERK_ISSUER) return null;
    if (c.azp && c.azp !== env.APP_ORIGIN) return null;
    if (typeof c.sub !== 'string' || !/^user_[A-Za-z0-9]+$/.test(c.sub)) return null;
    return c;
  } catch {
    return null;
  }
}

function cookie(c: Context<AppEnv>, name: string): string | null {
  const raw = c.req.header('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export const clerkAdapter: AuthAdapter = {
  name: 'clerk',
  ownsPasswords: false,
  async currentUser(c) {
    const bearer = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1];
    const token = bearer ?? cookie(c, '__session');
    if (!token) return null;
    const claims = await verifyClerkToken(token, c.env);
    if (!claims) return null;
    const email = (claims.email ?? '').toLowerCase();
    if (!email) return null; // the Clerk session token must be customised to include {"email": ...} (see docs)
    const id = `usr_clerk_${claims.sub.slice(5)}`;
    // Mirror row so tenant_users/audit foreign keys work. No password is stored for Clerk users.
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, 'external:clerk', ?, ?)
       ON CONFLICT(id) DO UPDATE SET email = excluded.email`,
    )
      .bind(id, email, (claims.name ?? email.split('@')[0] ?? 'Owner').slice(0, 60), Date.now())
      .run()
      .catch(() => undefined); // email already used by a native account -> treat as not signed in
    const row = await c.env.DB.prepare(`SELECT id, email, display_name FROM users WHERE id = ? AND disabled_at IS NULL`).bind(id).first<{ id: string; email: string; display_name: string }>();
    if (!row) return null;
    return { user: { id: row.id, email: row.email, displayName: row.display_name }, sessionRef: `clerk:${claims.sid ?? 'jwt'}` };
  },
};
