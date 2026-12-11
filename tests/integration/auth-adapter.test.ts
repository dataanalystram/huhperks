/** Clerk adapter: networkless RS256 verification + user mirroring. Synthetic keys only. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { app } from '../../src/worker/index';
import { verifyClerkToken } from '../../src/worker/auth/adapter';
import { signJwtRS256 } from '../../src/worker/wallet/jwt';
import { TEMPLATES } from '../../src/shared/program';

let priv = '';
let pub = '';
let otherPriv = '';
const ISS = 'https://clerk.synthetic.test';
const ORIGIN = 'https://perks.test';
const pem = (der: ArrayBuffer, label: string) => `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...new Uint8Array(der))).replace(/(.{64})/g, '$1\n')}\n-----END ${label}-----\n`;
async function kp() {
  return (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
}
beforeAll(async () => {
  const a = await kp();
  priv = pem((await crypto.subtle.exportKey('pkcs8', a.privateKey)) as ArrayBuffer, 'PRIVATE KEY');
  pub = pem((await crypto.subtle.exportKey('spki', a.publicKey)) as ArrayBuffer, 'PUBLIC KEY');
  const b = await kp();
  otherPriv = pem((await crypto.subtle.exportKey('pkcs8', b.privateKey)) as ArrayBuffer, 'PRIVATE KEY');
});
const cenv = () => ({ ...env, AUTH_PROVIDER: 'clerk', CLERK_JWT_KEY: pub, CLERK_ISSUER: ISS, CLERK_PUBLISHABLE_KEY: 'pk_test_synthetic' }) as never;
const now = () => Math.floor(Date.now() / 1000);
const tok = (over: Record<string, unknown> = {}, key = priv) => signJwtRS256({ sub: 'user_2abcSYNTH', iss: ISS, exp: now() + 60, nbf: now() - 1, azp: ORIGIN, sid: 'sess_1', email: 'Owner@Example.test', ...over }, key);

async function call(method: string, path: string, token?: string, body?: unknown, extra: Record<string, string> = {}) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { origin: ORIGIN, 'content-type': 'application/json', ...(token ? { cookie: `__session=${token}` } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined }), cenv(), ctx);
  await waitOnExecutionContext(ctx);
  return { status: res.status, json: (await res.json()) as any };
}

describe('Clerk adapter', () => {
  it('valid token -> signed in; mirror user row; can create a shop', async () => {
    const t = await tok();
    const me = await call('GET', '/api/auth/me', t);
    expect(me.json.user).toMatchObject({ id: 'usr_clerk_2abcSYNTH', email: 'owner@example.test' });
    const shop = await call('POST', '/api/shops', t, { program: TEMPLATES.cafe.defaults }, { 'idempotency-key': 'clerk-shop-0001' });
    expect(shop.status).toBe(201);
    const cfg = await call('GET', '/api/config');
    expect(cfg.json.auth).toEqual({ provider: 'clerk', clerkPublishableKey: 'pk_test_synthetic' });
  });
  it('rejects tampered, expired, wrong-issuer, wrong-azp, wrong-key, HS256 and email-less tokens', async () => {
    const e = { CLERK_JWT_KEY: pub, CLERK_ISSUER: ISS, APP_ORIGIN: ORIGIN };
    expect(await verifyClerkToken(await tok(), e)).not.toBeNull();
    expect(await verifyClerkToken(await tok({ exp: now() - 60 }), e)).toBeNull();
    expect(await verifyClerkToken(await tok({ nbf: now() + 120 }), e)).toBeNull();
    expect(await verifyClerkToken(await tok({ iss: 'https://evil.test' }), e)).toBeNull();
    expect(await verifyClerkToken(await tok({ azp: 'https://evil.test' }), e)).toBeNull();
    expect(await verifyClerkToken(await tok({}, otherPriv), e)).toBeNull();
    const t = await tok();
    const [h, p, s] = t.split('.');
    const forged = btoa(JSON.stringify({ sub: 'user_2OTHER', iss: ISS, exp: now() + 60 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    expect(await verifyClerkToken(`${h}.${forged}.${s}`, e)).toBeNull();
    const hs = `${btoa(JSON.stringify({ alg: 'HS256' })).replace(/=+$/, '')}.${p}.${s}`;
    expect(await verifyClerkToken(hs, e)).toBeNull();
    expect((await call('GET', '/api/auth/me', await tok({ email: undefined }))).json.user).toBeNull();
  });
  it('password endpoints are disabled when Clerk is the provider', async () => {
    expect((await call('POST', '/api/auth/signup', undefined, { email: 'a@example.test', password: 'long-enough-pw' })).status).toBe(404);
    expect((await call('POST', '/api/auth/login', undefined, { email: 'a@example.test', password: 'long-enough-pw' })).status).toBe(404);
  });
  it('a native session cookie is ignored in clerk mode', async () => {
    const r = await call('GET', '/api/auth/me', undefined, undefined, { cookie: '__Host-hp_session=' + 'a'.repeat(43) });
    expect(r.json.user).toBeNull();
  });
});
