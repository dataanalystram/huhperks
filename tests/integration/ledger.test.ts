import { describe, expect, it } from 'vitest';
import { recordVisit, redeemReward, reverseRedemption, reverseVisit } from '../../src/worker/services/ledger';
import { joinProgram, memberByCode } from '../../src/worker/services/programs';
import { db, makeMember, makeShop, stamps } from './fixtures';

const visit = (shop: Awaited<ReturnType<typeof makeShop>>, memberId: string, ref: string) =>
  recordVisit(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId, checkoutRef: ref, staffUserId: shop.staffId, actorRole: 'staff' });

describe('ledger + outbox (D1)', () => {
  it('a paid visit adds one stamp, bumps version, and writes outbox + audit atomically', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const r = await visit(shop, m.memberId, 'chk-1');
    expect(r.duplicate).toBe(false);
    expect(r.member).toMatchObject({ stamps: 1, version: 1 });
    const ob = await db().prepare(`SELECT target_version, status FROM outbox WHERE member_id = ?`).bind(m.memberId).all();
    expect(ob.results).toEqual([{ target_version: 1, status: 'pending' }]);
    const au = await db().prepare(`SELECT action FROM audit_events WHERE tenant_id = ? AND action = 'visit.recorded'`).bind(shop.tenantId).all();
    expect(au.results).toHaveLength(1);
  });

  it('duplicate checkout id never adds a second stamp (idempotent replay)', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const a = await visit(shop, m.memberId, 'chk-dup');
    const b = await visit(shop, m.memberId, 'chk-dup');
    expect(b.duplicate).toBe(true);
    expect(b.visit.id).toBe(a.visit.id);
    expect(await stamps(m.memberId)).toBe(1);
    const ob = await db().prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ?`).bind(m.memberId).first<{ n: number }>();
    expect(ob!.n).toBe(1);
  });

  it('two concurrent submits of the same checkout -> exactly one stamp', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => visit(shop, m.memberId, 'chk-race')));
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(results.filter((r) => r.status === 'fulfilled' && !r.value.duplicate)).toHaveLength(1);
    expect(await stamps(m.memberId)).toBe(1);
  });

  it('concurrent different checkouts each count once', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    await Promise.all(Array.from({ length: 5 }, (_, i) => visit(shop, m.memberId, `chk-p${i}`)));
    expect(await stamps(m.memberId)).toBe(5);
  });

  it('same checkout id used on a different card is a conflict', async () => {
    const shop = await makeShop();
    const a = await makeMember(shop);
    const b = await makeMember(shop);
    await visit(shop, a.memberId, 'chk-shared');
    await expect(visit(shop, b.memberId, 'chk-shared')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await stamps(b.memberId)).toBe(0);
  });

  it('cross-shop: staff of shop B cannot stamp a shop A card (404, no write)', async () => {
    const a = await makeShop({}, 'Shop A');
    const b = await makeShop({}, 'Shop B');
    const m = await makeMember(a);
    await expect(
      recordVisit(db(), { tenantId: b.tenantId, locationId: b.locationId, memberId: m.memberId, checkoutRef: 'x', staffUserId: b.staffId, actorRole: 'staff' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      recordVisit(db(), { tenantId: a.tenantId, locationId: b.locationId, memberId: m.memberId, checkoutRef: 'y', staffUserId: a.staffId, actorRole: 'staff' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await stamps(m.memberId)).toBe(0);
    const code = (await db().prepare(`SELECT member_code FROM members WHERE id = ?`).bind(m.memberId).first<{ member_code: string }>())!.member_code;
    expect(await memberByCode(db(), b.tenantId, code)).toBeNull();
    expect(await memberByCode(db(), a.tenantId, code)).not.toBeNull();
  });

  it('near threshold: 7/8 cannot redeem, 8/8 can, once', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    for (let i = 0; i < 7; i++) await visit(shop, m.memberId, `t${i}`);
    const red = (ref: string) => redeemReward(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, redemptionRef: ref, staffUserId: shop.staffId, actorRole: 'staff' });
    await expect(red('r0')).rejects.toMatchObject({ code: 'NO_REWARD_AVAILABLE' });
    await visit(shop, m.memberId, 't7');
    expect(await stamps(m.memberId)).toBe(8);
    const r1 = await red('r1');
    expect(r1.duplicate).toBe(false);
    expect(r1.redemption.stamps_used).toBe(8);
    expect(await stamps(m.memberId)).toBe(0);
    // replay of the same redemption is a no-op
    const again = await red('r1');
    expect(again.duplicate).toBe(true);
    expect(await stamps(m.memberId)).toBe(0);
    // second, different redemption is denied
    await expect(red('r2')).rejects.toMatchObject({ code: 'NO_REWARD_AVAILABLE' });
  });

  it('concurrent redemptions with different refs: only one succeeds', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    for (let i = 0; i < 8; i++) await visit(shop, m.memberId, `c${i}`);
    const settled = await Promise.allSettled(
      Array.from({ length: 4 }, (_, i) => redeemReward(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, redemptionRef: `cr${i}`, staffUserId: shop.staffId, actorRole: 'staff' })),
    );
    expect(settled.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
    expect(await stamps(m.memberId)).toBe(0);
  });

  it('keeps Points revisions out of the stamp ledger, even with an existing stamp balance', async () => {
    const shop = await makeShop({ stampsRequired: 4 });
    const m = await makeMember(shop);
    for (let i = 0; i < 4; i++) await visit(shop, m.memberId, 'old-stamp-' + i);
    await db().prepare("UPDATE program_revisions SET kind = 'points' WHERE id = (SELECT current_revision_id FROM programs WHERE id = ?)").bind(shop.programId).run();
    await expect(visit(shop, m.memberId, 'points-checkout')).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    await expect(redeemReward(db(), {tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId,
      redemptionRef: 'points-reward', staffUserId: shop.staffId, actorRole: 'staff' })).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(await stamps(m.memberId)).toBe(4);
    expect((await db().prepare("SELECT COUNT(*) AS n FROM outbox WHERE member_id = ?").bind(m.memberId).first<{n:number}>())?.n).toBe(4);
  });

  it.each(['levels','prepaid','membership','visit_pack','coupon'])('keeps %s out of the stamp ledger, including existing balances and automations', async (kind) => {
    const shop = await makeShop({ stampsRequired: 4 });
    const m = await makeMember(shop);
    for (let i=0; i<4; i++) await visit(shop,m.memberId,'before-levels-'+i);
    await db().prepare("UPDATE program_revisions SET kind = ? WHERE id = (SELECT current_revision_id FROM programs WHERE id = ?)").bind(kind,shop.programId).run();
    await expect(visit(shop,m.memberId,'levels-checkout')).rejects.toMatchObject({ status:409,code:'CONFLICT' });
    await expect(redeemReward(db(), {tenantId:shop.tenantId,locationId:shop.locationId,memberId:m.memberId,redemptionRef:'levels-reward',staffUserId:shop.staffId,actorRole:'staff'})).rejects.toMatchObject({status:409,code:'CONFLICT'});
    const {grantBonus,grantBirthdayBonus} = await import('../../src/worker/services/auto-run');
    const customer = await db().prepare('SELECT customer_id FROM members WHERE id = ?').bind(m.memberId).first<{customer_id:string}>();
    expect(customer?.customer_id).toBeTruthy();
    await db().prepare('UPDATE customers SET consent_at = ? WHERE id = ? AND tenant_id = ?').bind(Date.now(),customer!.customer_id,shop.tenantId).run();
    expect(await grantBonus(db(),{tenantId:shop.tenantId,memberId:m.memberId,quantity:1,ref:'levels-bonus',reason:'test',sourceId:'test',now:Date.now()})).toBe(false);
    expect(await grantBirthdayBonus(db(),{tenantId:shop.tenantId,memberId:m.memberId,customerId:customer!.customer_id,year:2026,now:Date.now()})).toBe(false);
    expect(await stamps(m.memberId)).toBe(4);
    expect((await db().prepare('SELECT COUNT(*) AS n FROM outbox WHERE member_id = ?').bind(m.memberId).first<{n:number}>())?.n).toBe(4);
  });

  it('stores the Spin prize once and returns the original prize after the rules change', async () => {
    const shop = await makeShop({ stampsRequired: 4 });
    const m = await makeMember(shop);
    const setPrizes = async (label: string) => {
      const current = await db().prepare('SELECT current_revision_id FROM programs WHERE id = ?').bind(shop.programId).first<{current_revision_id:string}>();
      await db().prepare("UPDATE program_revisions SET kind = 'spin', config_json = ? WHERE id = ?")
        .bind(JSON.stringify({stamps:4,prizes:[{title:label+' tea',odds:'often'},{title:label+' coffee',odds:'rarely'}]}),current!.current_revision_id).run();
    };
    await setPrizes('Original');
    for (let i=0;i<4;i++) await visit(shop,m.memberId,'spin-checkout-'+i);
    const settle = (ref: string) => redeemReward(db(), {tenantId:shop.tenantId, locationId:shop.locationId,memberId:m.memberId,redemptionRef:ref,staffUserId:shop.staffId,actorRole:'staff'});
    const results = await Promise.all([settle('same-spin-press'), settle('same-spin-press')]);
    expect(results.filter(x=>!x.duplicate)).toHaveLength(1);
    expect(results[0]!.redemption.reward_text).toMatch(/^Original (tea|coffee)$/);
    expect(results[1]!.redemption.reward_text).toBe(results[0]!.redemption.reward_text);
    await setPrizes('New');
    const retry = await settle('same-spin-press');
    expect(retry.redemption.reward_text).toBe(results[0]!.redemption.reward_text);
    expect(retry.redemption.id).toBe(results[0]!.redemption.id);
    expect(await stamps(m.memberId)).toBe(0);
    const history = await db().prepare("SELECT json_extract(meta_json,'$.reward') AS reward FROM ledger_events WHERE member_id = ? AND kind = 'redeem'").bind(m.memberId).all();
    expect(history.results).toEqual([{reward:retry.redemption.reward_text}]);
  });

  it('undo a visit reverts the stamp; undo twice is refused', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const v = await visit(shop, m.memberId, 'u1');
    const r = await reverseVisit(db(), { tenantId: shop.tenantId, id: v.visit.id, actorUserId: shop.staffId, actorRole: 'staff', reason: 'wrong card' });
    expect(r.member.stamps).toBe(0);
    expect(r.visit.status).toBe('reversed');
    await expect(reverseVisit(db(), { tenantId: shop.tenantId, id: v.visit.id, actorUserId: shop.staffId, actorRole: 'staff', reason: 'again' })).rejects.toMatchObject({ code: 'ALREADY_REVERSED' });
    // the same checkout cannot be re-stamped after undo (ledger keeps it)
    const re = await visit(shop, m.memberId, 'u1');
    expect(re.duplicate).toBe(true);
    expect(await stamps(m.memberId)).toBe(0);
  });

  it('concurrent undo of one visit reverts exactly once', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    await visit(shop, m.memberId, 'k0');
    const v = await visit(shop, m.memberId, 'k1');
    const s = await Promise.allSettled(Array.from({ length: 4 }, () => reverseVisit(db(), { tenantId: shop.tenantId, id: v.visit.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'race' })));
    expect(s.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await stamps(m.memberId)).toBe(1);
  });

  it('after redemption, undoing a spent stamp is refused until the reward is reversed', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const vs = [];
    for (let i = 0; i < 8; i++) vs.push(await visit(shop, m.memberId, `s${i}`));
    const red = await redeemReward(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, redemptionRef: 'sr', staffUserId: shop.staffId, actorRole: 'staff' });
    await expect(reverseVisit(db(), { tenantId: shop.tenantId, id: vs[7]!.visit.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'refund' })).rejects.toMatchObject({ code: 'STAMP_ALREADY_SPENT' });
    const rr = await reverseRedemption(db(), { tenantId: shop.tenantId, id: red.redemption.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'mistake' });
    expect(rr.member.stamps).toBe(8);
    await expect(reverseRedemption(db(), { tenantId: shop.tenantId, id: red.redemption.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'x' })).rejects.toMatchObject({ code: 'ALREADY_REVERSED' });
    const undo = await reverseVisit(db(), { tenantId: shop.tenantId, id: vs[7]!.visit.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'refund' });
    expect(undo.member.stamps).toBe(7);
  });

  it('staff location scope: cannot reverse a visit from another location', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const v = await visit(shop, m.memberId, 'L1');
    await expect(reverseVisit(db(), { tenantId: shop.tenantId, id: v.visit.id, actorUserId: shop.staffId, actorRole: 'staff', reason: 'x', locationScope: 'loc_other' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await stamps(m.memberId)).toBe(1);
  });

  it('cross-shop reversal and redemption are denied', async () => {
    const a = await makeShop();
    const b = await makeShop();
    const m = await makeMember(a);
    const v = await visit(a, m.memberId, 'X1');
    await expect(reverseVisit(db(), { tenantId: b.tenantId, id: v.visit.id, actorUserId: b.ownerId, actorRole: 'owner', reason: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(redeemReward(db(), { tenantId: b.tenantId, locationId: b.locationId, memberId: m.memberId, redemptionRef: 'z', staffUserId: b.staffId, actorRole: 'staff' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await stamps(m.memberId)).toBe(1);
  });

  it('join is retry-safe: the same card token never creates a second membership', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const again = await joinProgram(db(), { joinCode: shop.joinCode, cardToken: m.cardToken });
    expect(again.memberId).toBe(m.memberId);
    expect(again.created).toBe(false);
    const n = await db().prepare(`SELECT COUNT(*) AS n FROM members WHERE program_id = ?`).bind(shop.programId).first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('join concurrency: parallel retries with one token -> one member', async () => {
    const shop = await makeShop();
    const { token } = await import('../../src/worker/lib/crypto');
    const t = token();
    const rs = await Promise.all(Array.from({ length: 5 }, () => joinProgram(db(), { joinCode: shop.joinCode, cardToken: t })));
    expect(new Set(rs.map((r) => r.memberId)).size).toBe(1);
    expect(rs.filter((r) => r.created)).toHaveLength(1);
  });

  it('draft programs do not accept joins', async () => {
    const shop = await makeShop();
    await db().prepare(`UPDATE programs SET status = 'draft' WHERE id = ?`).bind(shop.programId).run();
    await expect(makeMember(shop)).rejects.toMatchObject({ code: 'PROGRAM_NOT_ACCEPTING' });
  });
});
