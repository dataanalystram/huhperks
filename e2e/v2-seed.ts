/** API seeding for the v2 e2e specs: an owner, a stamp card in test mode and a few synthetic customers. */
import type { BrowserContext } from '@playwright/test';

export const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8788';
const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const rnd = () => Math.random().toString(36).slice(2, 8);

export class Api {
  cookie = '';
  ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  async call<T = any>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}, keepCookie = true): Promise<T> {
    const r = await fetch(BASE + path, { method, headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie');
    if (keepCookie && sc && /hp_session=/.test(sc)) this.cookie = sc.split(';')[0]!;
    const t = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${t.slice(0, 300)}`);
    return t ? JSON.parse(t) : (null as T);
  }
}

export const program = { template: 'cafe', shopName: 'E2E Milk Bar', accent: '#B8F000', stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free coffee', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null };

export async function seedShop(opts: { kind?: string; config?: Record<string, unknown>; design?: Record<string, unknown>; customers?: { name: string; visits: number }[]; welcomeStamp?: boolean } = {}) {
  const a = new Api();
  const email = `v2-${Date.now().toString(36)}${rnd()}@example.test`;
  await a.call('POST', '/api/auth/signup', { email, password: 'correct-horse-9', displayName: 'Owner', turnstileToken: TT });
  const shop = await a.call('POST', '/api/shops', { program, v2: { kind: opts.kind ?? 'stamps', config: { stamps: 8, reward: 'A free coffee', earn: { cooldownHours: 0 }, ...(opts.config ?? {}) }, design: opts.design ?? {}, placeType: 'cafe' } }, { 'idempotency-key': `k-${rnd()}${rnd()}` });
  const tid = shop.tenantId as string;
  const st = await a.call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
  const joinCode = st.program.joinCode as string;
  // A new shop gives 1 welcome stamp at join (join page settings, on by default). These specs count paid stamps from 0,
  // so their shops turn it off, as tests/integration/client.ts does; pass welcomeStamp: true to keep it.
  if (!opts.welcomeStamp) await a.call('PUT', `/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
  const members: { id: string; code: string; name: string; token: string }[] = [];
  for (const c of opts.customers ?? []) {
    const cust = new Api();
    const tok = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    const j = await cust.call('POST', `/api/public/join/${joinCode}`, { cardToken: tok, turnstileToken: TT, details: { firstName: c.name, consent: true, marketing: true } });
    const m = await a.call('POST', `/api/t/${tid}/lookup`, { code: j.card.memberCode });
    // B6: only stamp-taking kinds take a stamp at /visits (409 CARD_KIND_NO_STAMPS otherwise). A challenge visit is a
    // check-in (one a day); the other kinds have no counter flow yet, so their seeded customers simply have no visits.
    const k = opts.kind ?? 'stamps';
    if (k === 'stamps' || k === 'spin') for (let i = 0; i < c.visits; i++) await a.call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef: `chk-${rnd()}${rnd()}` }, { 'idempotency-key': `k-${rnd()}${rnd()}` });
    else if (k === 'challenge' && c.visits > 0) await a.call('POST', `/api/t/${tid}/members/${m.member.id}/checkin`, {});
    members.push({ id: m.member.id, code: j.card.memberCode, name: c.name, token: tok });
  }
  return { api: a, email, tid, joinCode, members };
}

export async function signIn(ctx: BrowserContext, a: Api) {
  const [name, value] = a.cookie.split('=');
  await ctx.addCookies([{ name: name!, value: value!, url: BASE }]);
}
