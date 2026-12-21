import { expect, it } from 'vitest';
import { Client, ownerWithShop, staffFor } from './client';

it('saves the join text and visit details together, without changing website or another shop', async () => {
  const owner = await ownerWithShop('Join Save');
  const other = await ownerWithShop('Other Shop');
  const { s: staff } = await staffFor(owner);
  const path = `/api/t/${owner.tid}/join-page`;
  const publicPath = `/api/public/join/${owner.joinCode}`;
  const anon = new Client();
  const prior = (await anon.get(publicPath)).json;
  const priorWebsite = 'https://example.test/shop';
  expect((await owner.c.put(`/api/t/${owner.tid}/settings/details`, { value: { website: priorWebsite } })).status).toBe(200);
  const data = { join_page: { headline: 'Get the bookshop card', welcome: 'A new welcome', welcomeStamp: false, askBirthday: false, askEmail: true },
    details: { hours: 'Tue–Sat, 9–5', address: '12 Example Street', instagram: 'example.shop' } };
  expect((await anon.put(path, data)).status).toBe(401);
  expect((await staff.put(path, data)).status).toBe(403);
  expect((await other.c.put(path, data)).status).toBe(404);
  const invalid = await owner.c.put(path, { ...data, details: { ...data.details, address: 'A'.repeat(161) } });
  expect(invalid.status).toBe(400);
  expect(invalid.json.error.fields[0].field).toBe('details.address');
  const rejected = (await anon.get(publicPath)).json;
  expect(rejected).toEqual(prior);
  const saved = await owner.c.put(path, data);
  expect(saved.status).toBe(200);
  expect(saved.json).toEqual({ join_page: data.join_page, details: { ...data.details, website: priorWebsite } });
  const reader = (await anon.get(publicPath)).json;
  expect(reader.program.joinPage).toEqual(data.join_page);
  expect(reader.program.visit).toEqual(data.details);
  const ownerSettings = (await owner.c.get(`/api/t/${owner.tid}/settings`)).json;
  expect(ownerSettings.location.address).toBe(data.details.address);
  expect(ownerSettings.location.hours_text).toBe(data.details.hours);
});
