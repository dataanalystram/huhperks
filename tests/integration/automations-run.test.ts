// v3.2: birthday / slipping-away / win-back sends from the cron (consent, quiet hours, weekly cap, de-dup, bonus).
import { describe, expect, it } from 'vitest';
import { AUTO_MESSAGE_DAYS, BIRTHDAY_BONUS_MAX, birthdayBonusRef, grantBirthdayBonus, runAutomations, SEND_FROM_HOUR } from '../../src/worker/services/auto-run';
import { ownerWithShop } from './client';
import type { WalletProvider } from '../../src/worker/wallet/provider';
import { db, makeMember, makeShop, stamps } from './fixtures';

const DAY = 86400_000;
function fakeProvider() {
  const sent: { id: string; body: string; notify: boolean }[] = [];
  const p = {
    mode: 'mock',
    label: 'test',
    classId: (t: string, pr: string) => `cls.${t}_${pr}`,
    objectId: (t: string, m: string) => `obj.${t}_${m}`,
    addMessage: async (_t: unknown, m: { id: string; body: string; notify: boolean }) => { sent.push(m); return { ok: true, retryable: false, detail: 'ok' }; },
  } as unknown as WalletProvider;
  return { p, sent };
}
/** A Dublin wall-clock instant on today's date at hh:00 (winter: Dublin = UTC). */
function at(hour: number, base = Date.now()) {
  const d = new Date(base);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, 0, 0);
}

/** consent: the "keep my details" tick; marketing (ROADMAP-2 Phase 1): the separate offers tick, defaults to `consent`. */
async function card(o: { consent?: boolean; marketing?: boolean; birthday?: [number, number] | null; visits?: number; lastVisitDaysAgo?: number; now: number }) {
  const shop = await makeShop();
  const m = await makeMember(shop);
  const cid = `cus_${m.memberId.slice(4)}`;
  const marketing = o.marketing ?? o.consent !== false;
  await db().prepare(`INSERT INTO customers (id, tenant_id, first_name, birthday_month, birthday_day, consent_at, marketing_consent_at, marketing_consent_version, first_seen_at, last_seen_at, created_at) VALUES (?, ?, 'Kim', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET birthday_month = excluded.birthday_month, birthday_day = excluded.birthday_day, consent_at = excluded.consent_at, marketing_consent_at = excluded.marketing_consent_at, marketing_consent_version = excluded.marketing_consent_version`)
    .bind(cid, shop.tenantId, o.birthday?.[0] ?? null, o.birthday?.[1] ?? null, o.consent === false ? null : o.now - DAY, marketing ? o.now - DAY : null, marketing ? 'mkt-test' : null, o.now, o.now, o.now).run();
  await db().prepare(`UPDATE members SET customer_id = ?, visit_count = ?, last_visit_at = ? WHERE id = ?`)
    .bind(cid, o.visits ?? 0, o.lastVisitDaysAgo === undefined ? null : o.now - o.lastVisitDaysAgo * DAY, m.memberId).run();
  await db().prepare(`INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, 'mock', ?, ?, ?)`)
    .bind(m.memberId, shop.tenantId, `cls.${shop.tenantId}_${shop.programId}`, `obj.${shop.tenantId}_${m.memberId}`, o.now).run();
  return { shop, m };
}
const today = (now: number) => { const d = new Date(now); return [d.getUTCMonth() + 1, d.getUTCDate()] as [number, number]; };

