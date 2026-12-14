// Regression for audit finding HP-SEC-01 (docs/security/audit-2026-12-11.md):
// deleting a member id that belongs to ANOTHER shop must not touch that shop's outbox or write an
// audit row in the caller's shop.
import { describe, expect, it } from 'vitest';
import { recordVisit } from '../../src/worker/services/ledger';
import { deleteMember } from '../../src/worker/services/programs';
import { db, makeMember, makeShop } from './fixtures';

describe('member delete is tenant-scoped end to end (HP-SEC-01)', () => {
  it("a foreign member id leaves the other shop's outbox and both audit logs untouched", async () => {
    const a = await makeShop({}, 'Shop A');
    const b = await makeShop({}, 'Shop B');
    const m = await makeMember(a);
    await recordVisit(db(), { tenantId: a.tenantId, locationId: a.locationId, memberId: m.memberId, checkoutRef: 'chk-a1', staffUserId: a.staffId, actorRole: 'staff' });
    await expect(deleteMember(db(), { tenantId: b.tenantId, memberId: m.memberId, actorRole: 'owner', actorUserId: b.ownerId })).rejects.toMatchObject({ status: 404 });
    const ob = await db().prepare(`SELECT status FROM outbox WHERE member_id = ?`).bind(m.memberId).all<{ status: string }>();
    expect(ob.results.map((r) => r.status)).toEqual(['pending']);
    const audB = await db().prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE tenant_id = ? AND subject_id = ?`).bind(b.tenantId, m.memberId).first<{ n: number }>();
    expect(audB!.n).toBe(0);
    const mem = await db().prepare(`SELECT status FROM members WHERE id = ?`).bind(m.memberId).first<{ status: string }>();
    expect(mem!.status).toBe('active');
  });

  it('a real delete still supersedes its own pending jobs and audits once', async () => {
    const a = await makeShop({}, 'Shop A2');
    const m = await makeMember(a);
    await recordVisit(db(), { tenantId: a.tenantId, locationId: a.locationId, memberId: m.memberId, checkoutRef: 'chk-a2', staffUserId: a.staffId, actorRole: 'staff' });
    await deleteMember(db(), { tenantId: a.tenantId, memberId: m.memberId, actorRole: 'owner', actorUserId: a.ownerId });
    const ob = await db().prepare(`SELECT status FROM outbox WHERE member_id = ?`).bind(m.memberId).all<{ status: string }>();
    expect(ob.results.map((r) => r.status)).toEqual(['superseded']);
    const aud = await db().prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE tenant_id = ? AND action = 'member.deleted' AND subject_id = ?`).bind(a.tenantId, m.memberId).first<{ n: number }>();
    expect(aud!.n).toBe(1);
    await expect(deleteMember(db(), { tenantId: a.tenantId, memberId: m.memberId, actorRole: 'owner', actorUserId: a.ownerId })).rejects.toMatchObject({ status: 404 });
    const aud2 = await db().prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE tenant_id = ? AND action = 'member.deleted' AND subject_id = ?`).bind(a.tenantId, m.memberId).first<{ n: number }>();
    expect(aud2!.n).toBe(1);
  });
});
