/**
 * v3.1 screenshots of the Wallet screens (synthetic data, simulated Wallet locally). Runs only with SHOTS_DIR set:
 *   SHOTS_DIR=/abs/dir npx playwright test e2e/shots-v3.spec.ts --project=desktop --project=phone
 * Writes <dir>/<project>-<name>.png. Not part of the normal suite (it asserts only what it needs to frame a shot).
 */
import { expect, test } from '@playwright/test';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';

const DIR = process.env.SHOTS_DIR;
test.skip(!DIR, 'set SHOTS_DIR to take screenshots');
test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => stubTurnstile(context));

const barber = { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'rings', symbol: 'scissors' };

test('Wallet screens', async ({ page, context }, info) => {
  const shot = async (name: string) => {
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r))))));
    await page.screenshot({ path: `${DIR}/${info.project.name}-${name}.png`, fullPage: true });
  };
  const s = await seedShop({ config: { stamps: 8, reward: 'A free cut' }, design: barber, customers: [{ name: 'Aoife', visits: 7 }, { name: 'Cian', visits: 2 }] });
  await signIn(context, s.api);

  await page.goto('/app/card/design');
  const stage = page.getByRole('group', { name: 'Show the card' });
  for (const [btn, name] of [['Empty', 'designer-google-0'], ['Halfway', 'designer-google-mid'], ['Full', 'designer-google-full']] as const) {
    await stage.getByRole('button', { name: btn }).click();
    await shot(name);
  }

  await page.goto('/app/reward');
  await expect(page.getByRole('figure', { name: /reward ready/ })).toBeVisible();
  await shot('reward-ready');
  await page.getByRole('group', { name: 'Show the pass' }).getByRole('button', { name: 'One to go' }).click();
  await shot('reward-one-to-go');

  await page.goto('/app/campaigns');
  await expect(page.getByRole('heading', { name: 'Sent for you' })).toBeVisible();
  await shot('messages');

  await page.goto('/app/stamp');
  await page.getByRole('searchbox', { name: 'Search customers' }).fill('Aoi');
  await page.getByRole('button', { name: /^Aoife, 7 of 8 stamps/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The reward is ready' })).toBeVisible();
  await shot('stamp-reward-ready');

  await page.goto('/app/card');
  await shot('card-hub');
});
