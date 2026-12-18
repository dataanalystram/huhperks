import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { Client, joinedCustomer, ownerWithShop, staffFor } from './client';

type Shop = Awaited<ReturnType<typeof ownerWithShop>>;

async function person(shop: Shop, name: string) {
  const { code } = await joinedCustomer(shop.joinCode, { firstName: name, consent: true });
  const result = await shop.c.post(`/api/t/${shop.tid}/lookup`, { code });
  expect(result.status).toBe(200);
  const memberId = result.json.member.id as string;
  const row = await env.DB.prepare('SELECT customer_id FROM members WHERE tenant_id = ? AND id = ?').bind(shop.tid, memberId).first<{ customer_id: string }>();
  return { memberId, code, customerId: row!.customer_id };
}

it('exports the same filters and order as the customer directory, protecting cell formulas and cross-shop records', async () => {
  const shop = await ownerWithShop('CSV shop');
  const other = await ownerWithShop('Other CSV shop');
  const one = await person(shop, 'Harriet');
  const two = await person(shop, 'Bradley');
  await person(shop, 'Ignore this customer');
  await person(other, 'Other shop name');
  await env.DB.batch([
    env.DB.prepare('UPDATE customers SET first_name = ? WHERE tenant_id = ? AND id = ?').bind('  =1+1 "formula"', shop.tid, one.customerId),
    env.DB.prepare('UPDATE members SET visit_count = 11 WHERE tenant_id = ? AND id = ?').bind(shop.tid, one.memberId),
    env.DB.prepare('UPDATE members SET visit_count = 10 WHERE tenant_id = ? AND id = ?').bind(shop.tid, two.memberId),
  ]);
  const base = `/api/t/${shop.tid}`;
  const filters = 'status=regular&visitStatus=vip&sort=name';
  const page = await shop.c.get(`${base}/members?${filters}&page=1`);
  expect(page.json.members).toHaveLength(2);
  const csv = await shop.c.get(`${base}/members?${filters}&page=99&format=csv`);
  expect(csv.status, csv.text).toBe(200);
  expect(csv.headers.get('content-disposition')).toContain('huhperks-customers.csv');
  expect(csv.headers.get('cache-control')).toContain('no-store');
  expect(csv.text).toContain('"Customer","Card ending","Paid visits"');
  expect(csv.text).toContain('"\'=1+1 ""formula"""');
  const rows = csv.text.trimEnd().split('\r\n').slice(1);
  expect(rows).toHaveLength(2);
  for (const [i, row] of rows.entries()) expect(row).toContain(`"${page.json.members[i].code}"`);
  expect(csv.text).not.toContain(one.code);
  expect(csv.text).not.toMatch(/Ignore this customer|Other shop name/);
  const search = await shop.c.get(`${base}/members?${filters}&q=Bradley&format=csv`);
  expect(search.text).toContain('Bradley');
  expect(search.text).not.toContain('formula');
  expect((await shop.c.get(`${base}/export?format=csv`)).text).toContain('"visit_id","card"');
  expect((await other.c.get(`${base}/members?format=csv`)).status).toBe(404);
  const { s } = await staffFor(shop);
  expect((await s.get(`${base}/members?format=csv`)).status).toBe(403);
  expect((await new Client().get(`${base}/members?format=csv`)).status).toBe(401);
});

it('uses the exact historical shop-local reporting period across daylight saving in the JSON and CSV', async () => {
  const shop = await ownerWithShop('Daylight saving CSV shop');
  const other = await ownerWithShop('Other report shop');
  const owner = await env.DB.prepare('SELECT user_id FROM tenant_users WHERE tenant_id = ? AND role = ?').bind(shop.tid, 'owner').first<{ user_id: string }>();
  const base = `/api/t/${shop.tid}`;
  expect((await shop.c.put(`${base}/settings/money`, { value: { timezone: 'Europe/Dublin', currency: 'EUR', avgSpendCents: 500 } })).status).toBe(200);
  const a = await person(shop, 'Person One'), b = await person(shop, 'Person Two');
  const times = [
    ['previous', a, '2025-03-29T23:59:59Z', 'recorded'],
    ['start', a, '2025-03-30T00:00:00Z', 'recorded'],
    ['mid', b, '2025-03-30T14:00:00Z', 'recorded'],
    ['reversed', a, '2025-03-30T17:00:00Z', 'reversed'],
    ['last', a, '2025-03-30T22:59:59Z', 'recorded'],
    ['following', a, '2025-03-30T23:00:00Z', 'recorded'],
  ] as const;
  const visits = times.map(([key, p, time, status], i) => env.DB.prepare(
    'INSERT INTO visits (id, tenant_id, location_id, member_id, checkout_ref, staff_user_id, status, member_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(`report-${key}`, shop.tid, shop.locationId, p.memberId, `ref-${key}`, owner!.user_id, status, i + 1, Date.parse(time)));
  const delivery = (id: string, time: string) => env.DB.prepare(
    'INSERT INTO campaign_deliveries (id, tenant_id, automation_id, customer_id, member_id, status, queued_at, came_back_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, shop.tid, 'synthetic-automatic', a.customerId, a.memberId, 'sent', Date.parse(time) - 1000, Date.parse(time));
  await env.DB.batch([...visits, delivery('report-delivery-in', '2025-03-30T22:59:00Z'), delivery('report-delivery-next', '2025-03-30T23:00:00Z')]);

  const q = 'from=2025-03-30&to=2025-03-30';
  const result = await shop.c.get(`${base}/numbers?${q}`);
  expect(result.status, result.text).toBe(200);
  expect(result.json).toMatchObject({
    estimatedCents: 1500, visitsInPeriod: 3, broughtBack: 1, broughtBackCents: 500, people: 2, peopleDelta: 1,
    newRegulars: 0, comeAgainPct: 50, weeks: [{ weekStart: Date.parse('2025-03-30T00:00:00Z'), visits: 3 }],
    report: { range: { partial: false }, visits: 3, previousVisits: 1, active: 2, buckets: [{ day: '2025-03-30', visits: 3, previous: 1 }] },
  });

  const csv = await shop.c.get(`${base}/numbers?${q}&format=csv`);
  expect(csv.status, csv.text).toBe(200);
  expect(csv.headers.get('content-disposition')).toContain('huhperks-report-2025-03-30_to_2025-03-30.csv');
  expect(csv.text).toContain('"Confirmed visits","3"');
  expect(csv.text).toContain('"Previous confirmed visits","1"');
  expect(csv.text).toContain('"Estimated spend (minor units)","1500"');
  expect(csv.text).toContain('"Visits after a message","1"');
  expect(csv.text).toContain('"2025-03-30","2025-03-30","3","1"');
  expect(csv.text).not.toMatch(/Person One|Person Two|checkout_ref/);
  expect((await shop.c.get(`${base}/numbers?from=2024-01-01&to=2025-03-30&format=csv`)).status).toBe(400);
  expect((await other.c.get(`${base}/numbers?${q}&format=csv`)).status).toBe(404);
  const { s } = await staffFor(shop);
  expect((await s.get(`${base}/numbers?${q}&format=csv`)).status).toBe(403);
});
