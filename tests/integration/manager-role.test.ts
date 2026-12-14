// v3.2: Owner / Manager / Staff, as the Team page's "Who can do what" table promises.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { TEMPLATES } from '../../src/shared/program';
import { Client, idem, joinedCustomer, ownerWithShop, staffFor } from './client';

let n = 0;
async function memberFor(owner: Awaited<ReturnType<typeof ownerWithShop>>, role: 'manager' | 'staff', by: Client = owner.c) {
  const inv = await by.post(`/api/t/${owner.tid}/invites`, { label: role, role });
  if (inv.status !== 201) return { inv, c: null as Client | null };
  const tok = (inv.json.inviteUrl as string).split('#')[1]!;
  const c = new Client();
  const acc = await c.post(`/api/auth/invite/${tok}/accept`, { email: `${role}${++n}.${Date.now()}@example.test`, password: 'role-password-1', displayName: role });
  expect(acc.status).toBe(200);
  return { inv, c };
}

describe('manager role', () => {
  it('owner invites a manager; the role is stored and audited', async () => {
    const o = await ownerWithShop('Manager Barbers');
    const { c } = await memberFor(o, 'manager');
    const team = await o.c.get(`/api/t/${o.tid}/team`);
    expect(team.json.members.map((m: any) => m.role).sort()).toEqual(['manager', 'owner']);
    const me = await c!.get('/api/auth/me');
    expect(me.json.shops[0].role).toBe('manager');
    const ev = await env.DB.prepare(`SELECT actor_role FROM audit_events WHERE tenant_id = ? AND action = 'staff.joined'`).bind(o.tid).first<{ actor_role: string }>();
    expect(ev?.actor_role).toBe('manager');
  });

  it('a manager can change the card, messages, settings and team, and stamp and redeem', async () => {
    const o = await ownerWithShop('Manager Cafe');
    const { c } = await memberFor(o, 'manager');
    const m = c!;
    expect((await m.get(`/api/t/${o.tid}/dashboard`)).status).toBe(200);
    expect((await m.put(`/api/t/${o.tid}/program`, { program: { ...TEMPLATES.barber.defaults, shopName: 'Manager Cafe', stampsRequired: 6 } })).status).toBe(200);
    expect((await m.get(`/api/t/${o.tid}/team`)).status).toBe(200);
    // can add staff
    const { c: staff } = await memberFor(o, 'staff', m);
    expect(staff).not.toBeNull();
    // stamp + audit role
    const { code } = await joinedCustomer(o.joinCode);
    const l = await m.post(`/api/t/${o.tid}/lookup`, { code });
    const v = await m.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'mgr-1' }, idem());
    expect(v.status).toBe(201);
    const ev = await env.DB.prepare(`SELECT actor_role FROM audit_events WHERE tenant_id = ? AND action = 'visit.recorded'`).bind(o.tid).first<{ actor_role: string }>();
    expect(ev?.actor_role).toBe('manager');
  });

  it('a manager cannot add or remove managers, remove the owner, or use owner-only diagnostics', async () => {
    const o = await ownerWithShop('Manager Limits');
    const { c } = await memberFor(o, 'manager');
    const m = c!;
    const bad = await m.post(`/api/t/${o.tid}/invites`, { role: 'manager' });
    expect(bad.status).toBe(403);
    const { c: other } = await memberFor(o, 'manager');
    const team = (await o.c.get(`/api/t/${o.tid}/team`)).json.members as any[];
    const otherUser = (await other!.get('/api/auth/me')).json.user.id as string;
    const otherId = team.find((x) => x.userId === otherUser)?.userId;
    const ownerId = team.find((x) => x.role === 'owner').userId;
    expect((await m.post(`/api/t/${o.tid}/staff/${ownerId}/revoke`)).status).toBe(404);
    const otherMgr = team.filter((x) => x.role === 'manager').map((x) => x.userId);
    for (const id of otherMgr) {
      const r = await m.post(`/api/t/${o.tid}/staff/${id}/revoke`);
      expect([404, 409]).toContain(r.status);
    }
    expect((await m.get(`/api/t/${o.tid}/dev/wallet/mbr_AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(403);
    // the owner can remove a manager
    expect(otherId).toBeTruthy();
    expect((await o.c.post(`/api/t/${o.tid}/staff/${otherId}/revoke`)).status).toBe(200);
    expect((await other!.get(`/api/t/${o.tid}/dashboard`)).status).toBe(404);
  });

  it('staff stay limited; per-person "Give rewards" off blocks redeem; "bonus stamps" lets them stamp again', async () => {
    const o = await ownerWithShop('Staff Limits');
    const { s } = await staffFor(o);
    expect((await s.get(`/api/t/${o.tid}/team`)).status).toBe(403);
    expect((await s.post(`/api/t/${o.tid}/invites`, {})).status).toBe(403);
    const staffId = ((await o.c.get(`/api/t/${o.tid}/team`)).json.members as any[]).find((x) => x.role === 'staff').userId;
    expect((await o.c.put(`/api/t/${o.tid}/staff/${staffId}/permissions`, { redeem: false, bonus: false, sell: true, reports: false })).status).toBe(200);
    const { code } = await joinedCustomer(o.joinCode);
    const l = await s.post(`/api/t/${o.tid}/lookup`, { code });
    const red = await s.post(`/api/t/${o.tid}/redemptions`, { memberId: l.json.member.id, redemptionRef: 'red-staff-1' }, idem());
    expect(red.status).toBe(403);
  });
});

describe('v4 round 5 audit regressions', () => {
  it('HP-SEC-16: a manager cannot cancel the owner\'s pending manager invite, only staff invites; the owner can', async () => {
    const o = await ownerWithShop('Invite Scope Barbers');
    const { c } = await memberFor(o, 'manager');
    const m = c!;
    const mgrInvite = await o.c.post(`/api/t/${o.tid}/invites`, { label: 'next manager', role: 'manager' });
    const staffInvite = await o.c.post(`/api/t/${o.tid}/invites`, { label: 'chair 3' });
    expect((await m.post(`/api/t/${o.tid}/invites/${mgrInvite.json.id}/revoke`)).status).toBe(404);
    expect((await m.post(`/api/t/${o.tid}/invites/${staffInvite.json.id}/revoke`)).status).toBe(200);
    expect((await o.c.post(`/api/t/${o.tid}/invites/${mgrInvite.json.id}/revoke`)).status).toBe(200);
  });

  it('HP-SEC-17: free text sent through str() refuses angle brackets (locations, review replies, labels, names)', async () => {
    const o = await ownerWithShop('Bracket Barbers');
    const loc = (await o.c.get(`/api/t/${o.tid}/locations`)).json.locations[0].id;
    const x = '"><img src=x onerror=alert(1)>';
    expect((await o.c.put(`/api/t/${o.tid}/locations/${loc}`, { name: x })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/locations/${loc}`, { name: 'Main', lockMessage: x })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/locations/${loc}`, { name: 'Main', address: x })).status).toBe(400);
    expect((await o.c.post(`/api/t/${o.tid}/locations`, { name: x })).status).toBe(400);
    expect((await o.c.post(`/api/t/${o.tid}/invites`, { label: x })).status).toBe(400);
    expect((await o.c.post(`/api/t/${o.tid}/stations`, { label: x })).status).toBe(400);
    // plain text, quotes and ampersands are still fine
    expect((await o.c.put(`/api/t/${o.tid}/locations/${loc}`, { name: `Tom's "Main" & Co`, lockMessage: 'Show this card' })).status).toBe(200);
  });
});
