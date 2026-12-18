import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('shop website validates edits and preserves unrelated legacy settings; location message is a preview', async ({ context, page }) => {
  const { api, tid } = await seedShop();
  const path = `/api/t/${tid}/settings`;
  await api.call('PUT', `${path}/details`, { value: { website: 'not migrated' } });
  await signIn(context, api);
  await page.goto('/app/settings');

  const website = page.getByRole('textbox', { name: 'Website', exact: true });
  const save = page.getByRole('button', { name: 'Save settings', exact: true });
  await expect(page.getByText('This saved value is not a valid HTTPS link', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: 'Address' }).fill('12 Market Street');
  await save.click();
  const details = async () => (await api.call('GET', path)).settings.details;
  await expect.poll(details).toMatchObject({ website: 'not migrated', address: '12 Market Street' });
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();

  await website.fill('http://example.test');
  await page.getByRole('textbox', { name: 'Address' }).fill('This edit must not be sent yet');
  await save.click();
  await expect(website).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Enter an HTTPS website or a domain such as yourshop.ie.')).toBeVisible();
  expect(await details()).toMatchObject({ website: 'not migrated', address: '12 Market Street' });

  await website.fill('shop.example.test/book');
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();
  await page.reload();
  await expect(website).toHaveValue('https://shop.example.test/book');
  expect(await details()).toMatchObject({ website: 'https://shop.example.test/book' });

  await page.goto('/app/locations');
  await page.getByLabel('Map point').fill('53.35, -6.26');
  await page.getByLabel('Lock screen message (preview only)').fill('Come in for coffee');
  await page.getByRole('button', { name: 'Save locations' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Locations saved.' })).toBeVisible();
  await expect(page.getByText('Map point set')).toBeVisible();
  await expect(page.getByText('Lock screen on')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Lock screen preview' })).toBeVisible();
  const { locations } = await api.call('GET', `/api/t/${tid}/locations/stats`);
  expect(locations[0]).toMatchObject({ lat: 53.35, lng: -6.26, lock_message: 'Come in for coffee' });
});
