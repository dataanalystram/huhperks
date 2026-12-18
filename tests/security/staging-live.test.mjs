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
 *
 * v4 round 5 (14 Dec 2026, docs/security/audit-2026-12-14.md) adds, on the same two synthetic shops:
 *  8. Every v4 route (messages + withdraw, reward editor / studio saves, customers groups, counter + tablet,
 *     automation settings, onboarding + templates, team) refuses the other shop: path, body and query ids.
 *  9. Staff and manager escalation; guessed tokens, card ids, invite and tablet codes.
 * 10. Sessions: fixation, logout, rotation on sign-in, cookie lifetime; CSRF/Origin on v4 writes; rate limits.
 * 11. Replays: counter checkout refs, idempotency keys, redemption refs, tablet codes.
 * 12. The Google Wallet save JWT: claims, signature against the issuer's published key, and that altered claims,
 *     a wrong key, alg=none or another shop's object id do not verify. Never printed.
 * 13. Stored / reflected XSS probes in every free-text field (rendered in a real browser when Playwright is
 *     installed) and open-redirect probes on next parameters.
 * The login burst (rate limit) runs last because it spends this IP's sign-in budget for 15 minutes.
 */
import { createPublicKey, createVerify, generateKeyPairSync, createSign, X509Certificate } from 'node:crypto';
import { deflateSync } from 'node:zlib';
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
const extraCards = [];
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
  // sign-up is 5 an hour per IP (fixed window): a 429 waits out its Retry-After like the public limits
  const s = await past429(() => c.post('/api/auth/signup', { email, password: `pw-${RUN}-${label}-long`, displayName: `SECTEST ${label}` }));
  assert.equal(s.status, 201, `signup ${label}: ${s.status} ${s.text}`);
  const shop = await c.post('/api/shops', { program: program(`SECTEST ${label} ${RUN}`.slice(0, 40)) }, idem());
  assert.equal(shop.status, 201, `shop ${label}: ${shop.status} ${shop.text}`);
  const tid = shop.json.tenantId;
  const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
  assert.equal(st.status, 200, `status ${label}: ${st.status} ${st.text}`);
  // The join page's welcome stamp (on by default since 15 Dec) is switched off, so these probes count paid stamps from 0,
  // as the e2e seeds and integration tests do; 'the public counter QR never awards a stamp' checks the welcome stamp itself.
  const wj = await c.put(`/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
  assert.equal(wj.status, 200, `join_page ${label}: ${wj.status} ${wj.text}`);
  return { c, email, tid, locationId: shop.json.locationId, joinCode: st.json.program.joinCode };
}

/**
 * Public join, save and feedback share per-IP limits (edge RL_JOIN 20 a minute; D1 `join` bucket 20 per 10 minutes).
 * This suite joins many customers from one IP (and signs up and signs in), so a 429 here is the limit doing its job, not a finding: wait as long
 * as the response's Retry-After header says (plus a small margin) and try again, at most three times.
 */
const MAX_WAIT_S = 61 * 60; // longest window is sign-up's hour
function retryAfterMs(r) {
  const raw = r.headers?.get?.('retry-after');
  let s = Number(raw);
  if (!Number.isFinite(s) && raw) s = Math.ceil((Date.parse(raw) - Date.now()) / 1000);
  if (!Number.isFinite(s) || s < 1) s = 60;
  return (Math.min(s, MAX_WAIT_S) + 2) * 1000;
}
async function past429(send) {
  let r = await send();
  for (let i = 0; i < 3 && r.status === 429; i++) {
    const ms = retryAfterMs(r);
    console.log(`# 429, waiting ${Math.round(ms / 1000)} s (Retry-After)`);
    await new Promise((ok) => setTimeout(ok, ms));
    r = await send();
  }
  return r;
}

async function joinedCustomer(joinCode, details) {
  const cust = new Client();
  const token = cardToken();
  const j = await past429(() => cust.post(`/api/public/join/${joinCode}`, { cardToken: token, ...(details ? { details } : {}) }));
  assert.equal(j.status, 201, `join: ${j.status} ${j.text}`);
  return { cust, token, code: j.json.card.memberCode };
}

let A, B, staffA, custA, custB, memberA, memberB, visitA, staffAUserId, managerA;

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
  const team = await A.c.get(`/api/t/${A.tid}/team`);
  staffAUserId = team.json.members.find((m) => m.role === 'staff').userId;
  // A manager for shop A (v3.2 role), also through a real invite.
  const minv = await A.c.post(`/api/t/${A.tid}/invites`, { label: 'SECTEST manager', role: 'manager' });
  assert.equal(minv.status, 201, minv.text);
  const mc = new Client();
  const macc = await mc.post(`/api/auth/invite/${minv.json.inviteUrl.split('#')[1]}/accept`, { email: `sec-mgr-${RUN}@huhperks-sectest.invalid`, password: `pw-${RUN}-mgr-long`, displayName: 'SECTEST manager' });
  assert.equal(macc.status, 200, `manager accept: ${macc.status} ${macc.text}`);
  managerA = mc;
});

