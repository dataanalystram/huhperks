import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

test('Private review replies save and edit on the Worker; inbox paginates', async ({ page, context }) => {
  const people = ['Aine', 'Bran', 'Cian', 'Dara', 'Eimear', 'Finn'];
  const shop = await seedShop({ customers: people.map(name => ({ name, visits: 0 })) });
  const guest = new Api();
  for (const [i, member] of shop.members.entries()) {
    await guest.call('POST', '/api/public/card/feedback', {
      cardToken: member.token, rating: 3, comment: `Private feedback from ${people[i]}`,
    });
  }
  await signIn(context, shop.api);
  await page.goto('/app/feedback');
  const inbox = page.getByRole('region', { name: 'Private feedback' });
  const pagination = inbox.getByRole('navigation', { name: 'Review pages' });
  await expect(inbox.getByRole('article')).toHaveCount(5);
  await expect(pagination.getByText('Page 1 of 2')).toBeVisible();
  await pagination.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(inbox.getByRole('article')).toHaveCount(1);
  await expect(pagination.getByText('Page 2 of 2')).toBeVisible();
  const entry = inbox.getByRole('article', { name: 'Aine' });
  await entry.getByRole('button', { name: 'Answer', exact: true }).click();
  const reply = entry.getByRole('textbox', { name: 'Reply to Aine' });
  await expect(reply).toBeFocused();
  await reply.fill('   ');
  await expect(entry.getByRole('button', { name: 'Save reply' })).toBeDisabled();
  await reply.fill('Thanks for the useful feedback.');
  await entry.getByRole('button', { name: 'Save reply' }).click();
  await expect(entry.getByText('You answered: Thanks for the useful feedback.')).toBeVisible();
  await expect(inbox.getByText('Reply saved. Nothing was sent.')).toBeVisible();
  await entry.getByRole('button', { name: 'Edit reply' }).click();
  await expect(reply).toHaveValue('Thanks for the useful feedback.');
  await reply.fill('Thanks. We have adjusted our opening hours.');
  await entry.getByRole('button', { name: 'Save reply' }).click();
  await expect(entry.getByText('You answered: Thanks. We have adjusted our opening hours.')).toBeVisible();
  await page.reload();
  await pagination.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(entry.getByText('You answered: Thanks. We have adjusted our opening hours.')).toBeVisible();
  await inbox.getByRole('button', { name: /To answer/ }).click();
  await expect(pagination).toHaveCount(0);
  await expect(inbox.getByRole('article')).toHaveCount(5);
  await expect(entry).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
});
