// feat/customer-detail: the owner's customer page history APIs (messages + stamp/visit activity).
// Tenant isolation (another shop never reads them), keyset pagination (newest first, no gaps or repeats, max 50),
// and that each page is one bounded index range (no full-history scan, no temp sort).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, joinedCustomer, ownerWithShop, staffFor } from './client';
import { CONTRACTS } from '../../src/worker/contracts';

const DB = () => env.DB as D1Database;
const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

async function shopWithCustomer(name: string) {
  const o = await ownerWithShop(name);
  const { code } = await joinedCustomer(o.joinCode);
  const m = (await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member as { id: string };
  const cust = await DB().prepare(`SELECT customer_id FROM members WHERE id = ?`).bind(m.id).first<{ customer_id: string }>();
  return { o, memberId: m.id, customerId: cust!.customer_id };
}

/** n campaign deliveries + n automatic per-pass messages for one card, alternating minutes (T0 + i min). */
async function seedMessages(tid: string, memberId: string, customerId: string, n: number) {
  const objectId = `obj.${memberId}`;
  await DB().prepare(`INSERT OR IGNORE INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at, saved_at) VALUES (?, ?, 'mock', ?, ?, ?, ?)`)
    .bind(memberId, tid, `cls.${tid}`, objectId, T0, T0).run();
  const s: D1PreparedStatement[] = [];
  for (let i = 0; i < n; i++) {
    const cid = `cmp_${memberId.slice(-6)}_${i}`;
    const at = T0 + (2 * i) * 60_000;
    const audience = i % 3 === 0 ? 'everyone' : 'regular';
    const kind = i % 5 === 4 ? 'service' : 'marketing';
    s.push(DB().prepare(`INSERT INTO campaigns (id, tenant_id, status, audience, message, channel, created_by, created_at, updated_at, sent_at, kind) VALUES (?, ?, 'sent', ?, ?, 'wallet', 'usr_x', ?, ?, ?, ?)`)
      .bind(cid, tid, audience, `Campaign <b>${i}</b>`, at, at, at, kind));
    s.push(DB().prepare(`INSERT INTO campaign_deliveries (id, tenant_id, campaign_id, customer_id, member_id, channel, status, queued_at, sent_at, error) VALUES (?, ?, ?, ?, ?, 'wallet', ?, ?, ?, ?)`)
      .bind(`dlv_${memberId.slice(-6)}_${String(i).padStart(3, '0')}`, tid, cid, customerId, memberId, i === 1 ? 'skipped' : 'sent', at, i === 1 ? null : at, i === 1 ? 'no consent' : null));
    // the campaign's own wallet_messages row: must NOT be listed a second time
    s.push(DB().prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at) VALUES (?, ?, ?, 'mock', 'object', ?, ?, 0, 'sent', 'ok', ?)`)
      .bind(`wms_c_${memberId.slice(-6)}_${i}`, tid, cid, objectId, cid, at));
    const ids = [`rr_${memberId}_${i}`, `bday_${memberId}_${2000 + i}`, `welcome_${memberId}`, `chal_run_${i}`];
    s.push(DB().prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at, body) VALUES (?, ?, NULL, 'mock', 'object', ?, ?, ?, ?, 'ok', ?, ?)`)
      .bind(`wms_a_${memberId.slice(-6)}_${String(i).padStart(3, '0')}`, tid, objectId, ids[i % 4], i % 2, i === 2 ? 'failed' : 'sent', at + 60_000, i === 0 ? null : `Auto ${i}`));
  }
  for (let i = 0; i < s.length; i += 50) await DB().batch(s.slice(i, i + 50));
}

