// ROADMAP-2 Phase 1 (16 Dec 2026): a separate, optional, unticked marketing consent (Irish ePrivacy S.I. 336/2011
// Reg. 13, GDPR Art. 7). Joining never needs it; offers, campaigns and automatic messages reach only customers who
// gave it; a service notice (D7) still reaches everyone; the customer withdraws it from their card page; the owner sees
// it on the customer page and in the export. Synthetic data on the local D1 (mock wallet).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, joinedCustomer, ownerWithShop } from './client';
import { MARKETING_CONSENT_VERSION } from '../../src/shared/messaging-policy';

const customerOf = async (tid: string, code: string) =>
  env.DB.prepare(
    `SELECT cu.id, cu.first_name, cu.email, cu.birthday_month, cu.consent_at, cu.marketing_consent_at, cu.marketing_consent_version, m.id AS member_id
     FROM members m JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id WHERE m.tenant_id = ? AND m.member_code = ?`,
  ).bind(tid, code).first<{ id: string; first_name: string | null; email: string | null; birthday_month: number | null; consent_at: number | null; marketing_consent_at: number | null; marketing_consent_version: string | null; member_id: string }>();

async function savedShop(name: string) {
  const o = await ownerWithShop(name);
  // not quiet hours, whatever the clock says
  expect((await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } })).status).toBe(200);
  const save = async (j: Awaited<ReturnType<typeof joinedCustomer>>) => {
    const s = await j.cust.post('/api/public/card/save', { cardToken: j.token });
    expect(s.status).toBe(200);
    return j;
  };
  return { o, save };
}

