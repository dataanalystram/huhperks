import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, joinedCustomer, ownerWithShop } from './client';

const card = (j: Awaited<ReturnType<typeof joinedCustomer>>) => j.cust.post('/api/public/card', { cardToken: j.token });
const save = async (j: Awaited<ReturnType<typeof joinedCustomer>>) => {
  expect((await j.cust.post('/api/public/card/save', { cardToken: j.token })).status).toBe(200);
  return j;
};

describe('public join authority', () => {
  it('discards disabled fields even with details consent and persists an enabled day/month pair and email', async () => {
    const o = await ownerWithShop('Join field policy');
    const settings = `/api/t/${o.tid}/settings/join_page`;
    const j = `/api/public/join/${o.joinCode}`;
    const first = new Client();
    expect((await o.c.put(settings, { value: { askBirthday: true, askEmail: true } })).status).toBe(200);
    expect((await first.get(j)).json.program.joinPage).toMatchObject({ askBirthday: true, askEmail: true });
    const details = { firstName: 'Sample', email: 'Sample@EXAMPLE.TEST', birthdayMonth: 2, birthdayDay: 29, consent: true, marketing: true };

    // The prompts can change while a browser has the join page open.
    expect((await o.c.put(settings, { value: { askBirthday: false, askEmail: false } })).status).toBe(200);
    const stale = await joinedCustomer(o.joinCode, details);
    const saved = (memberCode: string) => env.DB.prepare(
      `SELECT cu.first_name, cu.email, cu.birthday_month, cu.birthday_day, cu.marketing_consent_at
       FROM customers cu JOIN members m ON m.customer_id = cu.id AND m.tenant_id = cu.tenant_id
       WHERE m.member_code = ? AND m.tenant_id = ?`,
    ).bind(memberCode, o.tid).first();
    expect(await saved(stale.code)).toMatchObject({ first_name: 'Sample', email: null, birthday_month: null, birthday_day: null, marketing_consent_at: expect.any(Number) });

    expect((await o.c.put(settings, { value: { askBirthday: true, askEmail: true } })).status).toBe(200);
    const token = cardToken();
    const partial = await first.post(j, { cardToken: token, details: { birthdayDay: 29, consent: true } });
    expect(partial.status).toBe(400);
    expect(partial.json.error.fields).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'birthdayDay' })]));
    const complete = await first.post(j, { cardToken: token, details });
    expect(complete.status).toBe(201);
    expect(await saved(complete.json.card.memberCode)).toMatchObject({ first_name: 'Sample', email: 'sample@example.test', birthday_month: 2, birthday_day: 29 });
  });
});

describe('web-card messages and offers', () => {
  it('shows only this card’s delivered, current notes, with service notices independent from marketing', async () => {
    const o = await ownerWithShop('Message Boundaries');
    const other = await ownerWithShop('Another Message Shop');
    const yes = await save(await joinedCustomer(o.joinCode, { marketing: true }));
    const no = await save(await joinedCustomer(o.joinCode));
    const unsaved = await joinedCustomer(o.joinCode, { marketing: true });
    const foreign = await save(await joinedCustomer(other.joinCode, { marketing: true }));
    const path = `/api/t/${o.tid}/campaigns`;
    const fresh = await o.c.post(path, { audience: 'everyone', message: 'A private promotional note', send: true,
      offer: { kind: 'percent_off', value: 10, lastDay: '2099-12-01', onWhat: '' },
    });
    expect(fresh.status).toBe(201);
    expect(fresh.json.reachedPasses).toBe(1);
    expect((await card(yes)).json.card).toMatchObject({ shopNote: { text: 'A private promotional note', marketing: true }, offers: [expect.objectContaining({ title: expect.any(String) })] });
    for (const j of [no, foreign]) expect((await card(j)).json.card).toMatchObject({ shopNote: null, offers: [] });
    expect((await card(unsaved)).json.card.shopNote).toBeNull();

    // A once-delivered note is no longer current after its message retention window.
    const expiry = Date.now() - 8 * 86400_000;
    await env.DB.prepare(`UPDATE customers SET marketing_consent_at = ? WHERE tenant_id = ? AND id = (
      SELECT customer_id FROM campaign_deliveries WHERE campaign_id = ? AND tenant_id = ? AND status = 'sent'
    )`).bind(expiry - 1, o.tid, fresh.json.id, o.tid).run();
    await env.DB.prepare(`UPDATE campaign_deliveries SET sent_at = ? WHERE campaign_id = ? AND tenant_id = ?`).bind(expiry, fresh.json.id, o.tid).run();
    expect((await card(yes)).json.card.shopNote).toBeNull();
    await env.DB.prepare(`UPDATE campaign_deliveries SET sent_at = ? WHERE campaign_id = ? AND tenant_id = ?`).bind(Date.now(), fresh.json.id, o.tid).run();
    expect((await card(yes)).json.card.shopNote).toMatchObject({ text: 'A private promotional note' });

    const offerRows = "UPDATE customer_rewards SET expires_at = ? WHERE tenant_id = ? AND source_type = 'campaign' AND source_id = ?";
    await env.DB.prepare(offerRows).bind(Date.now() - 1, o.tid, fresh.json.id).run();
    expect((await card(yes)).json.card).toMatchObject({ shopNote: null, offers: [] });
    await env.DB.prepare(offerRows).bind(Date.parse('2099-12-01T23:59:59Z'), o.tid, fresh.json.id).run();

    expect((await yes.cust.post('/api/public/card/marketing', { cardToken: yes.token, on: false })).status).toBe(200);
    expect((await card(yes)).json.card).toMatchObject({ shopNote: null, offers: [], marketing: { on: false } });
    expect((await yes.cust.post('/api/public/card/marketing', { cardToken: yes.token, on: true })).status).toBe(200);
    expect((await card(yes)).json.card).toMatchObject({ shopNote: null, offers: [] });

    const second = await o.c.post(path, { audience: 'everyone', message: 'A new note to withdraw', send: true });
    expect(second.status).toBe(201);
    expect((await card(yes)).json.card.shopNote).toMatchObject({ text: 'A new note to withdraw' });
    expect((await o.c.post(`${path}/${second.json.id}/withdraw`)).status).toBe(200);
    expect((await card(yes)).json.card.shopNote).toBeNull();

    const service = await o.c.post(path, { kind: 'service', audience: 'everyone', message: 'Closed Monday for a repair', send: true });
    expect(service.status).toBe(201);
    expect((await card(no)).json.card.shopNote).toMatchObject({ text: 'Closed Monday for a repair', marketing: false });
    expect((await card(unsaved)).json.card.shopNote).toBeNull();
    expect((await card(foreign)).json.card.shopNote).toBeNull();
  });
});
