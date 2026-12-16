/**
 * Setup smoke test: proves the one-command path (`npm run setup` then `npm run dev:local`) gives a working app.
 * Uses the demo shop setup seeded (.wrangler/huhperks-demo.json, local only): the owner signs in through the real
 * sign-in form, opens the card hub, and a customer opens the shop's join page and an existing card.
 *
 *   npm run e2e:smoke                      # against http://localhost:8788 (desktop, Pixel 7, iPhone 14 viewport)
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { stubTurnstile } from './turnstile-stub';

type Demo = { email: string; password: string; joinCode: string; cardToken: string | null; shop: string };
let demo: Demo | null = null;
try {
  demo = JSON.parse(readFileSync('.wrangler/huhperks-demo.json', 'utf8')) as Demo;
} catch {
  demo = null;
}

test.beforeEach(async ({ context }) => {
  test.skip(!demo, 'No demo shop: run `npm run setup` first (it seeds .wrangler/huhperks-demo.json).');
  await stubTurnstile(context);
});

test('health check answers', async ({ request }) => {
  const r = await request.get('/healthz');
  expect(r.ok()).toBe(true);
  const j = await r.json();
  expect(j.ok).toBe(true);
  expect(j.env).toBe('local');
  expect(j.schema.code).toBe(j.schema.database); // every migration applied
});

test('demo owner signs in and opens the card hub', async ({ page }) => {
  await page.goto('/signin');
  await page.getByRole('radio', { name: 'I have an account' }).or(page.getByText('I have an account', { exact: true })).first().click();
  await page.getByLabel('Email').fill(demo!.email);
  await page.getByRole('textbox', { name: /^Password/ }).fill(demo!.password);
  await page.getByRole('button', { name: 'Sign in and continue' }).click();
  await expect(page).toHaveURL(/\/app(\/|$)/, { timeout: 20_000 });
  await page.goto('/app/card');
  await expect(page.locator('.card-hub-preview .studio-phone').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(demo!.shop).first()).toBeAttached();
});

test('customer opens the join page and an existing card', async ({ page }) => {
  await page.goto(`/j/${demo!.joinCode}`);
  await expect(page.getByText(demo!.shop).first()).toBeVisible({ timeout: 20_000 });
  test.skip(!demo!.cardToken, 'demo has no saved customer card');
  await page.goto(`/card#${demo!.cardToken}`);
  await expect(page.getByText(demo!.shop).first()).toBeVisible({ timeout: 20_000 });
});
