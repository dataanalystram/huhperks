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
    expect(p.objectId('ten_a', 'mbr_xyz')).toBe('3388000000022222222.huhperks_ten_a_mbr_xyz');
    expect(p.objectId('ten_a', 'mbr_xyz')).toBe(p.objectId('ten_a', 'mbr_xyz'));
    expect(p.classId('ten_a', 'prg_abc-123')).toBe('3388000000022222222.huhperks_ten_a_prg_abc-123');
    expect(p.classId('ten a/../x', 'prg?1')).toMatch(/^3388000000022222222\.huhperks_[A-Za-z0-9._-]+$/);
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
    expect((payload.payload as any).loyaltyObjects[0]).toEqual({ id: p.objectId('ten_a', 'mbr_xyz'), classId: p.classId('ten_a', 'prg_abc-123') });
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

  it('object: barcode QR = opaque card code, stamps as loyaltyPoints, rewards as secondary balance', () => {
    const o = provider(fetch).objectBody(program, member(9, 9)) as any;
    expect(o).toMatchObject({ id: '3388000000022222222.huhperks_ten_a_mbr_xyz', classId: '3388000000022222222.huhperks_ten_a_prg_abc-123', state: 'ACTIVE', accountId: 'HPABCDEFGHJK' });
    expect(o.barcode).toEqual({ type: 'QR_CODE', value: 'HPABCDEFGHJK', alternateText: 'HPABCDEFGHJK' });
    expect(o.secondaryLoyaltyPoints).toEqual({ label: 'Rewards', balance: { int: 1 } });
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
    const { f, calls } = fakeFetch((c) => new Response('{}', { status: c.method === 'PATCH' ? 404 : 200 }));
    const r = await provider(f).ensureClass(program);
    expect(r.ok).toBe(true);
    expect(calls.filter((x) => !x.url.includes('/token')).map((x) => x.method)).toEqual(['PATCH', 'POST']);
    const ins = calls.find((c) => c.method === 'POST' && c.url.endsWith('/loyaltyClass'))!;
    expect(ins.body).toMatchObject({ id: '3388000000022222222.huhperks_ten_a_prg_abc-123', issuerName: 'Shannon Street Barbers', reviewStatus: 'UNDER_REVIEW', countryCode: 'IE', hexBackgroundColor: '#c8553d' });
    expect(JSON.stringify(ins.body)).not.toContain('null'); // insert carries no clearing nulls
    expect((ins.body as any).programLogo.sourceUri.uri).toBe('https://perks.test/brand/wallet/logo-cup.png');
  });

  it('B1: deleting a card expires the pass AND clears the first name, text modules and messages (explicit nulls)', async () => {
    const { f, calls } = fakeFetch(() => Response.json({}));
    const r = await provider(f).expireObject({ tenantId: 'ten_a', memberId: 'mbr_xyz' });
    expect(r.ok).toBe(true);
    expect(calls.filter((c) => !c.url.includes('/token'))).toHaveLength(1);
    const c = calls.find((x) => x.method === 'PATCH')!;
    expect(c.url).toContain('/loyaltyObject/3388000000022222222.huhperks_ten_a_mbr_xyz');
    expect(c.body).toEqual({ state: 'EXPIRED', accountName: null, textModulesData: null, messages: null });
    // null must reach Google (JSON), not be dropped: Google clears a field only when the PATCH names it
    expect(Object.keys(c.body as object)).toEqual(['state', 'accountName', 'textModulesData', 'messages']);
  });

  it('B1: if Google refuses the cleared lists (400) the pass is still expired and the name still cleared', async () => {
    const { f, calls } = fakeFetch((_c, n) => (n === 1 ? new Response('{"error":{"message":"bad"}}', { status: 400 }) : Response.json({})));
    expect((await provider(f).expireObject({ tenantId: 'ten_a', memberId: 'mbr_xyz' })).ok).toBe(true);
    const patches = calls.filter((x) => x.method === 'PATCH');
    expect(patches).toHaveLength(2);
    expect(patches[1]!.body).toEqual({ state: 'EXPIRED', accountName: null });
  });

  it('expire: 404 (no pass at Google) counts as done; 5xx/429 are retryable', async () => {
    expect(await provider(fakeFetch(() => new Response('', { status: 404 })).f).expireObject({ tenantId: 't', memberId: 'm' })).toMatchObject({ ok: true });
    expect(await provider(fakeFetch(() => new Response('', { status: 503 })).f).expireObject({ tenantId: 't', memberId: 'm' })).toMatchObject({ ok: false, retryable: true });
    expect(await provider(fakeFetch(() => new Response('', { status: 429 })).f).expireObject({ tenantId: 't', memberId: 'm' })).toMatchObject({ ok: false, retryable: true });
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

  it('class carries shop settings: colours, hero, logo, merchant locations, review + website links, hours', () => {
    const p = provider(fetch);
    const body = p.classBody({ ...program, logoUrl: null, wallet: rich }) as any;
    expect(body.hexBackgroundColor).toBe('#1b2a41');
    expect(body.programName).toBe('Fade Club');
    expect(body.programLogo.sourceUri.uri).toBe('https://perks.test/brand/wallet/logo-scissors.png');
    // v3.2: a stamp card without theme art gets the generated stamp hero (the photo banner is kept for non-stamp kinds)
    expect(body.heroImage.sourceUri.uri).toMatch(/^https:\/\/perks\.test\/brand\/wallet\/gen\/v1\/s-1b2a41-e9b44c-[a-z]+-8-0\.png$/);
    const pts = p.classBody({ ...program, logoUrl: null, wallet: { ...rich, kind: 'points' } }) as any;
    expect(pts.heroImage.sourceUri.uri).toBe('https://perks.test/brand/wallet/hero-terrazzo.jpg');
    expect(body.merchantLocations).toEqual([{ latitude: 52.6638, longitude: -8.6267 }]);
    expect(body.locations).toBeUndefined(); // deprecated LatLongPoint list is not sent
    const ids = body.linksModuleData.uris.map((u: any) => u.id);
    expect(ids).toEqual(['booking', 'review', 'website', 'privacy']); // <= 4 URIs; the map link is the one left out here
    expect(body.linksModuleData.uris[1]).toMatchObject({ uri: 'https://g.page/r/abc/review', description: 'Google Review' });
    expect(body.textModulesData.map((t: any) => t.id)).toEqual(['reward', 'terms']); // 2 text modules max per pass
    expect(body.messages).toBeUndefined(); // a PATCH must never wipe messages already sent
  });

  it('no review link unless the owner switched the prompt on; line-art designs get the generated hero, never none', () => {
    const body = provider(fetch).classBody({ ...program, wallet: { ...rich, reviewUrl: null, heroImageUrl: null, locations: [] } }) as any;
    expect(body.linksModuleData.uris.map((u: any) => u.id)).not.toContain('review');
    expect(body.heroImage.sourceUri.uri).toContain('/brand/wallet/gen/v1/s-1b2a41-e9b44c-'); // v3.2: was null (bare pass, W7)
    expect(body.merchantLocations).toBeNull(); // PATCH clears Google's old list when the shop has no locations (W6)
  });

  it('addMessage on a class: reads, then POSTs addMessage with TEXT_AND_NOTIFY', async () => {
    const { f, calls } = fakeFetch((c) => (c.method === 'GET' ? Response.json({ messages: [{ id: 'old' }] }) : new Response('{}')));
    const p = provider(f);
    const id = p.classId('ten_a', 'prg_abc-123');
    const r = await p.addMessage({ type: 'class', id }, { id: 'cmp_1', header: 'Shannon Street Barbers', body: 'Half price Tuesday', notify: true });
    expect(r).toMatchObject({ ok: true, detail: 'message added with notification' });
    const api = calls.filter((x) => !x.url.includes('/token'));
    expect(api.map((x) => `${x.method} ${x.url.replace('https://wallet.test/v1', '')}`)).toEqual([
      `GET /loyaltyClass/${encodeURIComponent(id)}`,
      `POST /loyaltyClass/${encodeURIComponent(id)}/addMessage`,
    ]);
    expect(api[1]!.body).toEqual({ message: { id: 'cmp_1', header: 'Shannon Street Barbers', body: 'Half price Tuesday', messageType: 'TEXT_AND_NOTIFY' } });
  });

  it('addMessage on an object as plain TEXT, with an end date', async () => {
    const { f, calls } = fakeFetch((c) => (c.method === 'GET' ? Response.json({}) : new Response('{}')));
    const p = provider(f);
    const until = Date.UTC(2027, 0, 31, 23, 59, 59);
    const r = await p.addMessage({ type: 'object', id: p.objectId('ten_a', 'mbr_xyz') }, { id: 'cmp_2', header: 'H', body: 'B', notify: false, until });
    expect(r.ok).toBe(true);
    const post = calls.find((x) => x.url.endsWith('/addMessage'))!;
    expect(post.url).toContain('/loyaltyObject/');
    expect((post.body as any).message).toMatchObject({ messageType: 'TEXT', displayInterval: { end: { date: '2027-01-31T23:59:59.000Z' } } });
  });

  it('addMessage keeps at most MAX_MESSAGES (3): trims the oldest first', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}` }));
    const { f, calls } = fakeFetch((c) => (c.method === 'GET' ? Response.json({ messages: ten }) : new Response('{}')));
    const p = provider(f);
    await p.addMessage({ type: 'class', id: p.classId('ten_a', 'prg_abc-123') }, { id: 'new', header: 'H', body: 'B', notify: false });
    const patch = calls.find((x) => x.method === 'PATCH')!;
    expect((patch.body as any).messages.map((m: any) => m.id)).toEqual(['m8', 'm9']);
    // Google refuses a class PATCH without reviewStatus (400 seen on staging, 12 Dec 2026)
    expect((patch.body as any).reviewStatus).toBe('UNDER_REVIEW');
  });

  it('object message trim sends messages only (no class-only fields)', async () => {
    const ten = Array.from({ length: 4 }, (_, i) => ({ id: `m${i}` }));
    const { f, calls } = fakeFetch((c) => (c.method === 'GET' ? Response.json({ messages: ten }) : new Response('{}')));
    const p = provider(f);
    await p.addMessage({ type: 'object', id: p.objectId('ten_a', 'mbr_xyz') }, { id: 'new', header: 'H', body: 'B', notify: false });
    const patch = calls.find((x) => x.method === 'PATCH')!;
    expect(Object.keys(patch.body as any)).toEqual(['messages']);
  });

  it('notification quota: falls back to TEXT and says so', async () => {
    let posts = 0;
    const { f, calls } = fakeFetch((c) => {
      if (c.method === 'GET') return Response.json({});
      posts++;
      return posts === 1 ? Response.json({ error: { message: 'QuotaExceededException: notifications' } }, { status: 429 }) : new Response('{}');
    });
    const p = provider(f);
    const r = await p.addMessage({ type: 'object', id: p.objectId('ten_a', 'mbr_xyz') }, { id: 'cmp_3', header: 'H', body: 'B', notify: true });
    expect(r).toMatchObject({ ok: true });
    expect(r.detail).toMatch(/without notification/);
    const bodies = calls.filter((x) => x.url.endsWith('/addMessage')).map((x) => (x.body as any).message.messageType);
    expect(bodies).toEqual(['TEXT_AND_NOTIFY', 'TEXT']);
  });

  it('Google error text is summarised without the token', async () => {
    const { f } = fakeFetch(() => Response.json({ error: { message: 'Invalid image url' } }, { status: 400 }));
    const r = await provider(f).ensureClass(program);
    expect(r).toMatchObject({ ok: false, retryable: false });
    expect(r.detail).toContain('Invalid image url');
    expect(r.detail).not.toContain('ya29');
  });
  it('motion test: only a listed shop with a full card gets the GIF hero; everyone else keeps the static PNG', () => {
    const barber = { ...program, stampsRequired: 8, wallet: { kind: 'stamps', cardName: null, cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'scissors', fallbackLogoUrl: 'https://perks.test/l.png', heroImageUrl: null, website: null, reviewUrl: null, address: null, hours: null, locations: [] } };
    const listed = new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: 'm@test.iam.gserviceaccount.com', saKey: priv, envTag: 'stg', origin: 'https://perks.test', motionTenants: ['ten_a'] });
    const other = new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: 'm@test.iam.gserviceaccount.com', saKey: priv, envTag: 'stg', origin: 'https://perks.test' });
    expect((listed.objectBody(barber, member(8, 8)) as any).heroImage.sourceUri.uri).toMatch(/\/huhperks-full-motion\.gif$/);
    expect((listed.objectBody(barber, member(7, 7)) as any).heroImage.sourceUri.uri).toMatch(/\/huhperks-rings-07\.png$/);
    expect((other.objectBody(barber, member(8, 8)) as any).heroImage.sourceUri.uri).toMatch(/\/huhperks-rings-08\.png$/);
  });
});

const rich = {
  kind: 'stamps', cardName: 'Fade Club', cardColor: '#1B2A41', stampColor: '#E9B44C',
  fallbackLogoUrl: 'https://perks.test/brand/wallet/logo-scissors.png', heroImageUrl: 'https://perks.test/brand/wallet/hero-terrazzo.jpg',
  website: 'https://shannonbarbers.ie/', reviewUrl: 'https://g.page/r/abc/review', address: '1 Shannon St, Limerick', hours: 'Tue to Sat, 9 to 6',
  locations: [{ latitude: 52.6638, longitude: -8.6267 }],
};