async function pages(c: { get: (p: string) => Promise<{ status: number; json: any }> }, base: string, key: 'messages' | 'activity', limit: number) {
  const all: any[] = [];
  let cursor: string | null = null;
  let n = 0;
  do {
    const r = await c.get(`${base}?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    expect(r.status).toBe(200);
    expect(CONTRACTS[`GET /api/t/{tid}/members/{id}/${key}`]!.response.safeParse(r.json).success).toBe(true);
    expect(r.json[key].length).toBeLessThanOrEqual(limit);
    all.push(...r.json[key]);
    cursor = r.json.nextCursor;
    if (++n > 20) throw new Error('paging did not end');
  } while (cursor);
  return { all, n };
}

describe('customer page: message history', () => {
  it('lists campaigns, notices, automatic messages and reward alerts, newest first, paged with no gaps or repeats', async () => {
    const A = await shopWithCustomer('History Cafe A');
    await seedMessages(A.o.tid, A.memberId, A.customerId, 12);
    const base = `/api/t/${A.o.tid}/members/${A.memberId}/messages`;
    const { all, n } = await pages(A.o.c, base, 'messages', 5);
    expect(all).toHaveLength(24); // 12 deliveries + 12 automatic; the 12 campaign wallet_messages rows are not repeated
    expect(n).toBe(5);
    expect(new Set(all.map((r) => r.id)).size).toBe(24);
    for (let i = 1; i < all.length; i++) expect(all[i - 1].at).toBeGreaterThanOrEqual(all[i].at);
    for (const r of all) expect(r.atIso).toBe(new Date(r.at).toISOString());
    const types = new Set(all.map((r) => r.type));
    for (const t of ['everyone', 'message', 'notice', 'reward_alert', 'birthday', 'welcome', 'streak_reminder']) expect(types.has(t), t).toBe(true);
    const skipped = all.find((r) => r.status === 'skipped');
    expect(skipped).toMatchObject({ type: 'message', reason: 'No consent to messages', sentAt: null });
    expect(all.find((r) => r.status === 'failed')).toMatchObject({ type: 'welcome' });
    expect(all.find((r) => r.text === null)).toMatchObject({ type: 'reward_alert' }); // sent before text was kept
    expect(all.some((r) => r.text === 'Campaign <b>3</b>')).toBe(true); // raw text: the page escapes it
    // the default page is 20, the max 50; out-of-range limits and bad cursors are refused
    expect((await A.o.c.get(base)).json.messages).toHaveLength(20);
    expect((await A.o.c.get(`${base}?limit=50`)).json.messages).toHaveLength(24);
    for (const bad of ['limit=0', 'limit=51', 'limit=abc', 'cursor=nope', 'cursor=1.a%27--']) expect((await A.o.c.get(`${base}?${bad}`)).status, bad).toBe(400);
  });

  it('another shop cannot read them (its own tenant, or the other shop\'s tenant id)', async () => {
    const A = await shopWithCustomer('History Cafe Iso A');
    const B = await shopWithCustomer('History Cafe Iso B');
    await seedMessages(A.o.tid, A.memberId, A.customerId, 3);
    // B asks its own shop for A's card: not found
    for (const k of ['messages', 'activity']) {
      const r = await B.o.c.get(`/api/t/${B.o.tid}/members/${A.memberId}/${k}`);
      expect(r.status, k).toBe(404);
      expect(JSON.stringify(r.json)).not.toContain('Campaign');
      // B asks A's shop: not a member of that shop
      expect((await B.o.c.get(`/api/t/${A.o.tid}/members/${A.memberId}/${k}`)).status, k).toBe(404);
    }
    // B's own card sees none of A's rows, even with A's object id planted under B's tenant id mismatch
    await DB().prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at, body) VALUES ('wms_cross', ?, NULL, 'mock', 'object', ?, 'rr_x_1', 0, 'sent', 'ok', ?, 'A secret')`)
      .bind(A.o.tid, `obj.${B.memberId}`, T0).run();
    await DB().prepare(`INSERT OR IGNORE INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, 'mock', 'c', ?, ?)`).bind(B.memberId, B.o.tid, `obj.${B.memberId}`, T0).run();
    const mine = await B.o.c.get(`/api/t/${B.o.tid}/members/${B.memberId}/messages`);
    expect(mine.status).toBe(200);
    expect(mine.json.messages).toEqual([]);
    // signed out: no access
    const anon = await new Client().get(`/api/t/${A.o.tid}/members/${A.memberId}/messages`);
    expect(anon.status).toBe(401);
  });

  it('staff can read the activity but not the messages', async () => {
    const A = await shopWithCustomer('History Cafe Staff');
    const { s } = await staffFor(A.o);
    expect((await s.get(`/api/t/${A.o.tid}/members/${A.memberId}/messages`)).status).toBe(403);
    expect((await s.get(`/api/t/${A.o.tid}/members/${A.memberId}/activity`)).status).toBe(200);
  });
});

