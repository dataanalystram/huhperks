import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { ownerWithShop } from './client';

it('filters and sorts over all customers, beyond the legacy 200-row window, without crossing shops', async () => {
  const a = await ownerWithShop('Directory paging');
  const b = await ownerWithShop('Other directory');
  const db = env.DB as D1Database;
  const prog = await db.prepare('SELECT id FROM programs WHERE tenant_id = ?').bind(a.tid).first<{ id: string }>();
  const now = Date.now();
  const writes: D1PreparedStatement[] = [];
  for (let i = 0; i < 205; i++) {
    const suffix = String(i).padStart(3, '0');
    const id = `${a.tid}-${suffix}`;
    writes.push(db.prepare('INSERT INTO customers (id, tenant_id, first_name, first_seen_at, created_at) VALUES (?, ?, ?, ?, ?)').bind(`c-${id}`, a.tid, `Client ${suffix}`, now - i, now - i));
    const vip = i === 204;
    writes.push(db.prepare('INSERT INTO members (id, tenant_id, program_id, customer_id, member_code, link_token_hash, stamps, visit_count, created_at, last_visit_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(`m-${id}`, a.tid, prog!.id, `c-${id}`, `HP${suffix}PAGE`, `hash-${id}`, vip ? 12 : 1, vip ? 12 : 1, now - i, now - i));
  }
  for (let i = 0; i < writes.length; i += 50) await db.batch(writes.slice(i, i + 50));
  const base = `/api/t/${a.tid}/members`;
  const first = await a.c.get(`${base}?page=1&sort=name`);
  expect(first.status).toBe(200);
  expect(first.json).toMatchObject({ total: 205, page: 1, pageSize: 25, statusCounts: { vip: 1, ready: 1, repeat: 1 } });
  expect(first.json.members).toHaveLength(25);
  expect(first.json.members[0].name).toBe('Client 000');
  const last = await a.c.get(`${base}?page=9&sort=name`);
  expect(last.json.members.map((row: { name: string }) => row.name)).toEqual(['Client 200', 'Client 201', 'Client 202', 'Client 203', 'Client 204']);
  const vip = await a.c.get(`${base}?page=1&status=regular&visitStatus=vip&sort=stamps`);
  expect(vip.json.total).toBe(1);
  expect(vip.json.members[0].name).toBe('Client 204');
  const codeSearch = await a.c.get(`${base}?page=1&q=HP-204PAGE&visitStatus=ready`);
  expect(codeSearch.json.members).toHaveLength(1);
  const wildcard = await a.c.get(`${base}?page=1&q=%25`);
  expect(wildcard.json.total).toBe(0);
  expect((await a.c.get(`${base}?page=0`)).status).toBe(400);
  expect((await b.c.get(`${base}?page=1&visitStatus=vip`)).status).toBe(404);
});
