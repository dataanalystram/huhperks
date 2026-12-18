import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('proposed pricing is separate from the free pilot and uses recorded visits', async ({ context, page }) => {
  const { api, tid, members: [member] } = await seedShop({ customers: [{ name: 'Sample Member', visits: 0 }], welcomeStamp: true });
  const visit = (ref: string, quantity: number) => api.call('POST', `/api/t/${tid}/visits`, {
    memberId: member!.id, checkoutRef: ref, quantity,
  }, { 'idempotency-key': ref });
  await visit('billing-confirmed-first', 2);
  const undone = await visit('billing-confirmed-then-undone', 1);
  await api.call('POST', `/api/t/${tid}/visits/${undone.visit.id}/reverse`, { reason: 'Wrong checkout' });
  await signIn(context, api);
  await page.goto('/app/shop');
  await page.getByRole('link', { name: /Plan & billing/ }).click();
  await expect(page.getByRole('heading', { name: 'Plan & billing' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Your current plan' })).toContainText('No visit limit during the pilot');
  const plans = page.getByRole('region', { name: 'Proposed plans' });
  await expect(plans.getByRole('article', { name: 'Starter' })).toContainText('50 confirmed paid visits');
  await expect(plans.getByRole('article', { name: 'Unlimited visits' })).toContainText('€16 / month');
  await expect(plans.getByRole('article', { name: 'Unlimited visits' })).toContainText('€168 / year');
  await expect(plans.getByRole('article', { name: 'Unlimited visits' })).toContainText('Save €24');
  await expect(plans.getByRole('progressbar')).toHaveAttribute('value', '1');
  await expect(plans.getByRole('button')).toHaveCount(0);
  await page.getByText('What happens after 50 visits?', { exact: true }).click();
  await expect(page.getByText('Nothing changes during the pilot.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
