import { describe, expect, it } from 'vitest';
import { hashPassword, humanCode, id, token, verifyPassword } from '../../src/worker/lib/crypto';

describe('crypto helpers', () => {
  it('token is 43 url-safe chars', () => {
    const t = token();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(token()).not.toBe(t);
  });
  it('id has prefix', () => {
    expect(id('mbr')).toMatch(/^mbr_[A-Za-z0-9_-]{22}$/);
  });
  it('human code avoids ambiguous characters', () => {
    for (let i = 0; i < 200; i++) expect(humanCode(10)).toMatch(/^[ABCDEFGHJKMNPQRSTVWXYZ2-9]{10}$/);
  });
  it('password hash round-trip and rejects wrong password', async () => {
    const h = await hashPassword('correct horse battery', 2000);
    expect(h.startsWith('pbkdf2-sha256$2000$')).toBe(true);
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2-sha256$999999999$a$b')).toBe(false);
  });
});
