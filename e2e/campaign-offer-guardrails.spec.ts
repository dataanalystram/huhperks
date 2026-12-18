import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('composer guards invalid offer fields and hides both audience groups for service notices', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/campaigns');
  const form = page.locator('#hp-campaign-form');
  await form.getByRole('textbox', { name: 'Your message' }).fill('A small treat.');
  await form.getByRole('button', { name: 'Add an offer' }).click();
  await form.getByRole('radio', { name: 'Something free' }).check();
  await expect(form.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await expect(form.getByText('Enter the item or service that is free.')).toBeVisible();
  await form.getByLabel('What is free?').fill('Tea');
  await expect(form.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  await form.getByRole('radio', { name: 'Bonus stamps' }).check();
  await form.getByRole('spinbutton', { name: 'Number of bonus stamps' }).fill('6');
  await expect(form.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await expect(form.getByText('Choose 1 to 5 bonus stamps.')).toBeVisible();
  await form.getByRole('button', { name: 'More', exact: true }).click();
  await expect(form.getByRole('group', { name: 'More audiences' })).toBeVisible();
  await form.getByRole('checkbox', { name: /Service notice/ }).check();
  await expect(form.getByRole('group', { name: 'More audiences' })).toBeHidden();
  await expect(form.getByRole('group', { name: 'Choose an audience' })).toBeHidden();
  await expect(form.getByRole('heading', { name: 'The offer' })).toBeHidden();
});
