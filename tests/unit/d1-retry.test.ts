// B8 (real Wallet test): an owner signup failed once with a transient D1 error (500). The write is now retried, and a
// retry after a lost answer never turns into a false "email already has an account".
import { describe, expect, it } from 'vitest';
import { isTransientD1Error, withD1Retry } from '../../src/worker/lib/d1-retry';
import { insertUser } from '../../src/worker/routes/auth';

const STAGING_ERROR = 'D1_ERROR: Internal error while starting up D1 DB storage caused object to be reset; reference = x';

/** A tiny in-memory users table behind the D1 calls insertUser makes, with scripted failures. */
function fakeDb(script: { failBeforeWrite?: number; failAfterWrite?: number; error?: string } = {}) {
  const rows: { id: string; email: string }[] = [];
  let inserts = 0;
  const db = {
    prepare(sql: string) {
      return {
        bind(...a: unknown[]) {
          return {
            async run() {
              inserts++;
              if (inserts <= (script.failBeforeWrite ?? 0)) throw new Error(script.error ?? STAGING_ERROR);
              const [id, email] = a as [string, string];
              const dup = rows.some((r) => r.email === email);
              if (!dup) rows.push({ id, email });
              if (inserts <= (script.failBeforeWrite ?? 0) + (script.failAfterWrite ?? 0)) throw new Error(STAGING_ERROR); // committed, answer lost
              return { meta: { changes: dup ? 0 : 1 } };
            },
            async first() {
              expect(sql).toMatch(/SELECT 1 FROM users WHERE id = \? AND email = \?/);
              const [id, email] = a as [string, string];
              return rows.some((r) => r.id === id && r.email === email) ? { 1: 1 } : null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
  return { db, rows, inserts: () => inserts };
}
const user = (id = 'usr_a', email = 'a@example.test') => ({ id, email, passwordHash: 'h', displayName: 'A', now: 1 });

describe('D1 transient retry', () => {
  it('recognises the staging message and the other documented transient errors, nothing else', () => {
    expect(isTransientD1Error(new Error(STAGING_ERROR))).toBe(true);
    expect(isTransientD1Error(new Error('D1_ERROR: Network connection lost.'))).toBe(true);
    expect(isTransientD1Error(new Error('D1_ERROR: UNIQUE constraint failed: users.email'))).toBe(false);
    expect(isTransientD1Error(new Error('no such table: users'))).toBe(false);
  });
  it('retries a transient error, gives up after the bounded tries, never retries a real error', async () => {
    let n = 0;
    expect(await withD1Retry(async () => { if (++n < 3) throw new Error(STAGING_ERROR); return 'ok'; }, [0, 0])).toBe('ok');
    n = 0;
    await expect(withD1Retry(async () => { n++; throw new Error(STAGING_ERROR); }, [0, 0])).rejects.toThrow(/reset/);
    expect(n).toBe(3);
    n = 0;
    await expect(withD1Retry(async () => { n++; throw new Error('UNIQUE constraint failed'); }, [0, 0])).rejects.toThrow(/UNIQUE/);
    expect(n).toBe(1);
  });
});

describe('signup insertUser (B8)', () => {
  it('a transient error on the insert: retried, account created once', async () => {
    const f = fakeDb({ failBeforeWrite: 1 });
    expect(await insertUser(f.db, user())).toBe('created');
    expect(f.rows).toHaveLength(1);
    expect(f.inserts()).toBe(2);
  });
  it('the insert committed but its answer was lost: the retry finds its own row, still created (no false 409)', async () => {
    const f = fakeDb({ failAfterWrite: 1 });
    expect(await insertUser(f.db, user())).toBe('created');
    expect(f.rows).toHaveLength(1);
  });
  it('a real existing email is still "exists"', async () => {
    const f = fakeDb();
    expect(await insertUser(f.db, user('usr_a'))).toBe('created');
    expect(await insertUser(f.db, user('usr_b'))).toBe('exists');
  });
});
