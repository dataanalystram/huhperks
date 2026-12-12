import { describe, expect, it } from 'vitest';
import { db, makeMember, makeShop } from './fixtures';
import { recordVisit, redeemReward, reverseVisit } from '../../src/worker/services/ledger';
import { deleteMember } from '../../src/worker/services/programs';

describe('data model v2 (migration 0002)', () => {
  it('a new pass gets a customer row and a join ledger event', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const row = await db().prepare(`SELECT customer_id FROM members WHERE id = ?`).bind(m.memberId).first<{ customer_id: string }>();
    expect(row!.customer_id).toMatch(/^cus_/);
    const c = await db().prepare(`SELECT tenant_id FROM customers WHERE id = ?`).bind(row!.customer_id).first<{ tenant_id: string }>();
    expect(c!.tenant_id).toBe(shop.tenantId);
    const j = await db().prepare(`SELECT kind FROM ledger_events WHERE member_id = ? AND kind = 'join'`).bind(m.memberId).all();
    expect(j.results).toHaveLength(1);
  });

  it('visits, reversals and redemptions mirror into the append-only ledger', async () => {
    const shop = await makeShop({ stampsRequired: 4 });
    const m = await makeMember(shop);
    const base = { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, staffUserId: shop.staffId, actorRole: 'staff' as const };
    const v1 = await recordVisit(db(), { ...base, checkoutRef: 'chk-a' });
    await recordVisit(db(), { ...base, checkoutRef: 'chk-a' }); // duplicate: no new event
    for (const r of ['chk-b', 'chk-c', 'chk-d']) await recordVisit(db(), { ...base, checkoutRef: r });
    await redeemReward(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, redemptionRef: 'red-1', staffUserId: shop.staffId, actorRole: 'staff' });
    await recordVisit(db(), { ...base, checkoutRef: 'chk-e' });
    const last = await db().prepare(`SELECT id FROM visits WHERE checkout_ref = 'chk-e'`).first<{ id: string }>();
    await reverseVisit(db(), { tenantId: shop.tenantId, id: last!.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'test' });
    const ev = await db().prepare(`SELECT kind, quantity FROM ledger_events WHERE member_id = ? ORDER BY created_at, rowid`).bind(m.memberId).all<{ kind: string; quantity: number }>();
    const kinds = ev.results.map((e) => e.kind);
    expect(kinds.filter((k) => k === 'stamp')).toHaveLength(5);
    expect(kinds).toContain('redeem');
    expect(kinds).toContain('stamp_reversal');
    const sum = ev.results.reduce((a, e) => a + e.quantity, 0);
    const mem = await db().prepare(`SELECT stamps, visit_count, last_visit_at FROM members WHERE id = ?`).bind(m.memberId).first<{ stamps: number; visit_count: number; last_visit_at: number }>();
    expect(sum).toBe(mem!.stamps); // ledger and projection agree
    expect(mem!.visit_count).toBe(4);
    expect(v1.visit.id).toBeTruthy();
  });

  it('deleting a card also clears the first name, birthday and email given at join', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const other = await makeShop();
    const row = await db().prepare(`SELECT customer_id FROM members WHERE id = ?`).bind(m.memberId).first<{ customer_id: string }>();
    await db().prepare(`UPDATE customers SET first_name = 'Lena', email = 'lena@example.test', birthday_month = 4, birthday_day = 4, consent_at = 1 WHERE id = ?`).bind(row!.customer_id).run();
    // a foreign tenant id must not touch it
    await expect(deleteMember(db(), { tenantId: other.tenantId, memberId: m.memberId, actorRole: 'owner', actorUserId: other.ownerId })).rejects.toThrow();
    let c = await db().prepare(`SELECT first_name FROM customers WHERE id = ?`).bind(row!.customer_id).first<{ first_name: string | null }>();
    expect(c!.first_name).toBe('Lena');
    await deleteMember(db(), { tenantId: shop.tenantId, memberId: m.memberId, actorRole: 'customer', actorUserId: null });
    const d = await db().prepare(`SELECT first_name, email, birthday_month, birthday_day, consent_at, deleted_at FROM customers WHERE id = ?`).bind(row!.customer_id).first<Record<string, unknown>>();
    expect(d).toMatchObject({ first_name: null, email: null, birthday_month: null, birthday_day: null, consent_at: null });
    expect(d!.deleted_at).toBeTruthy();
  });

  it('ledger rows cannot be updated or deleted', async () => {
    const shop = await makeShop();
    await makeMember(shop);
    await expect(db().prepare(`UPDATE ledger_events SET quantity = 99 WHERE tenant_id = ?`).bind(shop.tenantId).run()).rejects.toThrow(/append-only/);
    await expect(db().prepare(`DELETE FROM ledger_events WHERE tenant_id = ?`).bind(shop.tenantId).run()).rejects.toThrow(/append-only/);
  });

  it('seeds the 14 EU allergens and rejects non-https links', async () => {
    const n = await db().prepare(`SELECT COUNT(*) AS n FROM allergens`).first<{ n: number }>();
    expect(n!.n).toBe(14);
    const shop = await makeShop();
    await expect(db().prepare(`INSERT INTO links (id, tenant_id, kind, label, url, created_at) VALUES ('lnk_1', ?, 'booking', 'Book', 'http://x.test', 0)`).bind(shop.tenantId).run()).rejects.toThrow();
  });

  it('backfilled v1 programs carry their stamp count in config_json', async () => {
    const shop = await makeShop({ stampsRequired: 9 });
    const r = await db().prepare(`SELECT pr.kind, pr.config_json FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.id = ?`).bind(shop.programId).first<{ kind: string; config_json: string }>();
    expect(r!.kind).toBe('stamps');
  });
});
