/**
 * LIVE security tests against HuhPerks STAGING (synthetic data only).
 *
 *   STAGING_URL=https://huhperks-staging.somarajuramprasadie.workers.dev node --test tests/security/staging-live.test.mjs
 *
 * Zero dependencies (node:test + fetch, Node >= 20). Never point this at production: it creates
 * synthetic owners/shops/staff/cards (emails on the reserved .invalid TLD, shop names "SECTEST …").
 * Signup is rate-limited to 5/hour per IP on the server, and this suite uses 2 signups per run.
 *
 * What it proves, on the deployed Worker (not on mocks):
 *  1. Shop A's owner/staff cannot read or act on shop B (and vice versa): every foreign call is 404.
 *  2. Staff cannot do owner actions (403), but can look up and stamp at their own shop.
 *  3. The public counter QR (join code) never awards a stamp, however often it is opened or posted.
 *  4. A customer card link grants no staff authority (no session, no lookup, no stamping).
 *  5. CSRF: state-changing calls without the app Origin are refused.
 *  6. The deployed JS bundle and HTML contain no secrets, and no source maps are served.
 *  7. Security headers and session-cookie flags are present.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev').replace(/\/$/, '');
if (/perks\.huhbyteai\.com/.test(BASE)) throw new Error('Refusing to run live security tests against production');
// Staging runs Cloudflare's public always-pass Turnstile TEST secret, so the real Siteverify endpoint accepts any
// non-empty token. This is how the widget's own test mode behaves; production uses a real widget and refuses test keys.
const TURNSTILE_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const HUMAN_PATH = /^\/api\/(auth\/(signup|login)|public\/join\/)/;
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

class Client {
  cookie = '';
  setCookieRaw = '';
  async req(method, path, body, headers = {}) {
    const h = { origin: BASE, ...headers };
    if (this.cookie) h.cookie = this.cookie;
    let payload;
    if (method === 'POST' && body && typeof body === 'object' && HUMAN_PATH.test(path) && !('turnstileToken' in body)) {
      body = { ...body, turnstileToken: TURNSTILE_TEST_TOKEN };
    }
    if (body !== undefined) {
      payload = JSON.stringify(body);
      h['content-type'] ??= 'application/json';
    }
    const res = await fetch(`${BASE}${path}`, { method, headers: h, body: payload, redirect: 'manual' });
    const sets = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const s of sets) {
      const m = /^(__Host-hp_session|hp_session)=([^;]*)/.exec(s);
      if (m) {
        this.setCookieRaw = s;
        this.cookie = m[2] && !/Max-Age=0/i.test(s) ? `${m[1]}=${m[2]}` : '';
      }
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  get(p, h) { return this.req('GET', p, undefined, h); }
  post(p, b = {}, h) { return this.req('POST', p, b, h); }
  put(p, b = {}, h) { return this.req('PUT', p, b, h); }
}

let seq = 0;
const idem = () => ({ 'idempotency-key': `sec-${RUN}-${++seq}` });
function b64url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const cardToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

const program = (shopName) => ({
  template: 'barber',
  shopName,
  accent: '#C8553D',
  stampIcon: 'scissors',
  stampsRequired: 3,
  rewardText: 'Free synthetic cut',
  rewardTerms: 'Synthetic security-test shop. Not a real business. No cash value.',
  bookingUrl: null,
});

async function ownerWithShop(label) {
  const c = new Client();
  const email = `sec-${label}-${RUN}@huhperks-sectest.invalid`;
  const s = await c.post('/api/auth/signup', { email, password: `pw-${RUN}-${label}-long`, displayName: `SECTEST ${label}` });
  assert.equal(s.status, 201, `signup ${label}: ${s.status} ${s.text}`);
  const shop = await c.post('/api/shops', { program: program(`SECTEST ${label} ${RUN}`.slice(0, 40)) }, idem());
  assert.equal(shop.status, 201, `shop ${label}: ${shop.status} ${shop.text}`);
  const tid = shop.json.tenantId;
  const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
  assert.equal(st.status, 200, `status ${label}: ${st.status} ${st.text}`);
  return { c, email, tid, locationId: shop.json.locationId, joinCode: st.json.program.joinCode };
}

async function joinedCustomer(joinCode) {
  const cust = new Client();
  const token = cardToken();
  const j = await cust.post(`/api/public/join/${joinCode}`, { cardToken: token });
  assert.equal(j.status, 201, `join: ${j.status} ${j.text}`);
  return { cust, token, code: j.json.card.memberCode };
}

let A, B, staffA, custA, custB, memberA, memberB, visitA;

before(async () => {
  A = await ownerWithShop('A');
  B = await ownerWithShop('B');
  custA = await joinedCustomer(A.joinCode);
  custB = await joinedCustomer(B.joinCode);
  memberA = (await A.c.post(`/api/t/${A.tid}/lookup`, { code: custA.code })).json.member.id;
  memberB = (await B.c.post(`/api/t/${B.tid}/lookup`, { code: custB.code })).json.member.id;
  // Staff for shop A via a real invite.
  const inv = await A.c.post(`/api/t/${A.tid}/invites`, { label: 'SECTEST chair' });
  assert.equal(inv.status, 201, inv.text);
  const tok = inv.json.inviteUrl.split('#')[1];
  const s = new Client();
  const acc = await s.post(`/api/auth/invite/${tok}/accept`, { email: `sec-staff-${RUN}@huhperks-sectest.invalid`, password: `pw-${RUN}-staff-long`, displayName: 'SECTEST staff' });
  assert.equal(acc.status, 200, `invite accept: ${acc.status} ${acc.text}`);
  staffA = s;
  // One real visit at A by staff, for reversal probes.
  const v = await staffA.post(`/api/t/${A.tid}/visits`, { memberId: memberA, checkoutRef: `chk-${RUN}-1` }, idem());
  assert.equal(v.status, 201, `staff visit: ${v.status} ${v.text}`);
  visitA = v.json.visit.id;
});

after(async () => {
  // Remove the synthetic customer cards (the synthetic shops stay on staging; see docs/security/LIVE-TESTS.md).
  for (const cu of [custA, custB]) if (cu) await cu.cust.post('/api/public/card/delete', { cardToken: cu.token }).catch(() => {});
});

// ---------------------------------------------------------------- 1. cross-tenant isolation
test('shop B owner cannot read shop A (every foreign read is 404)', async () => {
  for (const p of ['program', 'locations', 'staff', 'activity', 'dashboard', 'audit', 'export', 'export?format=csv']) {
    const r = await B.c.get(`/api/t/${A.tid}/${p}`);
    assert.equal(r.status, 404, `GET ${p} -> ${r.status}`);
  }
});

test('shop B owner cannot act on shop A', async () => {
  const calls = [
    ['POST', 'lookup', { code: custA.code }],
    ['POST', 'visits', { memberId: memberA, checkoutRef: `x-${RUN}` }, idem()],
    ['POST', `visits/${visitA}/reverse`, { reason: 'cross-tenant probe' }],
    ['POST', 'redemptions', { memberId: memberA, redemptionRef: `r-${RUN}` }, idem()],
    ['PUT', 'program', { program: program('Hijacked') }],
    ['POST', 'program/status', { status: 'paused' }],
    ['POST', 'invites', { label: 'evil' }],
    ['POST', 'locations', { name: 'evil' }],
    ['POST', `members/${memberA}/delete`, {}],
    ['POST', 'wallet/retry', {}],
    ['POST', 'wallet/process', {}],
  ];
  for (const [m, p, b, h] of calls) {
    const r = await B.c.req(m, `/api/t/${A.tid}/${p}`, b, h);
    assert.equal(r.status, 404, `${m} ${p} -> ${r.status} ${r.text}`);
  }
});

test("shop B cannot reach shop A's card or visit through B's own tenant path", async () => {
  const look = await B.c.post(`/api/t/${B.tid}/lookup`, { code: custA.code });
  assert.equal(look.status, 404, `lookup A code in B -> ${look.status}`);
  const stamp = await B.c.post(`/api/t/${B.tid}/visits`, { memberId: memberA, checkoutRef: `x2-${RUN}` }, idem());
  assert.equal(stamp.status, 404, `stamp A member in B -> ${stamp.status}`);
  const red = await B.c.post(`/api/t/${B.tid}/redemptions`, { memberId: memberA, redemptionRef: `r2-${RUN}` }, idem());
  assert.equal(red.status, 404, `redeem A member in B -> ${red.status}`);
  const rev = await B.c.post(`/api/t/${B.tid}/visits/${visitA}/reverse`, { reason: 'probe' });
  assert.equal(rev.status, 404, `reverse A visit in B -> ${rev.status}`);
  const del = await B.c.post(`/api/t/${B.tid}/members/${memberA}/delete`, {});
  assert.equal(del.status, 404, `delete A member in B -> ${del.status}`);
  // A's card is untouched.
  const a = await A.c.post(`/api/t/${A.tid}/lookup`, { code: custA.code });
  assert.equal(a.json.member.stamps, 1);
});

test("B's export and activity contain nothing from A", async () => {
  const ex = await B.c.get(`/api/t/${B.tid}/export`);
  assert.equal(ex.status, 200);
  const blob = ex.text;
  for (const needle of [A.tid, memberA, visitA, A.joinCode]) assert.ok(!blob.includes(needle), `B export leaks ${needle}`);
  const act = await B.c.get(`/api/t/${B.tid}/activity`);
  assert.ok(!act.text.includes(memberA));
});

test('staff of A cannot act on shop B', async () => {
  const r1 = await staffA.post(`/api/t/${B.tid}/lookup`, { code: custB.code });
  assert.equal(r1.status, 404);
  const r2 = await staffA.post(`/api/t/${B.tid}/visits`, { memberId: memberB, checkoutRef: `x3-${RUN}` }, idem());
  assert.equal(r2.status, 404);
  const r3 = await staffA.post(`/api/t/${A.tid}/visits`, { memberId: memberB, checkoutRef: `x4-${RUN}` }, idem());
  assert.equal(r3.status, 404, 'B member stamped through A path');
});

// ---------------------------------------------------------------- 2. staff vs owner
test('staff cannot do owner actions (403)', async () => {
  const calls = [
    ['GET', 'staff'], ['GET', 'dashboard'], ['GET', 'audit'], ['GET', 'export'],
    ['PUT', 'program', { program: program('Staff edit') }],
    ['POST', 'program/status', { status: 'paused' }],
    ['POST', 'invites', { label: 'staff invite' }],
    ['POST', 'locations', { name: 'staff loc' }],
    ['POST', `members/${memberA}/delete`, {}],
    ['POST', 'wallet/retry', {}],
    ['POST', 'redemptions/red_doesnotexistdoesnotexi/reverse', { reason: 'x' }],
  ];
  for (const [m, p, b] of calls) {
    const r = await staffA.req(m, `/api/t/${A.tid}/${p}`, b);
    assert.equal(r.status, 403, `staff ${m} ${p} -> ${r.status} ${r.text}`);
  }
});

test('staff can look up and stamp at their own shop; duplicate checkout does not double-stamp', async () => {
  const look = await staffA.post(`/api/t/${A.tid}/lookup`, { code: custA.code });
  assert.equal(look.status, 200);
  const dup = await staffA.post(`/api/t/${A.tid}/visits`, { memberId: memberA, checkoutRef: `chk-${RUN}-1` }, idem());
  assert.equal(dup.status, 200);
  assert.equal(dup.json.duplicate, true);
  assert.equal(dup.json.member.stamps, 1);
});

// ---------------------------------------------------------------- 3. counter QR never awards
test('the public counter QR never awards a stamp', async () => {
  const before = (await A.c.post(`/api/t/${A.tid}/lookup`, { code: custA.code })).json.member.stamps;
  const anon = new Client();
  for (let i = 0; i < 3; i++) {
    const g = await anon.get(`/api/public/join/${A.joinCode}`);
    assert.equal(g.status, 200);
    assert.equal(g.json.program.stampsRequired, 3);
    assert.ok(!('stamps' in g.json), 'join page exposes stamp state');
  }
  // Re-posting the join with the same card token is idempotent: no new member, no stamp.
  const again = await custA.cust.post(`/api/public/join/${A.joinCode}`, { cardToken: custA.token });
  assert.equal(again.status, 200);
  assert.equal(again.json.created, false);
  assert.equal(again.json.card.stamps, before);
  // A fresh join starts at zero.
  const fresh = await joinedCustomer(A.joinCode);
  const card = await fresh.cust.post('/api/public/card', { cardToken: fresh.token });
  assert.equal(card.json.card.stamps, 0);
  await fresh.cust.post('/api/public/card/delete', { cardToken: fresh.token });
  const after = (await A.c.post(`/api/t/${A.tid}/lookup`, { code: custA.code })).json.member.stamps;
  assert.equal(after, before);
  // Turnstile: a join without a bot-check token is refused before any card exists.
  const noHuman = await new Client().post(`/api/public/join/${A.joinCode}`, { cardToken: `sec-${RUN}-nohuman-0000000000000000000000000`, turnstileToken: '' });
  assert.equal(noHuman.status, 400, `join without Turnstile token: ${noHuman.status}`);
  assert.equal(noHuman.json?.error?.code, 'HUMAN_CHECK_FAILED');
  // The join page is not an SPA route that can stamp: the /j/<code> HTML has no API side effect.
  const page = await fetch(`${BASE}/j/${A.joinCode}`);
  assert.equal(page.status, 200);
});

// ---------------------------------------------------------------- 4. customer link has no staff authority
test('a customer card token grants no staff authority', async () => {
  const cu = custA.cust; // no session cookie: customers have no accounts
  assert.equal(cu.cookie, '');
  const me = await cu.get('/api/auth/me');
  assert.equal(me.json.user, null);
  const attempts = [
    () => cu.post(`/api/t/${A.tid}/lookup`, { code: custA.code, cardToken: custA.token }),
    () => cu.post(`/api/t/${A.tid}/visits`, { memberId: memberA, checkoutRef: `cust-${RUN}`, cardToken: custA.token }, idem()),
    () => cu.post(`/api/t/${A.tid}/redemptions`, { memberId: memberA, redemptionRef: `cust-${RUN}`, cardToken: custA.token }, idem()),
    () => cu.post(`/api/t/${A.tid}/visits`, { memberId: memberA, checkoutRef: `cust2-${RUN}` }, { ...idem(), authorization: `Bearer ${custA.token}` }),
    () => cu.post(`/api/t/${A.tid}/visits`, { memberId: memberA, checkoutRef: `cust3-${RUN}` }, { ...idem(), cookie: `__Host-hp_session=${custA.token}` }),
  ];
  for (const f of attempts) {
    const r = await f();
    assert.equal(r.status, 401, `customer got ${r.status}: ${r.text}`);
  }
  const card = await cu.post('/api/public/card', { cardToken: custA.token });
  assert.equal(card.status, 200);
  for (const k of ['tenantId', 'memberId', 'staff', 'role']) assert.ok(!JSON.stringify(card.json).includes(`"${k}"`), `card exposes ${k}`);
});

test('a wrong or malformed card token reveals nothing', async () => {
  const anon = new Client();
  const r = await anon.post('/api/public/card', { cardToken: cardToken() });
  assert.equal(r.status, 404);
  const r2 = await anon.post('/api/public/card', { cardToken: "' OR 1=1 --" });
  assert.equal(r2.status, 404);
});

// ---------------------------------------------------------------- 5. CSRF / origin
test('state-changing API calls from another origin, or with no origin, are refused', async () => {
  const evil = await A.c.post(`/api/t/${A.tid}/invites`, { label: 'csrf' }, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
  // fetch() always sends some headers; emulate a client that sends no Origin and no Sec-Fetch-Site.
  const res = await fetch(`${BASE}/api/t/${A.tid}/invites`, { method: 'POST', headers: { cookie: A.c.cookie, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
  const form = await A.c.post(`/api/t/${A.tid}/invites`, undefined, { 'content-type': 'application/x-www-form-urlencoded' });
  assert.ok([403, 415].includes(form.status), `form post -> ${form.status}`);
  const cors = await fetch(`${BASE}/api/auth/me`, { headers: { origin: 'https://evil.example', cookie: A.c.cookie } });
  assert.equal(cors.headers.get('access-control-allow-origin'), null);
});

// ---------------------------------------------------------------- 6. bundle has no secrets
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'PEM private key'],
  [/"private_key"\s*:/, 'service-account JSON'],
  [/iam\.gserviceaccount\.com/, 'service-account email'],
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/ya29\.[0-9A-Za-z_-]{20,}/, 'Google OAuth access token'],
  [/sk_(live|test)_[0-9A-Za-z]{16,}/, 'Clerk/Stripe secret key'],
  [/gh[pousr]_[0-9A-Za-z]{30,}/, 'GitHub token'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/xox[baprs]-[0-9A-Za-z-]{10,}/, 'Slack token'],
  [/GOOGLE_WALLET_SA_KEY|CLOUDFLARE_API_TOKEN|CLERK_SECRET_KEY/, 'secret env name'],
  [/3ad36d54-f43b-4876-b3aa-9197953dc6b7/, 'D1 database id'],
];

test('deployed HTML and JS bundles contain no secrets and no source maps are served', async () => {
  const html = await (await fetch(`${BASE}/`)).text();
  const srcs = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  assert.ok(srcs.some((s) => s.endsWith('.js')), 'no JS bundle found in index.html');
  const seen = new Set();
  const queue = [...srcs];
  let scanned = 0;
  for (const [re, what] of SECRET_PATTERNS) assert.ok(!re.test(html), `index.html contains ${what}`);
  while (queue.length && scanned < 40) {
    const s = queue.shift();
    if (seen.has(s)) continue;
    seen.add(s);
    const r = await fetch(`${BASE}${s}`);
    assert.equal(r.status, 200, `${s} -> ${r.status}`);
    const body = await r.text();
    scanned++;
    for (const [re, what] of SECRET_PATTERNS) assert.ok(!re.test(body), `${s} contains ${what}`);
    assert.ok(!/sourceMappingURL=(?!data:)/.test(body), `${s} references a source map`);
    for (const m of body.matchAll(/["'(]\.?\/?(assets\/[A-Za-z0-9_.-]+\.js)["')]/g)) queue.push(`/${m[1]}`);
    if (s.endsWith('.js')) {
      const map = await fetch(`${BASE}${s}.map`);
      const mapText = await map.text();
      assert.ok(map.status === 404 || !mapText.includes('"sources"'), `${s}.map is served`);
    }
  }
  assert.ok(scanned >= 1);
});

test('public config exposes no secrets', async () => {
  const r = await fetch(`${BASE}/api/config`);
  const t = await r.text();
  for (const [re, what] of SECRET_PATTERNS) assert.ok(!re.test(t), `/api/config contains ${what}`);
  const j = JSON.parse(t);
  assert.ok(['mock', 'google', 'off'].includes(j.walletMode));
});

// ---------------------------------------------------------------- 7. headers + cookies
function assertSecurityHeaders(h, where) {
  const csp = h.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'self'/, `${where} CSP`);
  assert.match(csp, /frame-ancestors 'none'/, `${where} CSP frame-ancestors`);
  assert.match(csp, /object-src 'none'/, `${where} CSP object-src`);
  assert.ok(!/script-src[^;]*'unsafe-(inline|eval)'/.test(csp), `${where} CSP allows unsafe script`);
  assert.equal(h.get('x-content-type-options'), 'nosniff', `${where} nosniff`);
  assert.equal(h.get('x-frame-options'), 'DENY', `${where} XFO`);
  assert.match(h.get('strict-transport-security') ?? '', /max-age=\d{7,}/, `${where} HSTS`);
  assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin', `${where} referrer`);
  assert.match(h.get('permissions-policy') ?? '', /microphone=\(\)/, `${where} permissions-policy`);
  assert.equal(h.get('cross-origin-opener-policy'), 'same-origin', `${where} COOP`);
}

test('security headers on HTML, SPA routes, assets and API', async () => {
  for (const p of ['/', '/j/JNOTAREALCODE', '/staff', '/dashboard']) {
    const r = await fetch(`${BASE}${p}`);
    assertSecurityHeaders(r.headers, p);
  }
  const html = await (await fetch(`${BASE}/`)).text();
  const js = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  if (js) assertSecurityHeaders((await fetch(`${BASE}${js}`)).headers, js);
  const api = await fetch(`${BASE}/api/config`);
  assertSecurityHeaders(api.headers, '/api/config');
  assert.equal(api.headers.get('cache-control'), 'no-store');
  const err = await fetch(`${BASE}/api/does-not-exist`);
  assert.equal(err.status, 404);
  assert.ok(!/at .*\.ts:\d+|stack/i.test(await err.text()), 'error leaks a stack');
});

test('session cookie is __Host-, Secure, HttpOnly, SameSite=Lax', async () => {
  const raw = A.c.setCookieRaw;
  assert.match(raw, /^__Host-hp_session=/);
  assert.match(raw, /;\s*Secure/i);
  assert.match(raw, /;\s*HttpOnly/i);
  assert.match(raw, /;\s*SameSite=Lax/i);
  assert.match(raw, /;\s*Path=\//i);
  assert.ok(!/;\s*Domain=/i.test(raw), 'cookie has a Domain attribute');
});

test('signed-out callers are refused on every merchant route', async () => {
  const anon = new Client();
  for (const p of ['program', 'staff', 'export', 'dashboard']) {
    const r = await anon.get(`/api/t/${A.tid}/${p}`);
    assert.equal(r.status, 401, `${p} -> ${r.status}`);
  }
});