after(async () => {
  // Remove the synthetic customer cards (the synthetic shops stay on staging; see docs/security/LIVE-TESTS.md).
  for (const cu of [custA, custB, ...extraCards]) if (cu) await cu.cust.post('/api/public/card/delete', { cardToken: cu.token }).catch(() => {});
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
  // With the welcome stamp on, a NEW card gets exactly one, and joining again with the same card gives no second one.
  assert.equal((await A.c.put(`/api/t/${A.tid}/settings/join_page`, { value: { welcomeStamp: true } })).status, 200);
  try {
    const w = await joinedCustomer(A.joinCode);
    assert.equal((await w.cust.post('/api/public/card', { cardToken: w.token })).json.card.stamps, 1, 'welcome stamp');
    const w2 = await w.cust.post(`/api/public/join/${A.joinCode}`, { cardToken: w.token });
    assert.equal(w2.json.created, false);
    assert.equal(w2.json.card.stamps, 1, 'second welcome stamp on re-join');
    await w.cust.post('/api/public/card/delete', { cardToken: w.token });
  } finally {
    await A.c.put(`/api/t/${A.tid}/settings/join_page`, { value: { welcomeStamp: false } });
  }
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


// ================================================================ v4 round 5 additions
/** A tiny valid 64x64 PNG (solid colour) for the logo route. */
function png64() {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(64, 0); ihdr.writeUInt32BE(64, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(64 * (1 + 64 * 3)); for (let y = 0; y < 64; y++) { raw[y * 193] = 0; for (let x = 0; x < 64; x++) raw.set([200, 85, 61], y * 193 + 1 + x * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Shared state for the v4 probes: one of each object in shop A, so B can try to reach it. */
const V4 = {};
async function v4Fixtures() {
  if (V4.ready) return V4;
  // a consenting customer with a saved pass at A (messages + Wallet JWT), and one at B
  V4.custA2 = await joinedCustomer(A.joinCode, { firstName: 'Secta', consent: true });
  extraCards.push(V4.custA2);
  V4.memberA2 = (await A.c.post(`/api/t/${A.tid}/lookup`, { code: V4.custA2.code })).json.member.id;
  V4.custB2 = await joinedCustomer(B.joinCode, { firstName: 'Sectb', consent: true });
  extraCards.push(V4.custB2);
  const cmp = await A.c.post(`/api/t/${A.tid}/campaigns`, { audience: 'everyone', message: `SECTEST note ${RUN}`.slice(0, 60) });
  assert.equal(cmp.status, 201, cmp.text);
  V4.campaignA = cmp.json.id;
  const sent = await A.c.post(`/api/t/${A.tid}/campaigns`, { audience: 'regulars', message: 'SECTEST sent note', send: true });
  assert.equal(sent.status, 201, sent.text);
  V4.sentA = sent.json.id;
  const up = await fetch(`${BASE}/api/t/${A.tid}/program/logo`, { method: 'POST', headers: { origin: BASE, cookie: A.c.cookie, 'content-type': 'image/png' }, body: png64() });
  assert.equal(up.status, 201, `logo upload ${up.status}`);
  V4.assetA = (await up.json()).assetId;
  const st = await A.c.post(`/api/t/${A.tid}/stations`, { label: 'SECTEST tablet' });
  assert.equal(st.status, 201, st.text);
  V4.stationA = st.json.id;
  V4.stationTokenA = st.json.stationToken;
  const inv = await A.c.post(`/api/t/${A.tid}/invites`, { label: 'SECTEST pending' });
  V4.inviteA = inv.json.id;
  const fb = await past429(() => V4.custA2.cust.post('/api/public/card/feedback', { cardToken: V4.custA2.token, rating: 5, comment: 'SECTEST great' }));
  assert.equal(fb.status, 201, fb.text);
  V4.feedbackA = (await A.c.get(`/api/t/${A.tid}/feedback`)).json.reviews?.[0]?.id ?? (await A.c.get(`/api/t/${A.tid}/feedback`)).json.feedback?.[0]?.id;
  V4.programA = (await A.c.get(`/api/t/${A.tid}/program`)).json.program;
  V4.programB = (await B.c.get(`/api/t/${B.tid}/program`)).json.program;
  V4.ready = true;
  return V4;
}

/** Every v4 route on shop A's path, as shop B's owner would try it. */
function v4RoutesOnA(f) {
  const t = `/api/t/${A.tid}`;
  return [
    ['GET', `${t}/settings`], ['PUT', `${t}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 1 } }],
    ['PUT', `${t}/settings/details`, { value: { address: 'SECTEST hijack' } }],
    ['PUT', `${t}/automations/birthday`, { enabled: false, config: { message: 'hijacked', bonusStamps: 0 } }],
    ['GET', `${t}/today`], ['GET', `${t}/members`], ['GET', `${t}/members?status=regular`], ['GET', `${t}/members?q=${encodeURIComponent(custA.code)}`],
    ['GET', `${t}/members/${memberA}`], ['GET', `${t}/numbers?days=30`],
    ['GET', `${t}/campaigns`], ['POST', `${t}/campaigns`, { audience: 'everyone', message: 'hijack' }],
    ['POST', `${t}/campaigns/${f.campaignA}/send`], ['POST', `${t}/campaigns/${f.campaignA}/delete`], ['POST', `${t}/campaigns/${f.campaignA}/cancel`],
    ['POST', `${t}/campaigns/${f.sentA}/withdraw`],
    ['GET', `${t}/program`], ['PUT', `${t}/program`, { program: program('Hijacked'), v2: { kind: 'stamps', config: { stamps: 6, reward: 'hijack' }, design: {} } }],
    ['POST', `${t}/program/status`, { status: 'paused' }],
    ['PUT', `${t}/join-link`, { slug: `hijack-${RUN}` }],
    ['GET', `${t}/members/${memberA}/offers`], ['POST', `${t}/members/${memberA}/offers/cof_doesnotexist0000/use`],
    ['GET', `${t}/members/${memberA}/gift`], ['POST', `${t}/members/${memberA}/gift/use`, { giftId: 'gft_doesnotexist00' }],
    ['GET', `${t}/stations`], ['POST', `${t}/stations`, { label: 'evil' }], ['POST', `${t}/stations/${f.stationA}/revoke`],
    ['PUT', `${t}/locations/${A.locationId}`, { name: 'hijack' }], ['GET', `${t}/locations/stats`],
    ['GET', `${t}/feedback`], ['POST', `${t}/feedback/${f.feedbackA ?? 'fbk_x'}/reply`, { text: 'hijack' }],
    ['GET', `${t}/growth`], ['GET', `${t}/team`], ['PUT', `${t}/staff/${staffAUserId}/permissions`, { redeem: true, bonus: true, sell: true, reports: true }],
    ['POST', `${t}/staff/${staffAUserId}/revoke`], ['POST', `${t}/invites/${f.inviteA}/revoke`],
    ['GET', `${t}/dev/wallet/${memberA}`], ['POST', `${t}/dev/mock-wallet-faults`, { remaining: 1 }],
  ];
}

test('v4: shop B owner gets 404 on every v4 route of shop A (path)', async () => {
  const f = await v4Fixtures();
  for (const [m, p, b] of v4RoutesOnA(f)) {
    const r = await B.c.req(m, p, b, m === 'GET' ? undefined : idem());
    assert.equal(r.status, 404, `${m} ${p} -> ${r.status} ${r.text.slice(0, 160)}`);
  }
  // A's state is unchanged by all of that
  const after = (await A.c.get(`/api/t/${A.tid}/program`)).json.program;
  assert.equal(after.status, f.programA.status);
  assert.equal(after.shopName ?? after.input?.shopName, f.programA.shopName ?? f.programA.input?.shopName);
  const team = (await A.c.get(`/api/t/${A.tid}/team`)).json.members;
  assert.ok(team.some((m) => m.userId === staffAUserId), 'staff of A was removed by B');
  const camps = (await A.c.get(`/api/t/${A.tid}/campaigns`)).json.campaigns;
  assert.ok(camps.some((c) => c.id === f.campaignA && c.status === 'draft'), "A's draft was touched by B");
  assert.ok(camps.some((c) => c.id === f.sentA && c.withdrawnAt === null), "A's sent message was withdrawn by B");
});

test("v4: shop A's ids in shop B's own path, body and query reach nothing", async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${B.tid}`;
  const probes = [
    ['GET', `${t}/members/${memberA}`], ['GET', `${t}/members/${memberA}/offers`], ['GET', `${t}/members/${memberA}/gift`],
    ['POST', `${t}/members/${memberA}/gift/use`, { giftId: 'gft_doesnotexist00' }], ['POST', `${t}/members/${memberA}/delete`],
    ['POST', `${t}/campaigns/${f.campaignA}/send`], ['POST', `${t}/campaigns/${f.campaignA}/delete`], ['POST', `${t}/campaigns/${f.sentA}/withdraw`], ['POST', `${t}/campaigns/${f.campaignA}/cancel`],
    ['PUT', `${t}/locations/${A.locationId}`, { name: 'cross' }], ['POST', `${t}/stations/${f.stationA}/revoke`],
    ['POST', `${t}/feedback/${f.feedbackA ?? 'fbk_x'}/reply`, { text: 'cross' }],
    ['PUT', `${t}/staff/${staffAUserId}/permissions`, { redeem: true, bonus: true }], ['POST', `${t}/staff/${staffAUserId}/revoke`], ['POST', `${t}/invites/${f.inviteA}/revoke`],
    ['GET', `${t}/dev/wallet/${memberA}`],
  ];
  for (const [m, p, b] of probes) {
    const r = await B.c.req(m, p, b);
    assert.equal(r.status, 404, `${m} ${p} -> ${r.status} ${r.text.slice(0, 160)}`);
  }
  // body ids: A's logo asset on B's card is refused and B's card keeps no reference to it
  const logo = await B.c.put(`${t}/program`, { program: program(`SECTEST B ${RUN}`.slice(0, 40)), logoAssetId: f.assetA });
  assert.ok([400, 404].includes(logo.status), `B saved A's logo asset: ${logo.status}`);
  assert.ok(!JSON.stringify((await B.c.get(`${t}/program`)).json).includes(f.assetA), "B's program references A's asset");
  // body ids: B stamps / redeems / uses an offer with A's member id
  assert.equal((await B.c.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `x5-${RUN}` }, idem())).status, 404);
  assert.equal((await B.c.post(`${t}/members/${f.memberA2}/offers/cof_doesnotexist0000/use`)).status, 404);
  // query: B searching for A's customer code or first name finds nothing
  for (const q of [custA.code, V4.custA2.code, 'Secta', "%' OR 1=1 --", '%']) {
    const r = await B.c.get(`${t}/members?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes(memberA) && !r.text.includes(f.memberA2) && !r.text.includes('Secta'), `B member search for ${q} leaks A`);
  }
  for (const status of ['everyone', 'regular', 'slipping', 'quiet', "x' OR '1'='1"]) {
    const r = await B.c.get(`${t}/members?status=${encodeURIComponent(status)}`);
    assert.ok([200, 400].includes(r.status), `status=${status} -> ${r.status}`);
    assert.ok(!r.text.includes(memberA) && !r.text.includes(f.memberA2));
  }
  // B's Numbers, Today, Customers, campaigns and export never carry A's ids
  for (const p of ['today', 'numbers?days=90', 'campaigns', 'growth', 'team', 'feedback', 'export']) {
    const r = await B.c.get(`${t}/${p}`);
    for (const needle of [A.tid, memberA, f.memberA2, f.campaignA, f.sentA, f.stationA, f.assetA, staffAUserId]) assert.ok(!r.text.includes(needle), `B ${p} leaks an id of A`);
  }
});

test('v4: guessed tokens, card ids, join codes, tablet codes and media ids reveal nothing', async () => {
  const f = await v4Fixtures();
  const anon = new Client();
  for (let i = 0; i < 3; i++) assert.equal((await anon.post('/api/public/card', { cardToken: cardToken() })).status, 404, 'guessed card token');
  assert.equal((await anon.post('/api/public/card/save', { cardToken: cardToken() })).status, 404, 'guessed token save');
  assert.equal((await anon.post('/api/public/card/delete', { cardToken: cardToken() })).status, 404, 'guessed token delete');
  assert.ok([400, 404].includes((await anon.post('/api/public/card/redeem', { cardToken: cardToken(), ref: `rdm-${RUN}-guess000` })).status), 'guessed token redeem');
  assert.equal((await anon.get('/api/public/join/ZZZZZZZZZZZZ')).status, 404, 'guessed join code');
  assert.equal((await anon.get(`/api/public/join/no-such-shop-${RUN}`)).status, 404, 'guessed join slug');
  assert.equal((await fetch(`${BASE}/media/ast_${'A'.repeat(22)}`)).status, 404, 'guessed media id');
  // an unknown invite answers like a used or expired one (410), so a guess learns nothing
  assert.ok([404, 410].includes((await anon.get(`/api/auth/invite/${cardToken()}`)).status), 'guessed invite token');
  // tablet: a forged signature, an old window and another station id are all refused
  const code = await fetch(`${BASE}/api/station/code`, { headers: { 'x-station-token': f.stationTokenA } }).then((r) => r.json());
  const raw = code.stampUrl.split('#')[1];
  const forged = raw.replace(/.$/, (ch) => (ch === 'A' ? 'B' : 'A'));
  const stamp = (c, tokens) => anon.post('/api/public/station/stamp', { code: c, cardTokens: tokens });
  assert.equal((await stamp(forged, [f.custA2.token])).status, 410, 'forged tablet code accepted');
  void raw;
  const parts = raw.split('.');
  if (parts.length >= 3) {
    const old = [parts[0], String(Number(parts[1]) - 5), ...parts.slice(2)].join('.');
    assert.equal((await stamp(old, [f.custA2.token])).status, 410, 'old tablet window accepted');
  }
  assert.equal((await fetch(`${BASE}/api/station/code`, { headers: { 'x-station-token': cardToken() } })).status, 401, 'guessed tablet token');
  // A's live tablet code with B's card on the phone: no card for this shop (fresh code, so the window is current)
  const fresh = await fetch(`${BASE}/api/station/code`, { headers: { 'x-station-token': f.stationTokenA } }).then((r) => r.json());
  assert.equal((await stamp(fresh.stampUrl.split('#')[1], [f.custB2.token])).status, 404, 'B card stamped with A tablet code');
  // the mock wallet viewer is closed on a Google-mode staging Worker
  assert.equal((await anon.get(`/api/public/mock-wallet/${encodeURIComponent('x.huhperks_' + A.tid + '_' + memberA)}`)).status, 404);
});

// ---------------------------------------------------------------- 9. staff and manager escalation (v4 routes)
test('v4: staff cannot reach owner/manager routes; cannot raise their own permissions', async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${A.tid}`;
  const owner = [
    ['PUT', `${t}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } }],
    ['PUT', `${t}/automations/birthday`, { enabled: true, config: { message: 'staff edit', bonusStamps: 5 } }],
    ['GET', `${t}/numbers?days=30`], ['GET', `${t}/campaigns`], ['POST', `${t}/campaigns`, { audience: 'everyone', message: 'staff msg', send: true }],
    ['POST', `${t}/campaigns/${f.sentA}/withdraw`], ['POST', `${t}/campaigns/${f.campaignA}/send`],
    ['PUT', `${t}/program`, { program: program('Staff edit') }],
    ['GET', `${t}/team`], ['PUT', `${t}/staff/${staffAUserId}/permissions`, { redeem: true, bonus: true, sell: true, reports: true }],
    ['GET', `${t}/growth`], ['GET', `${t}/feedback`], ['PUT', `${t}/join-link`, { slug: `staff-${RUN}` }],
    ['GET', `${t}/stations`], ['POST', `${t}/stations`, { label: 'staff tablet' }], ['GET', `${t}/locations/stats`],
    ['PUT', `${t}/locations/${A.locationId}`, { name: 'staff' }], ['POST', `${t}/invites`, { label: 'x', role: 'manager' }],
    ['GET', `${t}/dev/wallet/${memberA}`], ['GET', `${t}/export`],
  ];
  for (const [m, p, b] of owner) {
    const r = await staffA.req(m, p, b);
    assert.equal(r.status, 403, `staff ${m} ${p} -> ${r.status} ${r.text.slice(0, 160)}`);
  }
  const logo = await fetch(`${BASE}${t}/program/logo`, { method: 'POST', headers: { origin: BASE, cookie: staffA.cookie, 'content-type': 'image/png' }, body: png64() });
  assert.equal(logo.status, 403, `staff logo upload -> ${logo.status}`);
  // what staff may do still works
  for (const p of ['today', 'members', 'members?status=regular', `members/${memberA}`, 'program', 'settings']) {
    assert.equal((await staffA.get(`${t}/${p}`)).status, 200, `staff GET ${p}`);
  }
  // the settings read never hands staff the automation config
  assert.equal((await staffA.get(`${t}/settings`)).json.automations, null);
});

test('v4: a manager cannot make managers, touch the owner, or use owner-only routes', async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${A.tid}`;
  const me = (await managerA.get('/api/auth/me')).json;
  assert.equal(me.shops.find((s) => s.tenantId === A.tid || s.id === A.tid)?.role, 'manager');
  assert.equal((await managerA.post(`${t}/invites`, { label: 'mgr2', role: 'manager' })).status, 403, 'manager invited a manager');
  const ownerId = (await A.c.get('/api/auth/me')).json.user.id;
  assert.equal((await managerA.post(`${t}/staff/${ownerId}/revoke`)).status, 404, 'manager removed the owner');
  assert.equal((await managerA.put(`${t}/staff/${ownerId}/permissions`, { redeem: false })).status, 404);
  for (const [m, p, b] of [['GET', `${t}/dev/wallet/${memberA}`], ['POST', `${t}/dev/mock-wallet-faults`, { remaining: 1 }]]) {
    assert.equal((await managerA.req(m, p, b)).status, 403, `manager ${m} ${p}`);
  }
  // a manager cannot revoke a manager invite the owner made (only staff invites)
  const ownersMgrInvite = await A.c.post(`${t}/invites`, { label: 'owner-made manager', role: 'manager' });
  assert.equal(ownersMgrInvite.status, 201);
  assert.equal((await managerA.post(`${t}/invites/${ownersMgrInvite.json.id}/revoke`)).status, 404, 'manager revoked a manager invite');
  assert.equal((await A.c.post(`${t}/invites/${ownersMgrInvite.json.id}/revoke`)).status, 200);
  // manager work that is allowed
  assert.equal((await managerA.get(`${t}/campaigns`)).status, 200);
  void f;
});

// ---------------------------------------------------------------- 10. sessions, CSRF, rate limits
test('sessions: a planted cookie is never adopted; sign-in rotates; logout kills the old cookie; 14-day lifetime', async () => {
  const c = new Client();
  const planted = `__Host-hp_session=${cardToken()}`;
  c.cookie = planted;
  assert.equal((await c.get('/api/auth/me')).json.user, null, 'planted session accepted');
  const pw = `pw-${RUN}-A-long`;
  const l1 = await past429(() => c.post('/api/auth/login', { email: A.email, password: pw }));
  assert.equal(l1.status, 200, l1.text);
  assert.notEqual(c.cookie, planted, 'session id not rotated on sign-in (fixation)');
  assert.match(c.setCookieRaw, /Max-Age=1209600/i, 'session lifetime is not 14 days');
  const first = c.cookie;
  const l2 = await past429(() => c.post('/api/auth/login', { email: A.email, password: pw }));
  assert.equal(l2.status, 200);
  assert.notEqual(c.cookie, first, 'second sign-in kept the same session id');
  const stale = new Client(); stale.cookie = first;
  assert.equal((await stale.get(`/api/t/${A.tid}/program`)).status, 401, 'pre-rotation cookie still works');
  const live = c.cookie;
  assert.equal((await c.post('/api/auth/logout')).status, 200);
  const after = new Client(); after.cookie = live;
  assert.equal((await after.get(`/api/t/${A.tid}/program`)).status, 401, 'cookie works after logout');
  assert.equal((await after.get('/api/auth/me')).json.user, null);
});

test('CSRF: v4 writes from another origin, with no origin, or as a form are refused', async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${A.tid}`;
  const writes = [
    ['POST', `${t}/campaigns`, { audience: 'everyone', message: 'csrf', send: true }], ['POST', `${t}/campaigns/${f.sentA}/withdraw`, {}],
    ['PUT', `${t}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } }], ['PUT', `${t}/automations/birthday`, { enabled: false, config: { message: 'csrf', bonusStamps: 0 } }],
    ['PUT', `${t}/program`, { program: program('CSRF') }], ['POST', `${t}/stations`, { label: 'csrf' }], ['PUT', `${t}/join-link`, { slug: `csrf-${RUN}` }],
  ];
  for (const [m, p, b] of writes) {
    assert.equal((await A.c.req(m, p, b, { origin: 'https://evil.example' })).status, 403, `${m} ${p} cross-origin`);
    assert.equal((await A.c.req(m, p, b, { origin: 'null' })).status, 403, `${m} ${p} origin null`);
    const noOrigin = await fetch(`${BASE}${p}`, { method: m, headers: { cookie: A.c.cookie, 'content-type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal(noOrigin.status, 403, `${m} ${p} without Origin`);
    const form = await fetch(`${BASE}${p}`, { method: m, headers: { origin: BASE, cookie: A.c.cookie, 'content-type': 'text/plain' }, body: JSON.stringify(b) });
    assert.ok([403, 415].includes(form.status), `${m} ${p} text/plain -> ${form.status}`);
  }
  assert.ok(!(await A.c.get(`${t}/campaigns`)).text.includes('"csrf"'), 'a CSRF campaign was saved');
});

test('rate limit: "process wallet updates now" stops at 6 a minute per user', async () => {
  // The limit is a fixed one-minute window (window start = floor(now / 60 s)). Eight calls that straddle a minute
  // boundary split across two windows and never reach 7 in one, so start just after a minute begins.
  const into = Date.now() % 60_000;
  if (into > 3_000) await new Promise((ok) => setTimeout(ok, 60_000 - into + 1_000));
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await B.c.post(`/api/t/${B.tid}/wallet/process`)).status);
  assert.ok(codes.includes(429), `no 429 in ${codes}`);
  assert.ok(codes.slice(0, 6).every((x) => x === 200), `early calls refused: ${codes}`);
});

// ---------------------------------------------------------------- 11. replays
test('replays: checkout refs, idempotency keys, redemption refs and tablet codes never count twice', async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${A.tid}`;
  const key = { 'idempotency-key': `sec-${RUN}-replay-1` };
  const v1 = await A.c.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `chk-${RUN}-r1` }, key);
  assert.equal(v1.status, 201, v1.text);
  const again = await A.c.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `chk-${RUN}-r1` }, key);
  assert.equal(again.json.member.stamps, v1.json.member.stamps, 'replayed idempotency key added a stamp');
  const reused = await A.c.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `chk-${RUN}-r2` }, key);
  assert.equal(reused.status, 422, `same key, different body -> ${reused.status}`);
  const sameRef = await A.c.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `chk-${RUN}-r1` }, idem());
  assert.equal(sameRef.json.member.stamps, v1.json.member.stamps, 'replayed checkout ref added a stamp');
  // another user replaying the owner's key and body is a separate scope, but the checkout ref still dedupes
  const staffReplay = await staffA.post(`${t}/visits`, { memberId: f.memberA2, checkoutRef: `chk-${RUN}-r1` }, key);
  assert.equal(staffReplay.json.member.stamps, v1.json.member.stamps);
  // redemption ref replay (no reward is ready, so both answers must be the same refusal, and stamps unchanged)
  const r1 = await A.c.post(`${t}/redemptions`, { memberId: f.memberA2, redemptionRef: `red-${RUN}-1` }, idem());
  const r2 = await A.c.post(`${t}/redemptions`, { memberId: f.memberA2, redemptionRef: `red-${RUN}-1` }, idem());
  assert.equal(r1.status, r2.status);
  // tablet code: one stamp per card per window, a second scan is a duplicate or a cooldown
  const code = await fetch(`${BASE}/api/station/code`, { headers: { 'x-station-token': f.stationTokenA } }).then((r) => r.json());
  const raw = code.stampUrl.split('#')[1];
  const c1 = new Client();
  const s1 = await c1.post('/api/public/station/stamp', { code: raw, cardTokens: [f.custA2.token] });
  const s2 = await c1.post('/api/public/station/stamp', { code: raw, cardTokens: [f.custA2.token] });
  assert.ok([201, 409].includes(s1.status), `tablet stamp -> ${s1.status} ${s1.text}`);
  assert.ok(s2.status === 409 || (s2.status === 200 && s2.json.duplicate === true), `tablet replay -> ${s2.status} ${s2.text}`);
  // ROADMAP-2 Phase 1: one code = one stamp on one card. A code a card already claimed is refused for any other card
  // (relay), and the same card with the next (fresh) code is still held by the cooldown.
  if (s1.status === 201) {
    const relay = await new Client().post('/api/public/station/stamp', { code: raw, cardTokens: [custA.token] });
    assert.equal(relay.status, 409, `relayed tablet code -> ${relay.status} ${relay.text}`);
    assert.equal(relay.json?.error?.code, 'CODE_USED');
  }
  const next = await fetch(`${BASE}/api/station/code`, { headers: { 'x-station-token': f.stationTokenA } }).then((r) => r.json());
  if (s1.status === 201) assert.notEqual(next.stampUrl, code.stampUrl, 'tablet did not move to a fresh code after a stamp');
  const s3 = await c1.post('/api/public/station/stamp', { code: next.stampUrl.split('#')[1], cardTokens: [f.custA2.token] });
  assert.ok(s3.status === 409 || (s3.status === 200 && s3.json.duplicate === true), `fresh code, same card -> ${s3.status} ${s3.text}`);
});

// ---------------------------------------------------------------- 12. Wallet save JWT
const b64urlJson = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const decodePart = (p) => JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));

test('Wallet save JWT: right claims, verifies against the issuer key; altered claims, a wrong key, alg=none or another shop\'s object do not', async (t) => {
  const f = await v4Fixtures();
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  if (cfg.walletMode !== 'google') return t.skip(`wallet mode ${cfg.walletMode}: no signed save link`);
  // try to steer the save link to shop B with extra body fields: ignored, the card token decides
  const save = await past429(() => f.custA2.cust.post('/api/public/card/save', { cardToken: f.custA2.token, tenantId: B.tid, memberId: memberB, objectId: `x.huhperks_${B.tid}_${memberB}` }));
  assert.equal(save.status, 200, `save ${save.status}`);
  const jwtA = save.json.saveUrl.replace('https://pay.google.com/gp/v/save/', '');
  const [h, p, sig] = jwtA.split('.');
  const header = decodePart(h), claims = decodePart(p);
  assert.equal(header.alg, 'RS256');
  assert.equal(claims.aud, 'google');
  assert.equal(claims.typ, 'savetowallet');
  assert.deepEqual(claims.origins, [BASE]);
  assert.ok(Math.abs(claims.iat - Date.now() / 1000) < 600, 'iat is not now');
  const objs = claims.payload.loyaltyObjects;
  assert.equal(objs.length, 1);
  assert.ok(objs[0].id.endsWith(`huhperks_${A.tid}_${f.memberA2}`), 'object id is not this card');
  assert.ok(objs[0].classId.includes(`huhperks_${A.tid}_`), 'class is not this shop');
  assert.ok(!p.includes(Buffer.from(B.tid).toString('base64url').slice(0, 8)) && !JSON.stringify(claims).includes(B.tid), 'JWT names shop B');
  assert.ok(!JSON.stringify(claims).includes('Secta'), 'JWT carries the first name');
  assert.ok(!('loyaltyClasses' in claims.payload) && !('genericObjects' in claims.payload), 'JWT defines more than one object');
  // B's own link, for the swap
  const saveB = await past429(() => f.custB2.cust.post('/api/public/card/save', { cardToken: f.custB2.token }));
  assert.equal(saveB.status, 200, `save B ${saveB.status}`);
  const claimsB = decodePart(saveB.json.saveUrl.split('/').pop().split('.')[1]);
  // the issuer's published certificates (public; the service account email is never printed)
  const certs = await (await fetch(`https://www.googleapis.com/service_accounts/v1/metadata/x509/${encodeURIComponent(claims.iss)}`)).json();
  const keys = Object.values(certs).map((pem) => new X509Certificate(pem).publicKey);
  assert.ok(keys.length > 0, 'no published issuer certificates');
  const verifies = (hh, pp, ss) => {
    if (decodePart(hh).alg !== 'RS256') return false; // Google accepts RS256 save JWTs only
    return keys.some((k) => { try { return createVerify('RSA-SHA256').update(`${hh}.${pp}`).verify(k, Buffer.from(ss, 'base64url')); } catch { return false; } });
  };
  assert.ok(verifies(h, p, sig), 'genuine save JWT does not verify against the issuer key');
  // altered claims: another shop's object id swapped in, keeping the signature
  const swapped = b64urlJson({ ...claims, payload: { loyaltyObjects: [{ ...objs[0], id: claimsB.payload.loyaltyObjects[0].id, classId: claimsB.payload.loyaltyObjects[0].classId }] } });
  assert.equal(verifies(h, swapped, sig), false, 'swapped object id still verifies');
  assert.equal(verifies(h, b64urlJson({ ...claims, origins: ['https://evil.example'] }), sig), false, 'altered origins verify');
  assert.equal(verifies(h, b64urlJson({ ...claims, iat: claims.iat + 86400 * 365 }), sig), false, 'altered iat verifies');
  // a wrong key
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const forgedSig = createSign('RSA-SHA256').update(`${h}.${swapped}`).sign(privateKey).toString('base64url');
  assert.equal(verifies(h, swapped, forgedSig), false, 'JWT signed with a wrong key verifies');
  // alg=none
  const none = b64urlJson({ alg: 'none', typ: 'JWT' });
  assert.equal(verifies(none, swapped, ''), false, 'alg=none verifies');
  // our own key material is not public: the forged key is not one of the issuer's
  assert.ok(!keys.some((k) => k.equals?.(createPublicKey(privateKey))), 'test key collides with issuer key');
});

// ---------------------------------------------------------------- 13. XSS + open redirects
/** Chromium for the browser probes; goes through the environment's HTTPS proxy when there is one (credentials never printed). */
async function launchBrowser(pw) {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const local = /^http:\/\/(localhost|127\.0\.0\.1)/.test(BASE);
  let proxy;
  if (px && !local) {
    const u = new URL(px);
    proxy = { server: `${u.protocol}//${u.host}`, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
  }
  return pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, ...(proxy ? { proxy } : { args: ['--no-proxy-server'] }) });
}
const XSS = [
  '"><img src=x onerror=window.__hpxss=1>',
  "<script>window.__hpxss=1</script>",
  'javascript:window.__hpxss=1',
  '" autofocus onfocus="window.__hpxss=1',
  "';window.__hpxss=1;//",
  '{{constructor.constructor(\'window.__hpxss=1\')()}}',
];

test('XSS: free-text fields refuse markup or store it as plain text (never as HTML)', async () => {
  const f = await v4Fixtures();
  const t = `/api/t/${A.tid}`;
  const cur = (await A.c.get(`${t}/program`)).json.program;
  for (const x of XSS) {
    const bracket = /[<>]/.test(x);
    const saves = [
      ['PUT', `${t}/program`, { program: { ...program(`SECTEST A ${RUN}`.slice(0, 40)), shopName: x.slice(0, 40) } }],
      ['PUT', `${t}/program`, { program: program(`SECTEST A ${RUN}`.slice(0, 40)), v2: { kind: 'stamps', config: { stamps: 6, reward: x.slice(0, 60), moment: { headline: `{name} ${x}`.slice(0, 60), message: `{visits} {reward} ${x}`.slice(0, 200), thankYouStamps: 0 } }, design: {} } }],
      ['PUT', `${t}/automations/birthday`, { enabled: true, config: { message: x.slice(0, 79), bonusStamps: 0 } }],
      ['POST', `${t}/campaigns`, { audience: 'everyone', message: x.slice(0, 79) }],
      ['PUT', `${t}/settings/details`, { value: { address: x } }],
      ['PUT', `${t}/settings/join_page`, { value: { headline: x.slice(0, 60), welcome: x } }],
      ['PUT', `${t}/locations/${A.locationId}`, { name: x.slice(0, 60), lockMessage: x.slice(0, 60) }],
      ['POST', `${t}/feedback/${f.feedbackA ?? 'fbk_x'}/reply`, { text: x }],
      ['POST', `${t}/invites`, { label: x.slice(0, 40) }],
      ['POST', `${t}/stations`, { label: x.slice(0, 40) }],
    ];
    for (const [m, p, b] of saves) {
      const r = await A.c.req(m, p, b, m === 'PUT' && p.endsWith('/program') ? idem() : undefined);
      if (bracket) assert.ok([400, 404].includes(r.status), `${m} ${p} accepted markup "${x}" -> ${r.status}`);
      else assert.ok([200, 201, 400].includes(r.status), `${m} ${p} "${x}" -> ${r.status} ${r.text.slice(0, 120)}`);
      if (r.status < 300) assert.equal(r.headers.get('content-type')?.split(';')[0], 'application/json');
    }
    const j = await joinedCustomer(A.joinCode, { firstName: x.slice(0, 40), consent: true }).catch((e) => ({ err: String(e) }));
    if (bracket) assert.ok(j.err && /400/.test(j.err), `join accepted markup first name "${x}"`);
    else if (!j.err) extraCards.push(j);
  }
  // put A's card back as it was
  await A.c.put(`${t}/program`, { program: { ...program(cur.shopName ?? `SECTEST A ${RUN}`.slice(0, 40)) } }, idem());
  // reflected: query strings never come back as HTML
  for (const p of [`/j/${A.joinCode}?src=${encodeURIComponent(XSS[0])}&ref=${encodeURIComponent(XSS[1])}`, `/signin?next=${encodeURIComponent(XSS[2])}`, `/?q=${encodeURIComponent(XSS[0])}`, `/nope/${encodeURIComponent(XSS[0])}`]) {
    const html = await (await fetch(`${BASE}${p}`)).text();
    assert.ok(!html.includes('window.__hpxss'), `${p} reflects the payload`);
  }
  // Reflected via the join API: shop A's join page now holds this test's own bracket-free payloads as stored plain text
  // (welcome = XSS[2], served as JSON with nosniff), so a plain "__hpxss" search would find the stored text, not a
  // reflection. Use a marker that exists only in the query string, and require the answer to be byte-identical to the
  // answer without ?src= / ?ref= (the query only feeds the source counter, an enum).
  const marker = `hpsrc${RUN}`;
  const plainApi = await (await fetch(`${BASE}/api/public/join/${A.joinCode}`)).text();
  const srcApi = await fetch(`${BASE}/api/public/join/${A.joinCode}?src=${encodeURIComponent(`"><img src=x onerror=window.${marker}=1>`)}&ref=${encodeURIComponent(`<script>${marker}</script>`)}`);
  const srcText = await srcApi.text();
  assert.equal(srcApi.headers.get('content-type')?.split(';')[0], 'application/json');
  assert.equal(srcApi.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(!srcText.includes(marker), 'join API reflects src/ref');
  assert.ok(!/<img|<script/i.test(srcText), 'join API returns markup');
  assert.equal(srcText, plainApi, 'join API answer changes with ?src= / ?ref=');
});

test('XSS (browser): stored plain-text payloads never run on the owner app, the join page or the card page', async (t) => {
  let pw;
  try { pw = await import('@playwright/test'); } catch { return t.skip('Playwright not installed'); }
  const f = await v4Fixtures();
  const tt = `/api/t/${A.tid}`;
  // store every bracket-free payload once more, in the fields the pages render
  const x = XSS[3];
  await A.c.post(`${tt}/campaigns`, { audience: 'everyone', message: x.slice(0, 79) });
  await A.c.put(`${tt}/automations/birthday`, { enabled: true, config: { message: XSS[4], bonusStamps: 0 } });
  await A.c.put(`${tt}/settings/join_page`, { value: { headline: XSS[5].slice(0, 60), welcome: XSS[2] } });
  // the round-5 fields too (HP-SEC-17): address, location name + lock screen, review reply, team and tablet labels
  await A.c.put(`${tt}/settings/details`, { value: { address: XSS[3] } });
  await A.c.put(`${tt}/locations/${A.locationId}`, { name: XSS[5].slice(0, 60), lockMessage: XSS[4].slice(0, 60) });
  if (f.feedbackA) await A.c.post(`${tt}/feedback/${f.feedbackA}/reply`, { text: XSS[3] });
  await A.c.post(`${tt}/invites`, { label: XSS[3].slice(0, 40) });
  await A.c.post(`${tt}/stations`, { label: XSS[4].slice(0, 40) });
  const xc = await joinedCustomer(A.joinCode, { firstName: XSS[4].slice(0, 40), consent: true });
  extraCards.push(xc);
  const browser = await launchBrowser(pw);
  const ctx = await browser.newContext();
  const [name, value] = A.c.cookie.split('=');
  await ctx.addCookies([{ name, value, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs++; d.dismiss().catch(() => {}); });
  const pages = ['/app', '/app/customers', '/app/campaigns', '/app/card', '/app/card/design', '/app/reward', '/app/numbers', '/app/shop', '/app/settings', '/app/locations', '/app/team', '/app/feedback', '/app/join-page', '/app/station', '/app/stamp', '/app/poster', '/app/account', `/j/${A.joinCode}?src=${encodeURIComponent(XSS[3])}`, `/card#${xc.token}`, `/signin?next=${encodeURIComponent('javascript:window.__hpxss=1')}`];
  try {
    for (const p of pages) {
      await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1800);
      await page.mouse.move(200, 200);
      const hit = await page.evaluate(() => (window).__hpxss === 1 || !!document.querySelector('[onfocus*="__hpxss"],[onerror*="__hpxss"],[href^="javascript:"]'));
      assert.equal(hit, false, `${p}: payload became live markup`);
    }
    assert.equal(dialogs, 0);
  } finally {
    await browser.close();
  }
  void f;
});

/** Browser-widget double for Turnstile (same as e2e/turnstile-stub.ts): issues the always-pass test token. */
const TURNSTILE_WIDGET_STUB = `(() => {
  const widgets = new Map(); let n = 0;
  const issue = (id) => setTimeout(() => { const o = widgets.get(id); if (o && o.callback) o.callback(${JSON.stringify(TURNSTILE_TEST_TOKEN)}); }, 30);
  window.turnstile = {
    render(el, opts) { const id = 'stub-' + (++n); widgets.set(id, opts); issue(id); return id; },
    reset(id) { issue(id); },
    remove(id) { widgets.delete(id); },
    getResponse() { return ${JSON.stringify(TURNSTILE_TEST_TOKEN)}; },
  };
})();`;

test('open redirects: next parameters only ever lead to this app', async (t) => {
  let pw;
  try { pw = await import('@playwright/test'); } catch { return t.skip('Playwright not installed'); }
  const browser = await launchBrowser(pw);
  const ctx = await browser.newContext();
  // The sign-in posted no Turnstile token (pressed before the widget was ready, and the sandbox Chromium cannot rely on
  // the real widget), so the Worker answered 400 HUMAN_CHECK_FAILED and the page stayed on /signin. Serve the same
  // widget double the Playwright suite uses (e2e/turnstile-stub.ts): it hands the page Cloudflare's always-pass test token, and the Worker still
  // checks it with the real Siteverify endpoint. Only the browser widget is replaced; no application code changes.
  await ctx.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: TURNSTILE_WIDGET_STUB }));
  const page = await ctx.newPage();
  try {
    // Three real sign-ins (the sign-in limit is per IP and shared with the rest of this suite); all seven payloads are also checked against the app's own rule in tests/unit/safe-next.test.ts.
    for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      await page.goto(`${BASE}/signin?next=${encodeURIComponent(next)}`);
      // Submit only once the page has its config and the widget has rendered: pressed earlier, the form has no site
      // key yet and posts no Turnstile token (400 HUMAN_CHECK_FAILED).
      await page.waitForFunction(() => !!window.turnstile, null, { timeout: 20000 });
      await page.waitForTimeout(300);
      await page.getByLabel(/email/i).first().fill(A.email);
      await page.getByLabel(/password/i).first().fill(`pw-${RUN}-A-long`);
      // The sign-in limit (10 per 15 minutes per IP) is shared with the rest of this suite and anything else on this
      // IP: if the sign-in answers 429, wait out its Retry-After and press the button again (at most three times).
      for (let attempt = 0; ; attempt++) {
        const [res] = await Promise.all([
          page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST', { timeout: 20000 }),
          page.getByRole('button', { name: /^sign in( and continue)?$/i }).first().click(),
        ]);
        if (res.status() !== 429 || attempt >= 3) {
          assert.equal(res.status(), 200, `sign-in for next=${next} -> ${res.status()} ${(await res.text().catch(() => '')).slice(0, 160)}`);
          break;
        }
        const ms = retryAfterMs({ headers: { get: (k) => res.headers()[k.toLowerCase()] } });
        console.log(`# sign-in 429, waiting ${Math.round(ms / 1000)} s (Retry-After)`);
        await page.waitForTimeout(ms);
      }
      await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 20000 });
      const u = new URL(page.url());
      assert.equal(u.origin, BASE, `next=${next} left the app: ${page.url()}`);
      assert.match(u.pathname, /^\/(app|create)/, `next=${next} landed on ${u.pathname}`);
      await ctx.clearCookies();
    }
  } finally {
    await browser.close();
  }
});

