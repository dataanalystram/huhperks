// v3.2: tracked offers — a message with an offer puts it on each card, one use, marked used at the counter.
import { describe, expect, it } from 'vitest';
import { joinedCustomer, ownerWithShop } from './client';

describe('tracked offers', () => {
  it('sending puts the offer on the card; staff mark it used once; the message counts it', async () => {
    const o = await ownerWithShop('Offer Cafe');
    const cust = await joinedCustomer(o.joinCode, { firstName: 'Orla', consent: true, marketing: true });
    const noConsent = await joinedCustomer(o.joinCode); // no consent: gets neither the message nor the offer
    const look = await o.c.post(`/api/t/${o.tid}/lookup`, { code: cust.code });
    const memberId = look.json.member.id as string;
    const lastDay = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Rainy day treat.', offer: { kind: 'percent_off', value: 20, onWhat: 'any pastry', lastDay }, send: true });
    expect([200, 201]).toContain(r.status);
    const card = await cust.cust.post('/api/public/card', { cardToken: cust.token });
    expect(card.json.card.offers[0].title).toMatch(/^20% off any pastry, until /);
    expect((await noConsent.cust.post('/api/public/card', { cardToken: noConsent.token })).json.card.offers ?? []).toHaveLength(0);
    const list = await o.c.get(`/api/t/${o.tid}/members/${memberId}/offers`);
    expect(list.json.offers).toHaveLength(1);
    const oid = list.json.offers[0].id;
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/offers/${oid}/use`)).status).toBe(200);
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/offers/${oid}/use`)).status).toBe(404);
    expect((await o.c.get(`/api/t/${o.tid}/members/${memberId}/offers`)).json.offers).toHaveLength(0);
    const camps = await o.c.get(`/api/t/${o.tid}/campaigns`);
    expect(camps.json.campaigns[0].offersUsed).toBe(1);
    const other = await ownerWithShop('Other Offer');
    expect((await other.c.post(`/api/t/${other.tid}/members/${memberId}/offers/${oid}/use`)).status).toBe(404);
  });
});
