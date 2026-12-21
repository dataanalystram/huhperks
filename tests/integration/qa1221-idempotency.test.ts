/**
 * QA 21 Dec 2026: a Cloudflare 1102 kills the isolate mid-request, so neither the stored outcome nor the 5xx cleanup
 * of the Idempotency-Key runs. The retry used to answer 409 IDEMPOTENCY_IN_PROGRESS for 24 h. A placeholder older
 * than IN_FLIGHT_MS is abandoned: /visits and /redemptions run again and their ref dedupe resolves a committed write.
 */
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { TEMPLATES } from '../../src/shared/program';
import { IN_FLIGHT_MS } from '../../src/worker/http/idempotency';
import { idem, joinedCustomer, ownerWithShop } from './client';

const DB = () => (env as unknown as { DB: D1Database }).DB;
/** What the database holds after the isolate died between the write and storing the response. */
const killAfterCommit = (key: string, ageMs: number) =>
  DB().prepare(`UPDATE idempotency_keys SET status_code = NULL, response_body = NULL, created_at = ? WHERE idem_key = ?`).bind(Date.now() - ageMs, key).run();

describe('idempotency after a request died mid-way (QA 21 Dec 2026)', () => {
  it('visit committed but unanswered: same key answers "still running" only while fresh, then resolves without a second stamp', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    const k = idem();
    const body = { memberId: l.json.member.id, checkoutRef: 'qa1221-commit-1' };
    expect((await o.c.post(`/api/t/${o.tid}/visits`, body, k)).status).toBe(201);

    await killAfterCommit(k['idempotency-key'], 1_000);
    const fresh = await o.c.post(`/api/t/${o.tid}/visits`, body, k);
    expect(fresh.status).toBe(409);
    expect(fresh.json.error.code).toBe('IDEMPOTENCY_IN_PROGRESS');

    await killAfterCommit(k['idempotency-key'], IN_FLIGHT_MS + 1_000);
    const retry = await o.c.post(`/api/t/${o.tid}/visits`, body, k);
    expect(retry.status).toBe(200);
    expect(retry.json.duplicate).toBe(true);
    expect(retry.json.member.stamps).toBe(1);
    // the outcome is stored now: the next retry replays it
    const replay = await o.c.post(`/api/t/${o.tid}/visits`, body, k);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect((await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.stamps).toBe(1);
  });

  it('visit that never committed: the abandoned key runs once and stamps once', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    const k = idem();
    const body = { memberId: l.json.member.id, checkoutRef: 'qa1221-lost-1' };
    expect((await o.c.post(`/api/t/${o.tid}/visits`, body, k)).status).toBe(201);
    // roll the stamp back as if the batch never landed, keep the dead placeholder
    await DB().prepare(`DELETE FROM visits WHERE checkout_ref = 'qa1221-lost-1'`).run();
    await DB().prepare(`UPDATE members SET stamps = 0 WHERE id = ?`).bind(l.json.member.id).run();
    await killAfterCommit(k['idempotency-key'], IN_FLIGHT_MS + 1_000);
    const retry = await o.c.post(`/api/t/${o.tid}/visits`, body, k);
    expect(retry.status).toBe(201);
    expect(retry.json.member.stamps).toBe(1);
  });

  it('redemption committed but unanswered: the retry gives no second reward', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    const id = l.json.member.id as string;
    for (let i = 0; i < 16; i++) await o.c.post(`/api/t/${o.tid}/visits`, { memberId: id, checkoutRef: `qa1221-r-${i}`, stampAgain: true }, idem());
    const k = idem();
    const body = { memberId: id, redemptionRef: 'qa1221-red-1' };
    const first = await o.c.post(`/api/t/${o.tid}/redemptions`, body, k);
    expect(first.status).toBe(201);
    await killAfterCommit(k['idempotency-key'], IN_FLIGHT_MS + 1_000);
    const retry = await o.c.post(`/api/t/${o.tid}/redemptions`, body, k);
    expect(retry.status).toBe(200);
    expect(retry.json.duplicate).toBe(true);
    expect(retry.json.member.stamps).toBe(first.json.member.stamps);
  });

  it('a route without its own dedupe (program save) never reruns an abandoned key blindly', async () => {
    const o = await ownerWithShop();
    const k = idem();
    const body = { program: TEMPLATES.barber.defaults };
    expect((await o.c.put(`/api/t/${o.tid}/program`, body, k)).status).toBe(200);
    await killAfterCommit(k['idempotency-key'], IN_FLIGHT_MS + 1_000);
    const r = await o.c.put(`/api/t/${o.tid}/program`, body, k);
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('IDEMPOTENCY_ABANDONED');
    // the key was released: a deliberate retry (after reloading) runs normally
    expect((await o.c.put(`/api/t/${o.tid}/program`, body, k)).status).toBe(200);
  });
});