test('frontend bundle: no other shop ids, no debug or stack text, no save JWTs', async () => {
  const html = await (await fetch(`${BASE}/`)).text();
  const js = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  for (const s of js) {
    const body = await (await fetch(`${BASE}${s}`)).text();
    assert.ok(!/pay\.google\.com\/gp\/v\/save\/eyJ/.test(body), `${s} carries a save JWT`);
    assert.ok(!/ten_[A-Za-z0-9_-]{22}|mbr_[A-Za-z0-9_-]{22}/.test(body), `${s} carries a tenant or member id`);
    assert.ok(!/localhost:8787|wrangler dev|debugger;/.test(body), `${s} carries debug text`);
  }
  for (const p of ['/api/debug', '/api/t/x/dev', '/__debug', '/.env', '/.git/config', '/wrangler.jsonc', '/src/worker/index.ts', '/package.json']) {
    const r = await fetch(`${BASE}${p}`);
    const tx = await r.text();
    assert.ok(r.status === 404 || (r.status === 200 && /<!doctype html>/i.test(tx) && !/"dependencies"|\[core\]|compatibility_date/.test(tx)), `${p} -> ${r.status}`);
  }
  // errors are plain JSON with no stack
  const bad = await fetch(`${BASE}/api/t/${A.tid}/campaigns`, { method: 'POST', headers: { origin: BASE, cookie: A.c.cookie, 'content-type': 'application/json' }, body: '{"audience":' });
  assert.ok([400, 413].includes(bad.status), `malformed JSON -> ${bad.status}`);
  assert.ok(!/at .*\.(ts|js):\d+|stack|Error:/i.test(await bad.text()));
});

