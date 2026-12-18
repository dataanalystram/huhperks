import { expect, test } from '@playwright/test';
import { PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { seedShop, signIn } from './v2-seed';

test('Done saves every card type and returns to Change your card', async ({ context, page }) => {
  test.setTimeout(110_000);
  const shop = await seedShop();
  await signIn(context, shop.api);
  const read = async () => (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision;
  let previous = await read();
  for (const kind of PROGRAM_KINDS) await test.step(kind, async () => {
    await page.goto('/app/card/setup/' + kind + '/name');
    await page.getByRole('textbox', { name: /Name on the card/ }).fill('Done test ' + kind);
    await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    const saved = await read();
    expect(saved).not.toEqual(previous);
    expect(saved.kind).toBe(kind);
    expect(saved.design.cardName).toBe('Done test ' + kind);
    previous = saved;
    await page.goto('/app/card/setup/' + kind + '/name');
    await page.getByRole('button', { name: 'Done: finish', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    expect(await read()).toEqual(saved);
  });
});

test('Challenge Done saves from Reward and stays in setup if the last-day link is invalid', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/card/setup/challenge/link');
  await page.getByPlaceholder('Book your next visit').fill('Visit again');
  await page.getByPlaceholder('https://', { exact: true }).fill('not-an-https-url');
  await page.getByRole('button', { name: /Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/link$/);
  await expect(page.getByRole('alert')).toContainText('Finish the last-day link');
  await page.getByPlaceholder('https://', { exact: true }).fill('https://example.test/visit');
  await page.getByRole('button', { name: /Back/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/reward$/);
  await page.getByPlaceholder('Your own reward').fill('A test flat white');
  await page.getByRole('button', { name: /Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.config.reward).toBe('A test flat white');
  expect(program.revision.config.lastDayLink.url).toBe('https://example.test/visit');
  await page.goto('/app/card/setup/challenge/length');
  await page.getByRole('button', { name: 'Done: finish', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  await expect(page.getByRole('heading', { name: 'Change your card', exact: true })).toBeVisible();
  expect((await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision).toEqual(program.revision);
});

test('Done in the Stamps tile editor also returns to Change your card', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/card/design/stamps');
  await page.getByRole('slider').press('End');
  await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.config.stamps).toBe(12);
});
