import { generateKeyPairSync, createVerify } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { GoogleWalletProvider, classify } from '../../src/worker/wallet/google';
import { decodeJwt, pemToPkcs8, signJwtRS256 } from '../../src/worker/wallet/jwt';
import { cardView } from '../../src/shared/rules';
import type { MemberSnapshot, ProgramSnapshot } from '../../src/worker/wallet/provider';

// Throwaway key generated per test run. Never a real service-account key.
let priv = '';
let pub = '';
beforeAll(() => {
  const kp = generateKeyPairSync('rsa', { modulusLength: 2048 });
  priv = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  pub = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();
});

function verify(jwt: string): boolean {
  const [h, p, s] = jwt.split('.');
  const v = createVerify('RSA-SHA256');
  v.update(`${h}.${p}`);
  return v.verify(pub, Buffer.from(s!.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
}

const program: ProgramSnapshot = {
  tenantId: 'ten_a', programId: 'prg_abc-123', revisionId: 'rev_1', revision: 1,
  template: 'barber', shopName: 'Shannon Street Barbers', accent: '#C8553D', stampIcon: 'scissors',
  stampsRequired: 8, rewardText: 'Free skin fade', rewardTerms: 'One stamp per paid cut. No cash value.',
  bookingUrl: 'https://book.example.ie', logoUrl: null, privacyUrl: 'https://perks.test/privacy',
};
const member = (stamps: number, version: number): MemberSnapshot => ({
  tenantId: 'ten_a', memberId: 'mbr_xyz', memberCode: 'HPABCDEFGHJK', stamps, version, view: cardView(stamps, 8),
});

type Call = { method: string; url: string; body?: unknown };
function fakeFetch(script: (c: Call, n: number) => Response) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { method: init?.method ?? 'GET', url: String(input), body: init?.body ? (typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : init.body) : undefined };
    calls.push(c);
    if (c.url.includes('/token')) return Response.json({ access_token: 'ya29.test', expires_in: 3600 });
    return script(c, calls.filter((x) => !x.url.includes('/token')).length);
  }) as typeof fetch;
  return { f, calls };
}

function provider(f: typeof fetch, email = `sa-${Math.random()}@test.iam.gserviceaccount.com`) {
  return new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: email, saKey: priv, envTag: 'stg', origin: 'https://perks.test', apiBase: 'https://wallet.test/v1', tokenUrl: 'https://oauth.test/token', fetchImpl: f });
}