describe('scheduled automatic messages', () => {
  it('birthday: sent once a year with a bonus stamp, only with consent, never before the send hour', async () => {
    const now = at(SEND_FROM_HOUR + 1);
    const yes = await card({ birthday: today(now), now });
    const noConsent = await card({ birthday: today(now), consent: false, now });
    const { p, sent } = fakeProvider();
    const early = await runAutomations(db(), p, at(SEND_FROM_HOUR - 2));
    expect(early.sent).toBe(0);
    const before = await stamps(yes.m.memberId);
    await runAutomations(db(), p, now);
    const mine = sent.filter((s) => s.id.includes(yes.m.memberId));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.id).toMatch(/^bday_/);
    expect(sent.some((s) => s.id.includes(noConsent.m.memberId))).toBe(false);
    expect(await stamps(yes.m.memberId)).toBe(before + 1);
    // second run the same day: nothing new, no second bonus
    await runAutomations(db(), p, now + 3600_000);
    expect(sent.filter((s) => s.id.includes(yes.m.memberId))).toHaveLength(1);
    expect(await stamps(yes.m.memberId)).toBe(before + 1);
    const ev = await db().prepare(`SELECT COUNT(*) AS n FROM ledger_events WHERE member_id = ? AND kind = 'bonus'`).bind(yes.m.memberId).first<{ n: number }>();
    expect(ev!.n).toBe(1);
    const job = await db().prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ? AND status = 'pending'`).bind(yes.m.memberId).first<{ n: number }>();
    expect(job!.n).toBeGreaterThan(0);
  });

  it('ROADMAP-2 Phase 1: the details tick alone sends nothing; only the separate offers tick does (birthday, slipping away, review ask)', async () => {
    const now = at(SEND_FROM_HOUR + 1);
    const detailsOnly = await card({ birthday: today(now), visits: 3, lastVisitDaysAgo: 30, consent: true, marketing: false, now });
    const offersOnly = await card({ birthday: today(now), visits: 3, lastVisitDaysAgo: 30, consent: true, marketing: true, now });
    const { p, sent } = fakeProvider();
    await runAutomations(db(), p, now);
    expect(sent.some((s) => s.id.includes(detailsOnly.m.memberId))).toBe(false);
    expect(sent.some((s) => s.id.includes(offersOnly.m.memberId))).toBe(true);
  });

  it('slipping away: regulars 21-60 days away get one message per absence; recent visitors do not', async () => {
    const now = at(SEND_FROM_HOUR + 2);
    const away = await card({ visits: 3, lastVisitDaysAgo: 30, now });
    const recent = await card({ visits: 3, lastVisitDaysAgo: 3, now });
    const { p, sent } = fakeProvider();
    await runAutomations(db(), p, now);
    await runAutomations(db(), p, now + 600_000);
    expect(sent.filter((s) => s.id.includes(away.m.memberId) && s.id.startsWith('slip_'))).toHaveLength(1);
    expect(sent.some((s) => s.id.includes(recent.m.memberId))).toBe(false);
  });

  it('quiet hours hold every automatic message', async () => {
    const now = at(22); // default quiet 21:00-09:00
    const c = await card({ birthday: today(now), now });
    const { p, sent } = fakeProvider();
    const r = await runAutomations(db(), p, now);
    expect(sent.some((s) => s.id.includes(c.m.memberId))).toBe(false);
    expect(r.sent).toBe(0);
  });

  it('weekly cap: a pass that already had the most messages this week is skipped', async () => {
    const now = at(SEND_FROM_HOUR + 3);
    const c = await card({ birthday: today(now), now });
    const obj = `obj.${c.shop.tenantId}_${c.m.memberId}`;
    for (let i = 0; i < 3; i++) {
      await db().prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at) VALUES (?, ?, ?, 'mock', 'object', ?, ?, 0, 'sent', 'ok', ?)`)
        .bind(`wms_cap${i}${c.m.memberId}`, c.shop.tenantId, `cmp_${i}`, obj, `cmp_${i}`, now - DAY).run();
    }
    const { p, sent } = fakeProvider();
    const r = await runAutomations(db(), p, now);
    expect(sent.some((s) => s.id.includes(c.m.memberId))).toBe(false);
    expect(r.skipped.weekly_cap).toBeGreaterThan(0);
  });

  // v4: Ram's prototype flow (chatgpt/worker/wallet-birthday.mjs): reserve, stamp, message with an end date, reconcile.
  it('birthday reservation: two overlapping runs send one message and one bonus; the message leaves the pass after AUTO_MESSAGE_DAYS', async () => {
    const now = at(SEND_FROM_HOUR + 4);
    const c = await card({ birthday: today(now), now });
    const { p, sent } = fakeProvider();
    const before = await stamps(c.m.memberId);
    await Promise.all([runAutomations(db(), p, now), runAutomations(db(), p, now)]);
    const mine = sent.filter((s) => s.id.includes(c.m.memberId)) as unknown as { id: string; until: number }[];
    expect(mine).toHaveLength(1);
    expect(mine[0]!.until).toBe(now + AUTO_MESSAGE_DAYS * DAY);
    expect(await stamps(c.m.memberId)).toBe(before + 1);
    const slot = await db().prepare(`SELECT phase FROM auto_sends WHERE slot = ?`).bind(mine[0]!.id).first<{ phase: string }>();
    expect(slot!.phase).toBe('accepted');
  });

  it('a provider failure after reservation is recorded as alert_uncertain and never resent', async () => {
    const now = at(SEND_FROM_HOUR + 5);
    const c = await card({ birthday: today(now), now });
    let calls = 0;
    const failing = { mode: 'mock', label: 'test', classId: (t: string, pr: string) => `cls.${t}_${pr}`, objectId: (t: string, m: string) => `obj.${t}_${m}`, addMessage: async () => { calls++; return { ok: false, retryable: true, detail: 'timeout' }; } } as unknown as WalletProvider;
    await runAutomations(db(), failing, now);
    await runAutomations(db(), failing, now + 600_000);
    expect(calls).toBe(1);
    const row = await db().prepare(`SELECT phase FROM auto_sends WHERE member_id = ? AND kind = 'birthday'`).bind(c.m.memberId).first<{ phase: string }>();
    expect(row!.phase).toBe('alert_uncertain');
  });

  it('review ask: once per customer, the day after a visit, only when switched on', async () => {
    const now = at(SEND_FROM_HOUR + 6);
    const c = await card({ visits: 1, lastVisitDaysAgo: 2, now });
    const { p, sent } = fakeProvider();
    await runAutomations(db(), p, now);
    expect(sent.some((s) => s.id === `rev_${c.m.memberId}`)).toBe(false); // off by default
    await db().prepare(`INSERT INTO automations (id, tenant_id, kind, enabled, config_json, updated_at) VALUES (?, ?, 'review_request', 1, ?, ?)
      ON CONFLICT(tenant_id, kind) DO UPDATE SET enabled = 1, config_json = excluded.config_json`)
      .bind(`aut_rev${c.m.memberId}`, c.shop.tenantId, JSON.stringify({ message: 'How was your visit? Tap to tell us.', bonusStamps: 0, afterDays: 1 }), now).run();
    await runAutomations(db(), p, now);
    await runAutomations(db(), p, now + 3600_000);
    expect(sent.filter((s) => s.id === `rev_${c.m.memberId}`)).toHaveLength(1);
  });
});

