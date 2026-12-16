// v3.2: Bring a friend end to end + where customers come from.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { Client, cardToken, ownerWithShop } from './client';

async function tabletCode(o: Awaited<ReturnType<typeof ownerWithShop>>) {
  const r = await o.c.post(`/api/t/${o.tid}/stations`, { label: 'Till' });
  const dev = new Client();
  const code = await dev.req('GET', '/api/station/code', undefined, { 'x-station-token': r.json.stationToken });
  return (code.json.stampUrl as string).split('#')[1]!;
}
/** ROADMAP-2 Phase 1: a tablet code gives one stamp on one card, so each customer at the counter reads the NEXT code. */
async function tablet(o: Awaited<ReturnType<typeof ownerWithShop>>) {
  const r = await o.c.post(`/api/t/${o.tid}/stations`, { label: 'Till' });
  const dev = new Client();
  return async () => {
    const code = await dev.req('GET', '/api/station/code', undefined, { 'x-station-token': r.json.stationToken });
    return (code.json.stampUrl as string).split('#')[1]!;
  };
}
async function join(code: string, extra: Record<string, unknown> = {}, query = '') {
  const cust = new Client();
  const t = cardToken();
  await cust.get(`/api/public/join/${code}${query}`);
  const j = await cust.post(`/api/public/join/${code}`, { cardToken: t, ...extra });
  expect(j.status).toBe(201);
  return { cust, token: t, card: j.json.card };
}

describe('bring a friend', () => {
  it('the card shows an invite link; a friend joining with ?ref= links; their first stamp gives both the extra stamps, once', async () => {
    const o = await ownerWithShop('Friend Barbers');
    const station = await tabletCode(o);
    const lena = await join(o.joinCode);
    expect(lena.card.invite.url).toMatch(new RegExp(`/j/${o.joinCode}\\?ref=[A-Z2-9]{6}$`));
    expect(lena.card.invite.extraStamps).toBe(1);
    const ref = (lena.card.invite.url as string).split('ref=')[1]!;
    // the same customer always gets the same code
    const again = await lena.cust.post('/api/public/card', { cardToken: lena.token });
    if (again.status === 200) expect(again.json.card.invite.url).toContain(ref);

    const friend = await join(o.joinCode, { ref: ref.toLowerCase() }, `?ref=${ref}`);
    const cust = await env.DB.prepare(`SELECT c.source, c.referred_by FROM customers c JOIN members m ON m.customer_id = c.id WHERE m.member_code = ?`).bind(friend.card.memberCode).first<{ source: string; referred_by: string | null }>();
    expect(cust!.source).toBe('friend');
    expect(cust!.referred_by).toBeTruthy();

    const before = await env.DB.prepare(`SELECT stamps FROM members WHERE member_code = ?`).bind(lena.card.memberCode).first<{ stamps: number }>();
    const s = await friend.cust.post('/api/public/station/stamp', { code: station, cardTokens: [friend.token] });
    expect(s.status).toBe(201);
    const fStamps = await env.DB.prepare(`SELECT stamps FROM members WHERE member_code = ?`).bind(friend.card.memberCode).first<{ stamps: number }>();
    const after = await env.DB.prepare(`SELECT stamps FROM members WHERE member_code = ?`).bind(lena.card.memberCode).first<{ stamps: number }>();
    expect(after!.stamps).toBe(before!.stamps + 1);
    expect(fStamps!.stamps).toBe(s.json.stamps);
    expect(s.json.stamps).toBeGreaterThanOrEqual(2); // their own stamp + the friend bonus (+ welcome stamp if on)

    const g = await o.c.get(`/api/t/${o.tid}/growth`);
    expect(g.status).toBe(200);
    expect(g.json.friends.tookInvite).toBe(1);
    expect(g.json.friends.cameIn).toBe(1);
    expect(g.json.friends.visits).toBe(1);
    expect(g.json.friends.spentCents).toBe(1200);
    expect(g.json.friends.top[0].friends).toBe(1);
    const friendRow = g.json.sources.find((x: { source: string }) => x.source === 'friend');
    expect(friendRow.scans).toBe(1);
    expect(friendRow.joined).toBe(1);
  });

  it('own code, bad codes and a shop with it off do not link; the cap stops extra stamps', async () => {
    const o = await ownerWithShop('Friend Cap');
    expect((await o.c.put(`/api/t/${o.tid}/settings/friends`, { value: { on: true, extraStamps: 2, maxRewards: 3 } })).status).toBe(200);
    const nextCode = await tablet(o);
    const lena = await join(o.joinCode);
    const ref = (lena.card.invite.url as string).split('ref=')[1]!;
    const bad = await join(o.joinCode, { ref: 'NOTREAL!!' });
    const r0 = await env.DB.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE tenant_id = ? AND referred_customer_id IS NOT NULL`).bind(o.tid).first<{ n: number }>();
    expect(r0!.n).toBe(0);
    expect(bad.card.invite).toBeTruthy();
    // 4 friends, cap 3: the 4th friend's stamp gives no bonus
    const friends = [];
    for (let i = 0; i < 4; i++) friends.push(await join(o.joinCode, { ref }));
    for (const f of friends) expect((await f.cust.post('/api/public/station/stamp', { code: await nextCode(), cardTokens: [f.token] })).status).toBe(201);
    const rewarded = await env.DB.prepare(`SELECT status, COUNT(*) AS n FROM referrals WHERE tenant_id = ? AND referred_customer_id IS NOT NULL GROUP BY status`).bind(o.tid).all<{ status: string; n: number }>();
    const by = Object.fromEntries(rewarded.results.map((x) => [x.status, x.n]));
    expect(by.rewarded).toBe(3);
    expect(by.visited).toBe(1);
    const bonus = await env.DB.prepare(`SELECT COALESCE(SUM(quantity),0) AS n FROM ledger_events WHERE tenant_id = ? AND kind = 'bonus' AND ref LIKE 'friend:%:inviter'`).bind(o.tid).first<{ n: number }>();
    expect(bonus!.n).toBe(6);

    // switched off: no invite on the card, no linking
    const off = await ownerWithShop('Friend Off');
    expect((await off.c.put(`/api/t/${off.tid}/settings/friends`, { value: { on: false, extraStamps: 1, maxRewards: 10 } })).status).toBe(200);
    const a = await join(off.joinCode);
    expect(a.card.invite).toBeNull();
  });

  it('join views are counted by source; unknown sources count as direct; growth is owner-only and per shop', async () => {
    const o = await ownerWithShop('Source Cafe');
    await join(o.joinCode, { src: 'poster' }, '?src=poster');
    await join(o.joinCode, { src: 'website' }, '?src=website');
    await join(o.joinCode, { src: 'evil<script>' }, '?src=evil');
    const g = await o.c.get(`/api/t/${o.tid}/growth`);
    const by = Object.fromEntries((g.json.sources as { source: string; scans: number; joined: number }[]).map((x) => [x.source, x]));
    expect(by.poster).toMatchObject({ scans: 1, joined: 1, label: 'Poster' });
    expect(by.website).toMatchObject({ scans: 1, joined: 1, label: 'Your website' });
    expect(by.direct!.joined).toBeGreaterThanOrEqual(1);
    const other = await ownerWithShop('Other Cafe');
    expect((await other.c.get(`/api/t/${o.tid}/growth`)).status).toBeGreaterThanOrEqual(403);
    expect((await new Client().get(`/api/t/${o.tid}/growth`)).status).toBe(401);
  });
});