describe('join: two separate ticks', () => {
  it('no ticks: a card, no personal details, no consent of either kind', async () => {
    const o = await ownerWithShop('Consent Plain');
    const j = await joinedCustomer(o.joinCode);
    const cu = await customerOf(o.tid, j.code);
    expect(cu).toMatchObject({ first_name: null, email: null, birthday_month: null, consent_at: null, marketing_consent_at: null, marketing_consent_version: null });
    const card = await j.cust.post('/api/public/card', { cardToken: j.token });
    expect(card.json.card.marketing).toEqual({ on: false, at: null });
  });

  it('details without the details tick: 400 with a field error on consent (nothing is made)', async () => {
    const o = await ownerWithShop('Consent Strict');
    const c = new Client();
    const r = await c.post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken(), details: { firstName: 'Lena', marketing: true } });
    expect(r.status).toBe(400);
    expect(r.json.error.fields.some((f: { field: string }) => f.field === 'consent')).toBe(true);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ?`).bind(o.tid).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('the offers tick alone: marketing consent with time and wording version, still no personal details kept', async () => {
    const o = await ownerWithShop('Consent Offers Only');
    const before = Date.now();
    const j = await joinedCustomer(o.joinCode, { marketing: true });
    const cu = await customerOf(o.tid, j.code);
    expect(cu!.consent_at).toBeNull();
    expect(cu!.first_name).toBeNull();
    expect(cu!.marketing_consent_at).toBeGreaterThanOrEqual(before);
    expect(cu!.marketing_consent_version).toBe(MARKETING_CONSENT_VERSION);
    const card = await j.cust.post('/api/public/card', { cardToken: j.token });
    expect(card.json.card.marketing.on).toBe(true);
    expect(card.json.card.marketing.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const audit = await env.DB.prepare(`SELECT action, detail_json, actor_role FROM audit_events WHERE tenant_id = ? AND subject_id = ?`).bind(o.tid, cu!.member_id).all<{ action: string; detail_json: string; actor_role: string }>();
    expect(audit.results.find((a) => a.action === 'customer.marketing_consent.given')).toMatchObject({ actor_role: 'customer' });
  });

  it('the details tick alone does NOT give marketing consent (the two are never bundled)', async () => {
    const o = await ownerWithShop('Consent Details Only');
    const j = await joinedCustomer(o.joinCode, { firstName: 'Dara', consent: true });
    const cu = await customerOf(o.tid, j.code);
    expect(cu!.first_name).toBe('Dara');
    expect(cu!.consent_at).not.toBeNull();
    expect(cu!.marketing_consent_at).toBeNull();
  });
});

describe('only consenting customers get marketing', () => {
  it('a campaign with an offer skips customers without the offers tick (details tick or none); a service notice reaches all', async () => {
    const { o, save } = await savedShop('Consent Campaigns');
    const yes = await save(await joinedCustomer(o.joinCode, { marketing: true }));
    const detailsOnly = await save(await joinedCustomer(o.joinCode, { firstName: 'Noel', consent: true }));
    const none = await save(await joinedCustomer(o.joinCode));
    const offer = { kind: 'percent_off', value: 10, onWhat: '', lastDay: '2099-01-31' };
    const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Ten percent off today.', offer, send: true });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ reachedPasses: 1, skippedNoConsent: 2 });
    // the tracked offer lands only on the consenting card
    const offers = await env.DB.prepare(`SELECT member_id FROM customer_rewards WHERE tenant_id = ? AND source_type = 'campaign' AND source_id = ?`).bind(o.tid, r.json.id).all<{ member_id: string }>();
    expect(offers.results.map((x) => x.member_id)).toEqual([(await customerOf(o.tid, yes.code))!.member_id]);
    for (const j of [detailsOnly, none]) expect((await j.cust.post('/api/public/card', { cardToken: j.token })).json.card.offers ?? []).toHaveLength(0);
    // the composer counts only reachable (consenting) people
    expect((await o.c.get(`/api/t/${o.tid}/campaigns`)).json.audiences.everyone).toBe(1);
    // D7 unchanged: a service notice goes to every saved pass, without the marketing tick
    const n = await o.c.post(`/api/t/${o.tid}/campaigns`, { kind: 'service', audience: 'everyone', message: 'Closed Monday for a repair', offer: null, send: true });
    expect(n.status).toBe(201);
    expect(n.json).toMatchObject({ reachedPasses: 3, skippedNoConsent: 0 });
  });

  it('withdrawing on the card page stops the next campaign; giving it again from the card page restores it', async () => {
    const { o, save } = await savedShop('Consent Withdraw');
    const j = await save(await joinedCustomer(o.joinCode, { marketing: true }));
    const off = await j.cust.post('/api/public/card/marketing', { cardToken: j.token, on: false });
    expect(off.status).toBe(200);
    expect(off.json.marketing).toEqual({ on: false, at: null });
    let cu = await customerOf(o.tid, j.code);
    expect(cu).toMatchObject({ marketing_consent_at: null, marketing_consent_version: null });
    let r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'After withdrawal', send: true });
    expect(r.json).toMatchObject({ reachedPasses: 0, skippedNoConsent: 1 });
    // the card and its stamps stay
    expect((await j.cust.post('/api/public/card', { cardToken: j.token })).status).toBe(200);
    const on = await j.cust.post('/api/public/card/marketing', { cardToken: j.token, on: true });
    expect(on.json.marketing.on).toBe(true);
    cu = await customerOf(o.tid, j.code);
    expect(cu!.marketing_consent_version).toBe(MARKETING_CONSENT_VERSION);
    r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'After opting in again', send: true });
    expect(r.json).toMatchObject({ reachedPasses: 1, skippedNoConsent: 0 });
    const actions = (await env.DB.prepare(`SELECT action FROM audit_events WHERE tenant_id = ? AND subject_id = ? ORDER BY created_at, rowid`).bind(o.tid, cu!.member_id).all<{ action: string }>()).results.map((a) => a.action);
    expect(actions.filter((a) => a.startsWith('customer.marketing_consent'))).toEqual(['customer.marketing_consent.given', 'customer.marketing_consent.withdrawn', 'customer.marketing_consent.given']);
  });

  it('a queued campaign message is skipped when consent is withdrawn before it goes', async () => {
    const { o, save } = await savedShop('Consent Queue');
    const j = await save(await joinedCustomer(o.joinCode, { marketing: true }));
    const d = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Queued then withdrawn' });
    const cu = await customerOf(o.tid, j.code);
    await env.DB.prepare(`UPDATE campaigns SET status = 'sending' WHERE id = ?`).bind(d.json.id).run();
    await env.DB.prepare(`INSERT INTO campaign_deliveries (id, tenant_id, campaign_id, customer_id, member_id, channel, status, queued_at) VALUES ('cdl_consent_q', ?, ?, ?, ?, 'wallet', 'queued', ?)`)
      .bind(o.tid, d.json.id, cu!.id, cu!.member_id, Date.now()).run();
    await j.cust.post('/api/public/card/marketing', { cardToken: j.token, on: false });
    const { runMaintenance } = await import('../../src/worker/index');
    await runMaintenance(env as never, Date.now()); // the cron sends queued deliveries
    const st = await env.DB.prepare(`SELECT status, error FROM campaign_deliveries WHERE id = 'cdl_consent_q'`).first<{ status: string; error: string | null }>();
    expect(st).toMatchObject({ status: 'skipped', error: 'no consent' });
  });

  it('bad input: a missing on flag is 400, an unknown card is 404', async () => {
    const o = await ownerWithShop('Consent Input');
    const j = await joinedCustomer(o.joinCode);
    expect((await j.cust.post('/api/public/card/marketing', { cardToken: j.token, on: 'yes' })).status).toBe(400);
    expect((await j.cust.post('/api/public/card/marketing', { cardToken: cardToken(), on: true })).status).toBe(404);
  });
});

describe('owner view and tenant isolation', () => {
  it('the owner customer page and the export show consent; another shop sees none of it and a card token reaches only its own shop', async () => {
    const A = await ownerWithShop('Consent Shop A');
    const B = await ownerWithShop('Consent Shop B');
    const a = await joinedCustomer(A.joinCode, { firstName: 'Aine', consent: true, marketing: true });
    const b = await joinedCustomer(B.joinCode);
    const aId = (await customerOf(A.tid, a.code))!.member_id;
    const bId = (await customerOf(B.tid, b.code))!.member_id;
    await A.c.post(`/api/t/${A.tid}/visits`, { memberId: aId, checkoutRef: 'consent-a1' }, idem());
    await B.c.post(`/api/t/${B.tid}/visits`, { memberId: bId, checkoutRef: 'consent-b1' }, idem());

    const detail = await A.c.get(`/api/t/${A.tid}/members/${aId}`);
    expect(detail.json.customer.consent.marketing).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(detail.json.customer.consent.details).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(detail.json.customer.consent.marketingVersion).toBe(MARKETING_CONSENT_VERSION);
    const bDetail = await B.c.get(`/api/t/${B.tid}/members/${bId}`);
    expect(bDetail.json.customer.consent).toEqual({ details: null, marketing: null, marketingVersion: null });
    // cross-tenant: B cannot read A's customer
    expect((await B.c.get(`/api/t/${B.tid}/members/${aId}`)).status).toBe(404);
    expect([403, 404]).toContain((await B.c.get(`/api/t/${A.tid}/members/${aId}`)).status); // not a member of shop A

    const csvA = (await A.c.get(`/api/t/${A.tid}/export?format=csv`)).text;
    const [head, row] = csvA.split('\n');
    expect(head).toContain('"marketing_consent","marketing_consent_at_utc","marketing_consent_version"');
    expect(row).toMatch(/"yes","\d{4}-\d{2}-\d{2}T[^"]+Z","mkt-\d{4}-\d{2}-\d{2}"$/);
    const csvB = (await B.c.get(`/api/t/${B.tid}/export?format=csv`)).text;
    expect(csvB.split('\n')).toHaveLength(2);
    expect(csvB.split('\n')[1]).toMatch(/"no","",""$/);
    expect(csvB).not.toContain('consent-a1');
    const jsonA = (await A.c.get(`/api/t/${A.tid}/export`)).json;
    expect(jsonA.members[0]).toMatchObject({ marketing_consent_version: MARKETING_CONSENT_VERSION });

    // A's card token withdrawing consent touches only A's customer; B's customer row is untouched
    const bBefore = await customerOf(B.tid, b.code);
    expect((await a.cust.post('/api/public/card/marketing', { cardToken: a.token, on: false })).status).toBe(200);
    expect(await customerOf(B.tid, b.code)).toEqual(bBefore);
    // and B's card token giving consent never reaches A's customer
    expect((await b.cust.post('/api/public/card/marketing', { cardToken: b.token, on: true })).status).toBe(200);
    expect((await customerOf(A.tid, a.code))!.marketing_consent_at).toBeNull();
    expect((await customerOf(B.tid, b.code))!.marketing_consent_at).not.toBeNull();
  });

  it('deleting the card ends the marketing consent and its version', async () => {
    const o = await ownerWithShop('Consent Delete');
    const j = await joinedCustomer(o.joinCode, { marketing: true });
    const id = (await customerOf(o.tid, j.code))!.id;
    expect((await j.cust.post('/api/public/card/delete', { cardToken: j.token })).status).toBe(200);
    const cu = await env.DB.prepare(`SELECT marketing_consent_at, marketing_consent_version FROM customers WHERE id = ?`).bind(id).first();
    expect(cu).toEqual({ marketing_consent_at: null, marketing_consent_version: null });
  });
});
