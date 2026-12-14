// v5: the legacy routes whose contracts were tightened from "a JSON object" to their full shape (src/worker/contracts.ts).
// Each is called for real and its live response must match the pinned schema; docs/ROUTE-CONTRACTS.md lists the rest.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { CONTRACTS } from '../../src/worker/contracts';
import { idem, joinedCustomer, ownerWithShop } from './client';

function pinned(key: string, r: { status: number; json: unknown; text: string }, status = [200, 201]) {
  expect(status, `${key} -> ${r.status} ${r.text.slice(0, 200)}`).toContain(r.status);
  const c = CONTRACTS[key]!;
  expect(c.strict, `${key} is strict`).toBe(true);
  const p = c.response.safeParse(r.json);
  expect(p.success, `${key} response: ${p.success ? '' : JSON.stringify(p.error.issues).slice(0, 400)}`).toBe(true);
}

describe('tightened legacy route contracts match live responses', () => {
  it('locations, staff, invites, join link, lookup, visits, redemptions, activity, audit, automations, delete, retry', async () => {
    const A = await ownerWithShop('Contract Barbers');
    const t = `/api/t/${A.tid}`;
    pinned('POST /api/t/{tid}/program/status', await A.c.post(`${t}/program/status`, { status: 'test' }));
    pinned('GET /api/t/{tid}/locations', await A.c.get(`${t}/locations`));
    pinned('POST /api/t/{tid}/locations', await A.c.post(`${t}/locations`, { name: 'Second chair' }));
    const inv = await A.c.post(`${t}/invites`, { label: 'Chair 3' });
    pinned('POST /api/t/{tid}/invites', inv);
    pinned('GET /api/t/{tid}/staff', await A.c.get(`${t}/staff`));
    pinned('POST /api/t/{tid}/invites/{id}/revoke', await A.c.post(`${t}/invites/${inv.json.id}/revoke`));
    pinned('PUT /api/t/{tid}/join-link', await A.c.put(`${t}/join-link`, { slug: `contract-${Math.random().toString(36).slice(2, 8)}` }));
    const j = await joinedCustomer(A.joinCode);
    const look = await A.c.post(`${t}/lookup`, { code: j.code });
    pinned('POST /api/t/{tid}/lookup', look);
    const mid = look.json.member.id as string;
    pinned('GET /api/t/{tid}/members/{id}/offers', await A.c.get(`${t}/members/${mid}/offers`));
    pinned('GET /api/t/{tid}/members/{id}/gift', await A.c.get(`${t}/members/${mid}/gift`));
    let last = '';
    for (let i = 0; i < 9; i++) {
      const v = await A.c.post(`${t}/visits`, { memberId: mid, checkoutRef: `ct-${i}`, stampAgain: true }, idem());
      expect([200, 201]).toContain(v.status);
      last = v.json.visit.id;
    }
    pinned('POST /api/t/{tid}/visits/{id}/reverse', await A.c.post(`${t}/visits/${last}/reverse`, { reason: 'test' }));
    const red = await A.c.post(`${t}/redemptions`, { memberId: mid, redemptionRef: 'ct-red-1' }, idem());
    pinned('POST /api/t/{tid}/redemptions', red);
    pinned('POST /api/t/{tid}/redemptions/{id}/reverse', await A.c.post(`${t}/redemptions/${red.json.redemption.id}/reverse`, { reason: 'test' }));
    pinned('GET /api/t/{tid}/activity', await A.c.get(`${t}/activity`));
    pinned('GET /api/t/{tid}/audit', await A.c.get(`${t}/audit`));
    pinned('PUT /api/t/{tid}/automations/{kind}', await A.c.put(`${t}/automations/win_back`, { enabled: true, config: { message: 'Come back soon', bonusStamps: 1, afterDays: 30 } }));
    pinned('POST /api/t/{tid}/wallet/retry', await A.c.post(`${t}/wallet/retry`, {}));
    // a review, answered
    expect((await j.cust.post('/api/public/card/feedback', { cardToken: j.token, rating: 5, comment: 'Grand' })).status).toBe(201);
    const fb = await env.DB.prepare(`SELECT id FROM feedback WHERE tenant_id = ?`).bind(A.tid).first<{ id: string }>();
    pinned('POST /api/t/{tid}/feedback/{id}/reply', await A.c.post(`${t}/feedback/${fb!.id}/reply`, { text: 'Thanks!' }));
    pinned('POST /api/t/{tid}/members/{id}/delete', await A.c.post(`${t}/members/${mid}/delete`));
  });
});