describe('JWT RS256', () => {
  it('signs a verifiable token', async () => {
    const jwt = await signJwtRS256({ a: 1 }, priv);
    expect(verify(jwt)).toBe(true);
    expect(decodeJwt(jwt).header).toMatchObject({ alg: 'RS256', typ: 'JWT' });
  });
  it('accepts keys with literal \\n (as pasted from JSON)', async () => {
    const escaped = priv.replace(/\n/g, '\\n');
    expect(verify(await signJwtRS256({ a: 1 }, escaped))).toBe(true);
  });
  it('rejects PKCS#1 keys with a clear message', () => {
    expect(() => pemToPkcs8('-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----')).toThrow(/PKCS#8/);
  });
});

describe('Google Wallet adapter', () => {
  it('stable ids: same member -> same object id; ids are issuer-prefixed and safe', () => {
    const p = provider(fetch);
    expect(p.objectId('mbr_xyz')).toBe('3388000000022222222.hp-stg-mbr_xyz');
    expect(p.objectId('mbr_xyz')).toBe(p.objectId('mbr_xyz'));
    expect(p.classId('prg_abc-123')).toMatch(/^3388000000022222222\.hp-stg-[A-Za-z0-9._-]+$/);
  });

  it('save link is a signed savetowallet JWT referencing the object', async () => {
    const { f } = fakeFetch(() => new Response('{}'));
    const p = provider(f);
    const url = await p.saveUrl(program, member(0, 0));
    expect(url.startsWith('https://pay.google.com/gp/v/save/')).toBe(true);
    const jwt = url.split('/').pop()!;
    expect(verify(jwt)).toBe(true);
    const { payload } = decodeJwt(jwt);
    expect(payload).toMatchObject({ aud: 'google', typ: 'savetowallet', origins: ['https://perks.test'] });
    expect((payload.payload as any).loyaltyObjects[0]).toEqual({ id: p.objectId('mbr_xyz'), classId: p.classId('prg_abc-123') });
  });

  it('token request is a signed JWT-bearer assertion with the issuer scope', async () => {
    const { f, calls } = fakeFetch(() => new Response('{}', { status: 200 }));
    await provider(f).verifyIssuer();
    const tok = calls.find((c) => c.url.includes('/token'))!;
    const form = new URLSearchParams(tok.body as string);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const a = form.get('assertion')!;
    expect(verify(a)).toBe(true);
    expect(decodeJwt(a).payload).toMatchObject({ scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth.test/token' });
  });

  it('upsert PATCHes an existing object with the current balance', async () => {
    const { f, calls } = fakeFetch(() => new Response('{}', { status: 200 }));
    const r = await provider(f).upsertObject(program, member(3, 3));
    expect(r.ok).toBe(true);
    const c = calls.filter((x) => !x.url.includes('/token'));
    expect(c).toHaveLength(1);
    expect(c[0]!.method).toBe('PATCH');
    expect((c[0]!.body as any).loyaltyPoints.balance.string).toBe('3/8');
    expect((c[0]!.body as any).barcode).toMatchObject({ type: 'QR_CODE', value: 'HPABCDEFGHJK' });
    expect(JSON.stringify(c[0]!.body)).not.toMatch(/@|phone|email/i);
  });

  it('upsert inserts when the object does not exist yet (404 -> POST)', async () => {
    const { f, calls } = fakeFetch((c) => new Response('{}', { status: c.method === 'PATCH' ? 404 : 200 }));
    const r = await provider(f).upsertObject(program, member(8, 9));
    expect(r.ok).toBe(true);
    expect(calls.filter((x) => !x.url.includes('/token')).map((x) => x.method)).toEqual(['PATCH', 'POST']);
  });

  it('class update falls back to insert on 404 and sends required fields', async () => {
    const { f, calls } = fakeFetch((c) => new Response('{}', { status: c.method === 'PUT' ? 404 : 200 }));
    const r = await provider(f).ensureClass(program);
    expect(r.ok).toBe(true);
    const ins = calls.find((c) => c.method === 'POST' && c.url.endsWith('/loyaltyClass'))!;
    expect(ins.body).toMatchObject({ issuerName: 'Shannon Street Barbers', reviewStatus: 'UNDER_REVIEW', countryCode: 'IE', hexBackgroundColor: '#C8553D' });
    expect((ins.body as any).programLogo.sourceUri.uri).toBe('https://perks.test/brand/stamp-barber.png');
  });

  it('classifies 429/5xx as retryable and 4xx as permanent', async () => {
    expect(classify(429, '').retryable).toBe(true);
    expect(classify(503, '').retryable).toBe(true);
    expect(classify(400, '').retryable).toBe(false);
    expect(classify(403, '').retryable).toBe(false);
    const { f } = fakeFetch(() => new Response('{}', { status: 503 }));
    expect(await provider(f).upsertObject(program, member(1, 1))).toMatchObject({ ok: false, retryable: true });
    const { f: f2 } = fakeFetch(() => new Response('{}', { status: 403 }));
    expect(await provider(f2).upsertObject(program, member(1, 1))).toMatchObject({ ok: false, retryable: false });
  });

  it('network errors are retryable, never thrown', async () => {
    const f = (async (u: RequestInfo | URL) => {
      if (String(u).includes('/token')) return Response.json({ access_token: 't', expires_in: 3600 });
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect(await provider(f).upsertObject(program, member(1, 1))).toMatchObject({ ok: false, retryable: true });
  });

  it('refreshes the access token once on 401', async () => {
    let n = 0;
    const { f, calls } = fakeFetch(() => new Response('{}', { status: ++n === 1 ? 401 : 200 }));
    const r = await provider(f).upsertObject(program, member(1, 1));
    expect(r.ok).toBe(true);
    expect(calls.filter((c) => c.url.includes('/token')).length).toBe(2);
  });

  it('error detail never contains the access token', async () => {
    const { f } = fakeFetch(() => new Response('{"error":"bad"}', { status: 400 }));
    const r = await provider(f).upsertObject(program, member(1, 1));
    expect(r.detail).not.toContain('ya29');
  });
});
