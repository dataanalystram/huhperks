import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../../src/worker/index';
import type { Env } from '../../src/worker/env';

/**
 * Calls the Worker's fetch handler in the test isolate, then waits for its waitUntil work (so isolated storage
 * never sees a write after the test ends). Not SELF.fetch: in @cloudflare/vitest-pool-workers 0.10.x every SELF
 * request constructs the entrypoint wrapper, which wraps the wrapper's prototype in one more Proxy
 * (createProxyPrototypeClass in test-internal.mjs). With singleWorker the chain grows across the whole run, and
 * after ~3,000 requests a property read recurses through every Proxy and workerd throws "Maximum call stack size
 * exceeded" (the last three test files on CI once challenge.test.ts was added).
 */
export async function dispatch(url: string, init: RequestInit) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(url, init), env as unknown as Env, ctx);
  const text = await res.text();
  await waitOnExecutionContext(ctx);
  return { res, text };
}
import { TEMPLATES } from '../../src/shared/program';

export const ORIGIN = 'https://perks.test';
export const TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const HUMAN_PATH = /^\/api\/(auth\/(signup|login)|public\/join\/)/;

export class Client {
  cookie = '';
  ip: string;
  constructor(ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {
    this.ip = ip;
  }
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { origin: ORIGIN, 'cf-connecting-ip': this.ip, ...headers };
    if (this.cookie) h.cookie = this.cookie;
    let payload: BodyInit | undefined;
    // Like the browser widget: forms behind Turnstile carry a token unless the test sets one explicitly.
    if (method === 'POST' && body && typeof body === 'object' && !(body instanceof Uint8Array) && HUMAN_PATH.test(path) && !('turnstileToken' in body)) {
      body = { ...(body as Record<string, unknown>), turnstileToken: TEST_TOKEN };
    }
    if (body instanceof Uint8Array) payload = body as unknown as BodyInit;
    else if (body !== undefined) {
      payload = JSON.stringify(body);
      h['content-type'] ??= 'application/json';
    }
    const { res, text } = await dispatch(`${ORIGIN}${path}`, { method, headers: h, body: payload, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) {
      const m = /(__Host-hp_session|hp_session)=([^;]*)/.exec(set);
      if (m) this.cookie = m[2] ? `${m[1]}=${m[2]}` : '';
      if (/Max-Age=0/i.test(set)) this.cookie = '';
    }
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  get(p: string) { return this.req('GET', p); }
  post(p: string, b: unknown = {}, h: Record<string, string> = {}) { return this.req('POST', p, b, h); }
  put(p: string, b: unknown = {}, h: Record<string, string> = {}) { return this.req('PUT', p, b, h); }
}

let seq = 0;
export const idem = () => ({ 'idempotency-key': `idem-${Date.now()}-${++seq}-${Math.random().toString(36).slice(2)}` });

export async function ownerWithShop(name = 'Synthetic Barbers', opts: { welcomeStamp?: boolean } = {}) {
  const c = new Client();
  const email = `owner${++seq}.${Math.random().toString(36).slice(2, 7)}@example.test`;
  const s = await c.post('/api/auth/signup', { email, password: 'correct-horse-9', displayName: 'Owner' });
  if (s.status !== 201) throw new Error(`signup ${s.status} ${s.text}`);
  const shop = await c.post('/api/shops', { program: { ...TEMPLATES.barber.defaults, shopName: name, stampsRequired: 8 } }, idem());
  if (shop.status !== 201) throw new Error(`shop ${shop.status} ${shop.text}`);
  const tid = shop.json.tenantId as string;
  const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
  if (st.status !== 200) throw new Error(`status ${st.status} ${st.text}`);
  // A new shop promises (and now gives) 1 welcome stamp at join. These suites count paid stamps from 0, so their shops
  // turn it off; welcome-stamp.test.ts covers it on (welcomeStamp: true).
  if (!opts.welcomeStamp) {
    const w = await c.put(`/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
    if (w.status !== 200) throw new Error(`join_page ${w.status} ${w.text}`);
  }
  return { c, email, tid, locationId: shop.json.locationId as string, joinCode: st.json.program.joinCode as string };
}

export function cardToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** details: e.g. { firstName: 'Ana', consent: true } to join with the consent box ticked (messages need it). */
export async function joinedCustomer(joinCode: string, details?: Record<string, unknown>) {
  const cust = new Client();
  const t = cardToken();
  const j = await cust.post(`/api/public/join/${joinCode}`, { cardToken: t, ...(details ? { details } : {}) });
  if (j.status !== 201) throw new Error(`join ${j.status} ${j.text}`);
  return { cust, token: t, code: j.json.card.memberCode as string };
}

export async function staffFor(owner: Awaited<ReturnType<typeof ownerWithShop>>) {
  const inv = await owner.c.post(`/api/t/${owner.tid}/invites`, { label: 'Chair 2' });
  const tok = (inv.json.inviteUrl as string).split('#')[1]!;
  const s = new Client();
  const acc = await s.post(`/api/auth/invite/${tok}/accept`, { email: `staff${++seq}@example.test`, password: 'staff-password-1', displayName: 'Aoife' });
  if (acc.status !== 200) throw new Error(`accept ${acc.status} ${acc.text}`);
  return { s, inviteToken: tok };
}

/**
 * Older data: a design-only kind as the ACTIVE revision. The API no longer does this while a counter-ready card is
 * active (card-section fix 2: it saves a per-kind design instead), so the guards that still protect such shops are
 * tested by writing the revision through the service, as an older release would have.
 */
export async function legacyDesignOnlyRevision(tid: string, kind: string, config: Record<string, unknown> = {}) {
  const { saveRevision } = await import('../../src/worker/services/programs');
  const { parseKindConfig } = await import('../../src/shared/schemas/programs');
  const { parseDesign } = await import('../../src/shared/schemas/design');
  const owner = await env.DB.prepare(`SELECT user_id FROM tenant_users WHERE tenant_id = ? AND role = 'owner'`).bind(tid).first<{ user_id: string }>();
  const cfg = parseKindConfig(kind as never, config);
  const des = parseDesign({});
  if (!cfg.ok || !des.ok) throw new Error('bad legacy config');
  await saveRevision(env.DB, { tenantId: tid, userId: owner!.user_id, input: { ...TEMPLATES.barber.defaults, shopName: 'Legacy Shop', stampsRequired: 10 }, v2: { kind: kind as never, config: cfg.value, design: des.value, placeType: null } });
}