// D3 (decided 14 Dec 2026): at most one birthday bonus stamp per customer per year, consent required.
describe('D3 birthday bonus', () => {
  it('a shop setting above 1 still adds exactly one stamp', async () => {
    const now = at(SEND_FROM_HOUR + 1);
    const c = await card({ birthday: today(now), now });
    await db().prepare(`INSERT INTO automations (id, tenant_id, kind, enabled, config_json, updated_at) VALUES (?, ?, 'birthday', 1, ?, ?)
      ON CONFLICT(tenant_id, kind) DO UPDATE SET enabled = 1, config_json = excluded.config_json`)
      .bind(`aut_bd${c.m.memberId}`, c.shop.tenantId, JSON.stringify({ message: 'Happy birthday!', bonusStamps: 5 }), now).run();
    const before = await stamps(c.m.memberId);
    const { p } = fakeProvider();
    await runAutomations(db(), p, now);
    expect(BIRTHDAY_BONUS_MAX).toBe(1);
    expect(await stamps(c.m.memberId)).toBe(before + 1);
  });

  it('one per customer per year: a second card of the same customer, a retry and a second call all add nothing; next year adds one', async () => {
    const now = at(SEND_FROM_HOUR + 1);
    const c = await card({ birthday: today(now), now });
    const cid = `cus_${c.m.memberId.slice(4)}`;
    const second = await makeMember(c.shop);
    await db().prepare(`UPDATE members SET customer_id = ? WHERE id = ?`).bind(cid, second.memberId).run();
    const year = new Date(now).getUTCFullYear();
    const s1 = await stamps(c.m.memberId), s2 = await stamps(second.memberId);
    expect(await grantBirthdayBonus(db(), { tenantId: c.shop.tenantId, memberId: c.m.memberId, customerId: cid, year, now })).toBe(true);
    expect(await grantBirthdayBonus(db(), { tenantId: c.shop.tenantId, memberId: c.m.memberId, customerId: cid, year, now: now + 1000 })).toBe(false);
    expect(await grantBirthdayBonus(db(), { tenantId: c.shop.tenantId, memberId: second.memberId, customerId: cid, year, now: now + 2000 })).toBe(false);
    expect(await stamps(c.m.memberId)).toBe(s1 + 1);
    expect(await stamps(second.memberId)).toBe(s2);
    const n = await db().prepare(`SELECT COUNT(*) AS n FROM ledger_events WHERE tenant_id = ? AND customer_id = ? AND kind = 'bonus' AND ref LIKE 'bday:%'`).bind(c.shop.tenantId, cid).first<{ n: number }>();
    expect(n!.n).toBe(1);
    // concurrent calls for the same customer-year: still one
    const r = await Promise.all(Array.from({ length: 5 }, () => grantBirthdayBonus(db(), { tenantId: c.shop.tenantId, memberId: second.memberId, customerId: cid, year: year + 1, now })));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(await stamps(second.memberId)).toBe(s2 + 1);
    expect(birthdayBonusRef(cid, year)).toBe(`bday:${cid}:${year}`);
  });

  it('no consent, no birthday stamp (even when called directly)', async () => {
    const now = at(SEND_FROM_HOUR + 1);
    const c = await card({ birthday: today(now), consent: false, now });
    const cid = `cus_${c.m.memberId.slice(4)}`;
    const before = await stamps(c.m.memberId);
    expect(await grantBirthdayBonus(db(), { tenantId: c.shop.tenantId, memberId: c.m.memberId, customerId: cid, year: 2026, now })).toBe(false);
    const { p } = fakeProvider();
    await runAutomations(db(), p, now);
    expect(await stamps(c.m.memberId)).toBe(before);
  });

  it('the API refuses a birthday bonus above 1', async () => {
    const A = await ownerWithShop('D3 Barbers');
    const bad = await A.c.put(`/api/t/${A.tid}/automations/birthday`, { enabled: true, config: { message: 'Happy birthday!', bonusStamps: 2 } });
    expect(bad.status).toBe(400);
    const ok = await A.c.put(`/api/t/${A.tid}/automations/birthday`, { enabled: true, config: { message: 'Happy birthday!', bonusStamps: 1 } });
    expect(ok.status).toBe(200);
    // other automations keep their 0-5 range
    const wb = await A.c.put(`/api/t/${A.tid}/automations/win_back`, { enabled: true, config: { message: 'Come back', bonusStamps: 3, afterDays: 30 } });
    expect(wb.status).toBe(200);
  });
});