test('security headers on v4 pages, media and generated Wallet art', async () => {
  for (const p of ['/app/campaigns', '/app/card/design', '/create', `/j/${A.joinCode}`, '/card', '/s', '/privacy']) assertSecurityHeaders((await fetch(`${BASE}${p}`)).headers, p);
  const f = await v4Fixtures();
  const m = await fetch(`${BASE}/media/${f.assetA}`);
  assert.equal(m.status, 200);
  assert.match(m.headers.get('content-security-policy') ?? '', /sandbox/);
  assert.equal(m.headers.get('x-content-type-options'), 'nosniff');
  assert.match(m.headers.get('content-type') ?? '', /^image\//);
});

test('onboarding + templates: one shop per owner, templates and names validated, no shop without a session or from another origin', async () => {
  const body = { program: program(`SECTEST second ${RUN}`.slice(0, 40)) };
  assert.equal((await B.c.post('/api/shops', body, idem())).status, 409, 'owner made a second shop');
  assert.equal((await new Client().post('/api/shops', body, idem())).status, 401, 'signed-out shop');
  assert.equal((await B.c.post('/api/shops', body, { ...idem(), origin: 'https://evil.example' })).status, 403, 'cross-origin shop');
  assert.equal((await staffA.post('/api/shops', { program: { ...program('SECTEST x'), template: 'evil' } }, idem())).status, 400, 'unknown template accepted');
  assert.equal((await staffA.post('/api/shops', { program: { ...program('SECTEST x'), shopName: '"><svg onload=alert(1)>' } }, idem())).status, 400, 'markup shop name accepted');
  assert.equal((await staffA.post('/api/shops', { program: program('SECTEST x'), v2: { kind: 'evil' } }, idem())).status, 400, 'unknown card kind accepted');
  assert.equal((await staffA.post('/api/shops', { program: program('SECTEST x'), locationName: '<b>x</b>' }, idem())).status, 400, 'markup location name accepted');
  // the public template + config data carries no tenant ids
  const cfg = await (await fetch(`${BASE}/api/config`)).text();
  assert.ok(!/ten_[A-Za-z0-9_-]{22}/.test(cfg));
});

// ---------------------------------------------------------------- v5 (2026-12-14)
const toPublic = (id) => id.replace(/^ten_/, 'shop_').replace(/^mbr_/, 'crd_');
const V5 = {};
async function v5Fixtures() {
  if (V5.ready) return V5;
  const wh = await A.c.post(`/api/t/${A.tid}/webhooks`, { url: 'https://webhook-sectest.huhbyteai.com/in', description: 'SECTEST', events: ['*'] });
  assert.equal(wh.status, 201, `webhook create ${wh.status} ${wh.text}`);
  assert.match(wh.json.secret, /^whsec_[A-Za-z0-9_-]{43}$/);
  V5.webhookA = wh.json.endpoint.id;
  const up = await fetch(`${BASE}/api/t/${A.tid}/media`, { method: 'POST', headers: { origin: BASE, cookie: A.c.cookie, 'content-type': 'image/png' }, body: png64() });
  assert.equal(up.status, 201, `media upload ${up.status} ${await up.clone().text()}`);
  V5.mediaA = (await up.json()).media.id;
  V5.ready = true;
  return V5;
}

test('v5: shop B gets 404 on every v5 route of shop A, by internal id AND by public id', async () => {
  const f = await v5Fixtures();
  for (const tid of [A.tid, toPublic(A.tid)]) {
    const t = `/api/t/${tid}`;
    const routes = [
      ['GET', `${t}/events`], ['GET', `${t}/events?after=0`], ['GET', `${t}/webhooks`], ['POST', `${t}/webhooks`, { url: 'https://evil.example/in', events: ['*'] }],
      ['POST', `${t}/webhooks/${f.webhookA}/rotate`], ['POST', `${t}/webhooks/${f.webhookA}/disable`], ['GET', `${t}/webhooks/${f.webhookA}/deliveries`],
      ['GET', `${t}/integrations`], ['GET', `${t}/media`], ['GET', `${t}/media/${f.mediaA}`], ['POST', `${t}/media/${f.mediaA}/delete`],
      ['GET', `${t}/shop/close`], ['POST', `${t}/shop/close`, { confirmName: 'x' }],
      ['PUT', `${t}/settings/counter`, { value: { cooldownMinutes: 0 } }],
      ['POST', `${t}/campaigns`, { kind: 'service', audience: 'everyone', message: 'hijack notice', offer: null }],
    ];
    for (const [m, p, b] of routes) {
      const r = await B.c.req(m, p, b, m === 'GET' ? undefined : idem());
      assert.equal(r.status, 404, `${m} ${p} -> ${r.status} ${r.text.slice(0, 160)}`);
    }
  }
  // B's own path with A's object ids reaches nothing either
  const tb = `/api/t/${B.tid}`;
  for (const [m, p] of [['GET', `${tb}/media/${f.mediaA}`], ['POST', `${tb}/media/${f.mediaA}/delete`], ['POST', `${tb}/webhooks/${f.webhookA}/rotate`], ['GET', `${tb}/webhooks/${f.webhookA}/deliveries`], ['GET', `${tb}/members/${toPublic(memberA)}`]]) {
    const r = await B.c.req(m, p, m === 'GET' ? undefined : {}, m === 'GET' ? undefined : idem());
    assert.equal(r.status, 404, `${m} ${p} -> ${r.status}`);
  }
  // A's webhook and photo are untouched
  const list = (await A.c.get(`/api/t/${A.tid}/webhooks`)).json.endpoints;
  assert.ok(list.some((e) => e.id === f.webhookA && e.status === 'active'), "A's webhook changed");
  const img = await fetch(`${BASE}/api/t/${A.tid}/media/${f.mediaA}`, { headers: { cookie: A.c.cookie } });
  assert.equal(img.status, 200);
  assert.match(img.headers.get('cache-control') ?? '', /private/);
  assert.match(img.headers.get('content-security-policy') ?? '', /sandbox/);
});

test('v5: events carry public ids only; webhook secrets are shown once and never listed', async () => {
  const f = await v5Fixtures();
  const ev = await A.c.get(`/api/t/${A.tid}/events?after=0`);
  assert.equal(ev.status, 200, ev.text);
  const txt = JSON.stringify(ev.json);
  assert.ok(ev.json.events.length > 0, 'no events');
  assert.ok(!/\b(ten|mbr|usr|red|wms)_[A-Za-z0-9_-]{16,}/.test(txt), 'internal ids in events');
  assert.ok(!/@huhperks-sectest\.invalid|Secta|Sectb/.test(txt), 'personal data in events');
  const list = await A.c.get(`/api/t/${A.tid}/webhooks`);
  assert.ok(!/whsec_/.test(list.text), 'webhook secret listed');
  const d = await A.c.get(`/api/t/${A.tid}/webhooks/${f.webhookA}/deliveries`);
  assert.equal(d.status, 200);
  // http:// and private targets are refused
  for (const url of ['http://hooks.example.com/in', 'https://127.0.0.1/in', 'https://localhost/in', 'https://169.254.169.254/latest']) {
    const r = await A.c.post(`/api/t/${A.tid}/webhooks`, { url, events: ['*'] });
    assert.equal(r.status, 400, `${url} -> ${r.status}`);
  }
  // switch the synthetic endpoint off again so staging's cron stops retrying it
  assert.equal((await A.c.post(`/api/t/${A.tid}/webhooks/${f.webhookA}/disable`, {}, idem())).status, 200);
});

test('v5: staff and managers cannot reach owner-only webhooks, shop close or photo delete', async () => {
  const f = await v5Fixtures();
  const t = `/api/t/${A.tid}`;
  for (const who of [staffA, managerA]) {
    for (const [m, p, b] of [['GET', `${t}/webhooks`], ['POST', `${t}/webhooks`, { url: 'https://x.example/in', events: ['*'] }], ['POST', `${t}/webhooks/${f.webhookA}/disable`], ['GET', `${t}/shop/close`], ['POST', `${t}/shop/close`, { confirmName: 'x' }]]) {
      const r = await who.req(m, p, b, m === 'GET' ? undefined : idem());
      assert.equal(r.status, 403, `${m} ${p} -> ${r.status}`);
    }
  }
  assert.equal((await staffA.post(`${t}/media/${f.mediaA}/delete`, {}, idem())).status, 403, 'staff deleted a photo');
  assert.equal((await staffA.put(`${t}/settings/counter`, { value: { cooldownMinutes: 0 } })).status, 403, 'staff changed the cooldown');
});

test('v5: photo upload refuses wrong bytes, wrong type and oversize', async () => {
  const t = `${BASE}/api/t/${A.tid}/media`;
  const h = (ct) => ({ origin: BASE, cookie: A.c.cookie, 'content-type': ct });
  const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
  assert.equal((await fetch(t, { method: 'POST', headers: h('image/png'), body: html })).status, 415, 'html as png');
  assert.equal((await fetch(t, { method: 'POST', headers: h('image/svg+xml'), body: new TextEncoder().encode('<svg/>') })).status, 415, 'svg');
  const big = new Uint8Array(210_000); big.set(png64().subarray(0, 24));
  assert.equal((await fetch(t, { method: 'POST', headers: h('image/png'), body: big })).status, 413, 'oversize');
  assert.equal((await fetch(t, { method: 'POST', headers: { ...h('image/png'), origin: 'https://evil.example' }, body: png64() })).status, 403, 'cross-origin upload');
});

test('v5: Apple Wallet routes are off (404) on staging; no pass is issued', async () => {
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  assert.equal(cfg.appleWallet, 'design-preview-only');
  const serial = `apl${'0'.repeat(32)}`;
  const tok = 'A'.repeat(43);
  const probes = [
    ['POST', `/apple/v1/devices/abcdef123456/registrations/pass.com.huhbyte.perks/${serial}`],
    ['DELETE', `/apple/v1/devices/abcdef123456/registrations/pass.com.huhbyte.perks/${serial}`],
    ['GET', '/apple/v1/devices/abcdef123456/registrations/pass.com.huhbyte.perks'],
    ['GET', `/apple/v1/passes/pass.com.huhbyte.perks/${serial}`],
    ['POST', '/apple/v1/log'],
  ];
  for (const [m, p] of probes) {
    const r = await fetch(`${BASE}${p}`, { method: m, headers: { authorization: `ApplePass ${tok}`, 'content-type': 'application/json' }, body: m === 'GET' ? undefined : '{}' });
    assert.ok([401, 404].includes(r.status), `${m} ${p} -> ${r.status}`);
  }
  const r = await past429(() => custA.cust.post('/api/public/card/apple', { cardToken: custA.token }));
  assert.equal(r.status, 404, `card/apple -> ${r.status}`);
});

test('v5: cooldown setting — off, custom, owner override logged, staff refused, out of range 400, idempotent retry', async () => {
  const t = `/api/t/${A.tid}`;
  assert.equal((await A.c.put(`${t}/settings/counter`, { value: { cooldownMinutes: -1 } })).status, 400);
  assert.equal((await A.c.put(`${t}/settings/counter`, { value: { cooldownMinutes: 7 * 24 * 60 + 1 } })).status, 400);
  const cust = await joinedCustomer(A.joinCode); extraCards.push(cust);
  const mid = (await A.c.post(`${t}/lookup`, { code: cust.code })).json.member.id;
  // off: two different checkouts back to back both count
  assert.equal((await A.c.put(`${t}/settings/counter`, { value: { cooldownMinutes: 0 } })).status, 200);
  assert.equal((await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-1` }, idem())).status, 201);
  const second = await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-2` }, idem());
  assert.equal(second.status, 201, `off: ${second.status} ${second.text}`);
  // idempotent retry: same checkout again with a new key is a duplicate, not a stamp
  const retry = await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-2` }, idem());
  assert.equal(retry.json.duplicate, true);
  assert.equal(retry.json.member.stamps, second.json.member.stamps);
  // custom 30 min: staff are told to ask; owner may override, and it is audited
  assert.equal((await A.c.put(`${t}/settings/counter`, { value: { cooldownMinutes: 30 } })).status, 200);
  const blocked = await staffA.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-3`, stampAgain: true }, idem());
  assert.equal(blocked.status, 409, `staff override: ${blocked.status}`);
  const owner = await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-4` }, idem());
  assert.equal(owner.status, 409);
  const over = await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `cd-${RUN}-5`, stampAgain: true }, idem());
  assert.equal(over.status, 201, `owner override: ${over.status} ${over.text}`);
  const aud = await A.c.get(`${t}/audit`);
  assert.ok(JSON.stringify(aud.json).includes('visit.cooldown_override'), 'override not audited');
  assert.equal((await A.c.put(`${t}/settings/counter`, { value: { cooldownMinutes: 240 } })).status, 200);
});

test('v5: service notices are limited to one per 30 days and never carry an offer', async () => {
  const t = `/api/t/${A.tid}`;
  const offer = { kind: 'free_item', value: 1, onWhat: 'coffee', lastDay: '2099-01-01' };
  assert.equal((await A.c.post(`${t}/campaigns`, { kind: 'service', audience: 'everyone', message: 'SECTEST hours', offer })).status, 400, 'offer on a service notice');
  const n1 = await A.c.post(`${t}/campaigns`, { kind: 'service', audience: 'everyone', message: `SECTEST closed Monday ${RUN}`.slice(0, 60), offer: null, send: true });
  assert.ok([201, 429].includes(n1.status), `first notice ${n1.status} ${n1.text}`);
  const n2 = await A.c.post(`${t}/campaigns`, { kind: 'service', audience: 'everyone', message: 'SECTEST second notice', offer: null, send: true });
  assert.equal(n2.status, 429, `second notice inside 30 days: ${n2.status} ${n2.text}`);
  const list = await A.c.get(`${t}/campaigns`);
  assert.equal(list.json.serviceNotice.allowed, false);
});

test('v5: shop close needs the owner, an export and the exact name; a closed shop is gone', async () => {
  const t = `/api/t/${B.tid}`;
  const name = (await B.c.get(`${t}/shop/close`)).json.shopName;
  assert.ok(name);
  assert.equal((await A.c.post(`${t}/shop/close`, { confirmName: name }, idem())).status, 404, 'A closed B');
  const ex = await B.c.get(`${t}/export`);
  assert.equal(ex.status, 200);
  assert.equal((await B.c.post(`${t}/shop/close`, { confirmName: `${name} x` }, idem())).status, 400, 'wrong name accepted');
  const cl = await B.c.post(`${t}/shop/close`, { confirmName: name }, idem());
  assert.equal(cl.status, 200, `close: ${cl.status} ${cl.text}`);
  assert.equal(cl.json.purgeAfterDays, 30);
  assert.equal((await B.c.get(`${t}/program`)).status, 404, 'closed shop still answers');
  assert.notEqual((await new Client().get(`/api/public/join/${B.joinCode}`)).status, 200, 'closed shop still takes joins');
});

test('v5: an unknown path is a real 404 page', async () => {
  const r = await fetch(`${BASE}/no-such-page-${RUN}`);
  assert.equal(r.status, 404);
  assert.match(await r.text(), /<html/i);
  const a = await fetch(`${BASE}/app/no-such-page-${RUN}`);
  assert.ok([200, 404].includes(a.status), `app deep path ${a.status}`); // the app shell renders its own not-found screen
});

test('v5: recovery-code guessing is throttled (per IP and per account)', async () => {
  const codes = [];
  for (let i = 0; i < 13; i++) {
    const r = await new Client().post('/api/auth/reset', { email: A.email, code: `ABCD-EFGH-${String(1000 + i).slice(-4)}`, password: `new-pw-${RUN}-long`, turnstileToken: TURNSTILE_TEST_TOKEN });
    codes.push(r.status);
    if (r.status === 429) break;
  }
  assert.ok(codes.includes(429), `no 429 after ${codes.length} wrong recovery codes: ${codes}`);
  assert.ok(codes.every((x) => x === 401 || x === 429), `unexpected codes ${codes}`);
  // A's owner can still use their session (a guessing attack does not end it)
  assert.equal((await A.c.get('/api/auth/me')).status, 200);
});

// The login burst spends this IP's sign-in budget (10 per 15 minutes); keep it last.
test('rate limit: repeated wrong sign-ins are throttled (runs last)', async () => {
  const c = new Client();
  const codes = [];
  for (let i = 0; i < 13; i++) codes.push((await c.post('/api/auth/login', { email: `nobody-${RUN}@huhperks-sectest.invalid`, password: 'wrong-password-123' })).status);
  assert.ok(codes.includes(429), `no 429 after ${codes.length} wrong sign-ins: ${codes}`);
  assert.ok(codes.every((x) => x === 401 || x === 429), `unexpected codes ${codes}`);
});