describe('customer page: stamp and visit history', () => {
  it('pages the whole ledger newest first, tenant-scoped', async () => {
    const A = await shopWithCustomer('History Barber Act');
    const B = await shopWithCustomer('History Barber Act B');
    const p = await DB().prepare(`SELECT program_id FROM members WHERE id = ?`).bind(A.memberId).first<{ program_id: string }>();
    const s: D1PreparedStatement[] = [];
    // 61 rows: more than the detail page's fixed 60, so only paging reaches the oldest. Two share a timestamp.
    for (let i = 0; i < 61; i++) {
      s.push(DB().prepare(`INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, kind, quantity, ref, source_type, created_at) VALUES (?, ?, ?, ?, ?, 'stamp', 1, ?, 'counter', ?)`)
        .bind(`led_h_${A.memberId.slice(-5)}_${String(i).padStart(3, '0')}`, A.o.tid, p!.program_id, A.memberId, A.customerId, `ref-h-${A.memberId}-${i}`, T0 + Math.min(i, 59) * 60_000));
    }
    for (let i = 0; i < s.length; i += 50) await DB().batch(s.slice(i, i + 50));
    const base = `/api/t/${A.o.tid}/members/${A.memberId}/activity`;
    const { all } = await pages(A.o.c, base, 'activity', 50);
    const joinRows = all.filter((r) => r.kind === 'join').length;
    expect(all.length).toBe(61 + joinRows);
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (let i = 1; i < all.length; i++) expect(all[i - 1].at).toBeGreaterThanOrEqual(all[i].at);
    const small = await pages(A.o.c, base, 'activity', 7);
    expect(small.all.map((r) => r.id)).toEqual(all.map((r) => r.id));
    const visitPage = await A.o.c.get(`${base}?limit=5&filter=visits`);
    expect(visitPage.status).toBe(200);
    expect(visitPage.json.activity.every((x: { kind: string }) => x.kind === 'stamp')).toBe(true);
    expect(visitPage.json.activity).toHaveLength(5);
    const olderVisits = await A.o.c.get(`${base}?limit=5&filter=visits&cursor=${encodeURIComponent(visitPage.json.nextCursor)}`);
    expect(olderVisits.json.activity.map((x: { id: string }) => x.id)).toEqual(all.filter((r) => r.kind === 'stamp').slice(5, 10).map((r) => r.id));
    expect((await A.o.c.get(`${base}?filter=rewards`)).json.activity).toHaveLength(0);
    expect((await A.o.c.get(`${base}?filter=bad`)).status).toBe(400);
    expect((await B.o.c.get(`/api/t/${B.o.tid}/members/${A.memberId}/activity`)).status).toBe(404);
  });
});

describe('history reads stay bounded (free-plan D1 budget)', () => {
  it('every page query is one index range with no temporary sort', async () => {
    const plans = {
      deliveries: `SELECT d.id FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id AND c.tenant_id = d.tenant_id WHERE d.tenant_id = ? AND d.member_id = ? AND d.campaign_id IS NOT NULL AND (d.queued_at, d.id) < (?, ?) ORDER BY d.queued_at DESC, d.id DESC LIMIT 21`,
      wallet: `SELECT id FROM wallet_messages WHERE tenant_id = ? AND target_id = ? AND target_type = 'object' AND campaign_id IS NULL AND (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT 21`,
      ledger: `SELECT le.id FROM ledger_events le LEFT JOIN users u ON u.id = le.actor_user_id WHERE le.tenant_id = ? AND le.member_id = ? AND (le.created_at, le.id) < (?, ?) ORDER BY le.created_at DESC, le.id DESC LIMIT 21`,
    };
    const index = { deliveries: 'idx_deliveries_member_page', wallet: 'idx_wallet_messages_pass_page', ledger: 'idx_ledger_member_page' };
    for (const [k, sql] of Object.entries(plans)) {
      const r = await DB().prepare(`EXPLAIN QUERY PLAN ${sql}`).bind('t', 'm', T0, '~').all<{ detail: string }>();
      const text = r.results.map((x) => x.detail).join(' | ');
      expect(text, k).toContain(index[k as keyof typeof index]);
      expect(text, k).not.toMatch(/TEMP B-TREE/);
      expect(text, k).not.toMatch(/SCAN (d|le|wallet_messages)\b(?! USING)/);
    }
  });
});
