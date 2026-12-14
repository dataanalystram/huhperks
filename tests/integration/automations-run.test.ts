// v3.2: birthday / slipping-away / win-back sends from the cron (consent, quiet hours, weekly cap, de-dup, bonus).
import { describe, expect, it } from 'vitest';
import { runAutomations, SEND_FROM_HOUR } from '../../src/worker/services/auto-run';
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

async function card(o: { consent?: boolean; birthday?: [number, number] | null; visits?: number; lastVisitDaysAgo?: number; now: number }) {
  const shop = await makeShop();
  const m = await makeMember(shop);
  const cid = `cus_${m.memberId.slice(4)}`;
  await db().prepare(`INSERT INTO customers (id, tenant_id, first_name, birthday_month, birthday_day, consent_at, first_seen_at, last_seen_at, created_at) VALUES (?, ?, 'Kim', ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET birthday_month = excluded.birthday_month, birthday_day = excluded.birthday_day, consent_at = excluded.consent_at`)
    .bind(cid, shop.tenantId, o.birthday?.[0] ?? null, o.birthday?.[1] ?? null, o.consent === false ? null : o.now - DAY, o.now, o.now, o.now).run();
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
});
