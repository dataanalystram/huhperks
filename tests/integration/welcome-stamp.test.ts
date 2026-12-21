// Join page "Welcome stamp": a promise the join API keeps. 1 bonus stamp on a NEW stamp card, through the ledger
// (source 'welcome', one per card), counted toward the reward, never a visit (no cooldown), synced to Wallet like any stamp.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, ownerWithShop, legacyDesignOnlyRevision } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { grantWelcomeStamp } from '../../src/worker/services/auto-run';

const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Cafe', stampsRequired: 4 };
const ledger = (memberId: string) =>
  env.DB.prepare(`SELECT kind, quantity, ref, source_type, meta_json FROM ledger_events WHERE member_id = ? ORDER BY created_at`).bind(memberId).all<{ kind: string; quantity: number; ref: string; source_type: string; meta_json: string }>();
const lookup = async (c: Client, tid: string, code: string) => (await c.post(`/api/t/${tid}/lookup`, { code })).json.member as { id: string; stamps: number };

describe('join page welcome stamp', () => {
  it('on + stamp card: 1 stamp at join, source welcome, once per card, no cooldown, counts toward the reward, queued for Wallet', async () => {
    const o = await ownerWithShop('Welcome Cafe', { welcomeStamp: true });
    // a 4-hour wait between paid stamps: the welcome stamp must not start it
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { stamps: 4, earn: { cooldownHours: 4, restampBy: 'manager' } } } })).status).toBe(200);
    const anon = new Client();
    const token = cardToken();
    const j = await anon.post(`/api/public/join/${o.joinCode}`, { cardToken: token });
    expect(j.status).toBe(201);
    expect(j.json.card.stamps).toBe(1);
    const m = await lookup(o.c, o.tid, j.json.card.memberCode);
    expect(m.stamps).toBe(1);

    const rows = (await ledger(m.id)).results;
    const welcome = rows.filter((r) => r.source_type === 'welcome');
    expect(welcome).toHaveLength(1);
    expect(welcome[0]).toMatchObject({ kind: 'bonus', quantity: 1, ref: `welcome:${m.id}` });
    expect(JSON.parse(welcome[0]!.meta_json)).toEqual({ reason: 'welcome' });
    // not a paid visit
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE member_id = ?`).bind(m.id).first<{ n: number }>())!.n).toBe(0);
    // synced to Wallet the normal way: a wallet_sync job at the card's new version
    const ver = (await env.DB.prepare(`SELECT version FROM members WHERE id = ?`).bind(m.id).first<{ version: number }>())!.version;
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ? AND kind = 'wallet_sync' AND target_version = ?`).bind(m.id, ver).first<{ n: number }>())!.n).toBe(1);

    // idempotent per card: joining again with the same card and granting again both add nothing
    const again = await anon.post(`/api/public/join/${o.joinCode}`, { cardToken: token });
    expect(again.status).toBe(200);
    expect(again.json.card.stamps).toBe(1);
    expect(await grantWelcomeStamp(env.DB, { tenantId: o.tid, memberId: m.id })).toBe(false);
    expect((await lookup(o.c, o.tid, j.json.card.memberCode)).stamps).toBe(1);
    expect((await ledger(m.id)).results.filter((r) => r.source_type === 'welcome')).toHaveLength(1);

    // no cooldown: the first paid stamp right after joining goes through
    const v1 = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-welcome-1' }, idem());
    expect(v1.status).toBe(201);
    expect(v1.json.member.stamps).toBe(2);
    const v2 = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-welcome-2', stampAgain: true }, idem());
    expect(v2.status).toBe(201);
    expect(v2.json.member.stamps).toBe(3);
    const v3 = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-welcome-3', stampAgain: true }, idem());
    expect(v3.json.member.stamps).toBe(4);
    // counts toward the reward: welcome + 3 paid = 4 of 4
    const red = await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: m.id, redemptionRef: 'red-welcome-1' }, idem());
    expect(red.status).toBe(201);
  });

  it('off: no welcome stamp', async () => {
    const o = await ownerWithShop('Plain Cafe');
    const j = await new Client().post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken() });
    expect(j.status).toBe(201);
    expect(j.json.card.stamps).toBe(0);
    const m = await lookup(o.c, o.tid, j.json.card.memberCode);
    expect((await ledger(m.id)).results.filter((r) => r.source_type === 'welcome')).toHaveLength(0);
  });

  it('uses the Spin revision’s First stamp free setting and never grants twice', async () => {
    const o = await ownerWithShop('Spin Cafe', { welcomeStamp: true });
    const csrf = new Client();
    for (const enabled of [false, true]) {
      const saved = await o.c.put('/api/t/' + o.tid + '/program', { program, v2: { kind: 'spin', config: { firstStampFree: enabled } } });
      expect(saved.status).toBe(200);
      const path = '/api/public/join/' + o.joinCode;
      expect((await csrf.get(path)).json.program.joinPage.welcomeStamp).toBe(enabled);
      const token = cardToken();
      const joined = await csrf.post(path, { cardToken: token });
      expect(joined.json.card.stamps).toBe(Number(enabled));
      expect((await csrf.post(path, { cardToken: token })).json.card.stamps).toBe(Number(enabled));
    }
  });

  it('does not replace a live card with a design-only kind', async () => {
    const o = await ownerWithShop('Live sample');
    await env.DB.prepare("UPDATE programs SET status = 'live' WHERE tenant_id = ?").bind(o.tid).run();
    const before = (await o.c.get('/api/t/' + o.tid + '/program')).json.program;
    const result = await o.c.put('/api/t/' + o.tid + '/program', {program, v2:{kind:'points',config:{}}});
    expect(result.status).toBe(200);
    expect(result.json.savedAs).toBe('design');
    expect((await o.c.get('/api/t/' + o.tid + '/program')).json.program.revision.id).toBe(before.revision.id);
  });

  it('on but not a stamp card: nothing is added', async () => {
    const o = await ownerWithShop('Points Cafe', { welcomeStamp: true });
    await legacyDesignOnlyRevision(o.tid, 'points', { welcomePoints: 25, expiryMonths: 6 });
    const page = await new Client().get(`/api/public/join/${o.joinCode}`);
    expect(page.json.program.kind).toBe('points');
    const anon = new Client();
    const card = cardToken();
    const j = await anon.post(`/api/public/join/${o.joinCode}`, { cardToken: card });
    expect(j.status).toBe(201);
    expect(j.json.card.wallet.mode).toBe('off');
    expect((await anon.post('/api/public/card/save', {cardToken:card})).status).toBe(409);
    const m = await lookup(o.c, o.tid, j.json.card.memberCode);
    expect(m.stamps).toBe(0);
    expect((await ledger(m.id)).results.filter((r) => r.source_type === 'welcome')).toHaveLength(0);
  });
});
