// B8 (real Wallet test): staging's intermittent signup 500 was a transient D1 error ("...storage caused object to be
// reset"). The real Worker, with a D1 that fails the account insert once like that, now answers 201.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../../src/worker/index';
import type { Env } from '../../src/worker/env';
import { ORIGIN, TEST_TOKEN } from './client';

const RESET = 'D1_ERROR: Internal error while starting up D1 DB storage caused object to be reset; reference = test';

/** env.DB, except the first statement matching `match` throws the transient error (before or after it runs). */
function flakyDb(match: RegExp, when: 'before' | 'after') {
  let left = 1;
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement =>
    new Proxy(stmt, {
      get(t, k) {
        if (k === 'bind') return (...a: unknown[]) => wrap(t.bind(...a), sql);
        if ((k === 'run' || k === 'first' || k === 'all') && match.test(sql)) {
          return async (...a: unknown[]) => {
            if (left > 0 && when === 'before') { left--; throw new Error(RESET); }
            const r = await (t[k] as (...x: unknown[]) => Promise<unknown>).apply(t, a);
            if (left > 0 && when === 'after') { left--; throw new Error(RESET); }
            return r;
          };
        }
        const v = Reflect.get(t, k);
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
  return new Proxy(env.DB, {
    get(t, k) {
      if (k === 'prepare') return (sql: string) => wrap(t.prepare(sql), sql);
      const v = Reflect.get(t, k);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

async function signup(db: D1Database, email: string) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`${ORIGIN}/api/auth/signup`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': `10.9.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, password: 'correct-horse-9', displayName: 'Owner', turnstileToken: TEST_TOKEN }),
    }),
    { ...(env as unknown as Env), DB: db } as Env,
    ctx,
  );
  const json = await res.json<any>();
  await waitOnExecutionContext(ctx);
  return { status: res.status, json, cookie: res.headers.get('set-cookie') };
}

describe('B8: signup survives a transient D1 error', () => {
  for (const [what, match, when] of [
    ['account insert fails before it runs', /INSERT INTO users/, 'before'],
    ['account insert commits but the answer is lost', /INSERT INTO users/, 'after'],
    ['session insert fails', /INSERT INTO sessions/, 'before'],
    ['rate-limit counter fails', /INSERT INTO rate_limits/, 'before'],
  ] as const) {
    it(`${what}: 201, one account, signed in`, async () => {
      const email = `b8.${Math.random().toString(36).slice(2, 8)}@example.test`;
      const r = await signup(flakyDb(match, when), email);
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(r.cookie).toMatch(/hp_session=/);
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE email = ?`).bind(email).first<{ n: number }>();
      expect(n!.n).toBe(1);
    });
  }
  it('a real duplicate email is still 409', async () => {
    const email = `b8dup.${Math.random().toString(36).slice(2, 8)}@example.test`;
    expect((await signup(env.DB, email)).status).toBe(201);
    expect((await signup(env.DB, email)).status).toBe(409);
  });
});
