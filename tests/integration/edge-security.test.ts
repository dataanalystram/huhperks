/**
 * Cloudflare edge features: Turnstile on sign-up / sign-in / join, Workers Rate Limiting bindings, branded error pages.
 * Siteverify is answered by the fetchMock stub in apply-migrations.ts (test secret semantics).
 */
import { describe, expect, it } from 'vitest';
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { app } from '../../src/worker/index';
import { Client, cardToken, ownerWithShop, ORIGIN } from './client';

async function call(e: Record<string, unknown>, method: string, path: string, body?: unknown) {
  const ctx = createExecutionContext();
  const res = await app.fetch(
    new Request(`${ORIGIN}${path}`, { method, headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '10.9.9.9' }, body: body ? JSON.stringify(body) : undefined }),
    { ...env, ...e } as never,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text, headers: res.headers };
}

describe('Turnstile', () => {
  it('sign-up without a token is refused and creates no account', async () => {
    const r = await new Client().post('/api/auth/signup', { email: 'bot@example.test', password: 'long-enough-pw', turnstileToken: '' });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('HUMAN_CHECK_FAILED');
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE email = 'bot@example.test'`).first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it('sign-in with a token Siteverify rejects is refused (403)', async () => {
    await new Client().post('/api/auth/signup', { email: 'ts@example.test', password: 'long-enough-pw' });
    const r = await new Client().post('/api/auth/login', { email: 'ts@example.test', password: 'long-enough-pw', turnstileToken: 'turnstile-fail' });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('HUMAN_CHECK_FAILED');
    expect(r.headers.get('set-cookie')).toBeNull();
    expect((await new Client().post('/api/auth/login', { email: 'ts@example.test', password: 'long-enough-pw' })).status).toBe(200);
  });

  it('join without a token creates no card', async () => {
    const o = await ownerWithShop('Turnstile Barbers');
    const t = cardToken();
    const r = await new Client().post(`/api/public/join/${o.joinCode}`, { cardToken: t, turnstileToken: '' });
    expect(r.status).toBe(400);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ?`).bind(o.tid).first<{ n: number }>();
    expect(n?.n).toBe(0);
    expect((await new Client().post(`/api/public/join/${o.joinCode}`, { cardToken: t })).status).toBe(201);
  });

  it('the join payload and /api/config carry the public site key', async () => {
    const o = await ownerWithShop('Key Cafe');
    expect((await new Client().get(`/api/public/join/${o.joinCode}`)).json.turnstileSiteKey).toBe('1x00000000000000000000AA');
    expect((await new Client().get('/api/config')).json.turnstileSiteKey).toBe('1x00000000000000000000AA');
  });

  it('production refuses test keys and a missing secret: fails closed with 503, hides the site key', async () => {
    for (const e of [
      { APP_ENV: 'production' },
      { APP_ENV: 'production', TURNSTILE_SECRET_KEY: undefined, TURNSTILE_SITE_KEY: 'real-site-key' },
    ]) {
      const r = await call(e, 'POST', '/api/auth/login', { email: 'x@example.test', password: 'whatever-123', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
      expect(r.status).toBe(503);
      expect(r.json.error.code).toBe('HUMAN_CHECK_UNAVAILABLE');
      expect((await call(e, 'GET', '/api/config')).json.turnstileSiteKey).toBeNull();
    }
  });

  it('CSP allows only the Turnstile origin for scripts and frames', async () => {
    const csp = (await new Client().get('/api/config')).headers.get('content-security-policy') ?? '';
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain('frame-src https://challenges.cloudflare.com');
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe('Workers Rate Limiting bindings', () => {
  const deny = { limit: async () => ({ success: false }) };
  const allow = { limit: async () => ({ success: true }) };

  it('RL_AUTH blocks sign-in and sign-up before any work', async () => {
    const a = await call({ RL_AUTH: deny }, 'POST', '/api/auth/login', { email: 'x@example.test', password: 'whatever-123', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(a.status).toBe(429);
    expect(a.headers.get('retry-after')).toBe('60');
    expect((await call({ RL_AUTH: deny }, 'POST', '/api/auth/signup', { email: 'rl@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' })).status).toBe(429);
    expect((await call({ RL_AUTH: allow }, 'POST', '/api/auth/signup', { email: 'rl2@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' })).status).toBe(201);
  });

  it('RL_JOIN blocks joins', async () => {
    const o = await ownerWithShop('RL Join');
    const r = await call({ RL_JOIN: deny }, 'POST', `/api/public/join/${o.joinCode}`, { cardToken: cardToken(), turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(r.status).toBe(429);
  });
});

describe('branded error pages', () => {
  it('non-API 404 is an HTML page with no request details', async () => {
    const r = await call({}, 'GET', '/media/not-an-id');
    expect(r.status).toBe(404);
    expect(r.headers.get('content-type')).toContain('text/html');
    expect(r.text).toContain('HuhPerks');
    expect(r.text).toContain("couldn't find that page");
    expect(r.text).not.toContain('not-an-id');
  });
  it('API 404 stays JSON', async () => {
    const r = await call({}, 'GET', '/api/nope');
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
  });
});
