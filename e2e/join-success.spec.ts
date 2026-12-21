// card-section (join), card spec §4-§5: the public join page and the one-time "You're in" screen.
// - /j/<code> at 390×844: the real card peeks above the form and "Get my card" is above the fold
// - a typed name without the consent tick gets an inline message (the server refuses it too)
// - joining lands on /card#<token> (the token only ever in the fragment) with "You're in, <name>!", the real card,
//   the simulated-wallet button (mock mode only), how it works, Delete my card; it shows once
// - the card page shows the shop's visit details (Instagram once-@) and does not ask "How did today go?" right away
// - the owner's editor preview is the same page, and a save reaches the public page
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const noSideScroll = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('join at 390: card peek, button above the fold, consent inline, then "You’re in" once', async ({ browser }) => {
  const s = await seedShop({ welcomeStamp: true, design: { cardColor: '#1F3A2E', stampColor: '#E8B04B' } });
  await s.api.call('PUT', `/api/t/${s.tid}/settings/details`, { value: { hours: 'Tue–Sat, 10–6', address: '12 Example Street', instagram: '@exampleshop', website: '' } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await page.goto(`/j/${s.joinCode}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get your stamp card');
    await expect(page.getByRole('figure', { name: /the card you get/ })).toBeVisible();
    const button = page.getByRole('button', { name: 'Get my card' });
    const box = (await button.boundingBox())!;
    expect(box.y + box.height, 'Get my card sits above the fold at 390×844').toBeLessThanOrEqual(844);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    // visit us: hours, a map link, Instagram written with one @
    await expect(page.locator('[data-hp-id="join.visit.instagram"]')).toHaveText('@exampleshop');
    await expect(page.locator('[data-hp-id="join.visit.address"]')).toHaveAttribute('href', /maps\/search\/\?api=1&query=12%20Example%20Street/);
    await expect(page.locator('[data-hp-id="join.footer.privacy"]')).toHaveAttribute('href', '/privacy');

    // a name without the tick: inline message, focus on the box, nothing sent
    await page.getByLabel('First name').fill('Join Spec');
    let posted = 0;
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/public/join/')) posted++; });
    await button.click();
    await expect(page.getByRole('alert')).toHaveText('Tick the box to keep your name or birthday, or leave them empty.');
    await expect(page.locator('[data-hp-id="join.form.consent"]')).toBeFocused();
    expect(posted).toBe(0);

    await page.getByRole('checkbox', { name: /may keep these details/ }).check();
    await button.click();
    await expect(page).toHaveURL(/\/card#[A-Za-z0-9_-]{20,}$/);
    const url = new URL(page.url());
    expect(url.pathname).toBe('/card');
    expect(url.search).toBe('');
    const title = page.locator('[data-hp-id="join.success.title"]');
    await expect(title).toHaveText('You’re in, Join Spec!');
    await expect(title).toBeFocused();
    await expect(page.locator('[data-hp-id="join.success.card"]')).toContainText('1/8'); // the welcome stamp, on the real card
    await expect(page.locator('[data-hp-id="join.success.mock"]')).toHaveText('Save to simulated wallet (test)');
    await expect(page.getByText(/Wallet saving is simulated/)).toBeVisible();
    await expect(page.locator('[data-hp-id="join.success.google"]')).toHaveCount(0); // mock mode: no official badge
    await expect(page.locator('[data-hp-id="join.success.apple"]')).toHaveCount(0); // Apple is off by default
    await expect(page.getByRole('region', { name: 'How it works' }).getByRole('listitem')).toHaveCount(3);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);

    // Delete my card is reachable from here (cancel keeps the card)
    await page.locator('[data-hp-id="join.success.delete"]').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Keep|Cancel/ }).click();
    await expect(dialog).toBeHidden();

    // Not now -> the card page; no rating ask right after joining; Instagram on the card page too
    await page.locator('[data-hp-id="join.success.skip"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 to go.');
    await expect(page.getByRole('form', { name: 'How did today go?' })).toHaveCount(0);
    await expect(page.locator('[data-hp-id="customer-card.visit.instagram"]')).toHaveText('@exampleshop');

    // "You're in" shows once: a reload is the card page
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 to go.');
    await expect(page.locator('[data-hp-id="join.success.title"]')).toHaveCount(0);

    // the simulated wallet still works from the card page
    await page.getByRole('button', { name: 'Preview Wallet pass' }).click();
    await expect(page).toHaveURL(/\/mock-wallet\?object=/);
  } finally {
    await ctx.close();
  }
});

test('the server refuses details without the consent tick (400 on consent)', async ({ request }) => {
  const s = await seedShop();
  const r = await request.post(`/api/public/join/${s.joinCode}`, {
    headers: { origin: new URL(test.info().project.use.baseURL ?? 'http://localhost:8788').origin },
    data: { cardToken: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Join Spec', marketing: true } },
  });
  expect(r.status()).toBe(400);
  expect(JSON.stringify(await r.json())).toMatch(/consent/);
});

test('editor: one practice phone goes from join to success without creating a member, and a save reaches /j/<code>', async ({ page, context }) => {
  const s = await seedShop({ design: { cardColor: '#7A1F3D', stampColor: '#F2C14E' } });
  await signIn(context, s.api);
  await page.goto('/app/join-page');
  const headline = page.getByLabel('Headline');
  await headline.fill('Your bookshop card');
  const sheet = page.locator('[data-hp-id="join-page.preview.open-sheet"]');
  if (await sheet.isVisible()) await sheet.click();
  const phone = page.locator('[data-join-phone]');
  await expect(phone.getByRole('heading', { name: 'Your bookshop card' })).toBeVisible();
  // the preview has the consent box the real page has
  await expect(phone.getByRole('checkbox', { name: /may keep these details/ })).toBeVisible();
  const previewWrites: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/public/')) previewWrites.push(r.url()); });
  await phone.getByRole('checkbox', { name: /may keep these details/ }).check();
  await phone.locator('[data-join-form] [type="submit"]').click();
  await expect(phone.locator('[data-hp-id="join.success.title"]')).toHaveText(/You’re in/);
  await expect(phone.getByRole('group', { name: 'Save your card' })).toHaveCount(0);
  await phone.getByRole('button', { name: 'Back to join form' }).click();
  await expect(phone.getByRole('heading', { name: 'Your bookshop card' })).toBeVisible();
  expect(previewWrites).toEqual([]);
  if (await page.locator('[data-hp-id="join-page.preview.close-sheet"]').isVisible()) await page.locator('[data-hp-id="join-page.preview.close-sheet"]').click();
  // dirty state: Discard and Save come alive; Save says so
  await expect(page.getByText('Not saved yet. Customers still see your last saved version.')).toBeVisible();
  await page.getByRole('button', { name: 'Save join page' }).click();
  await expect(page.getByText('Saved. Your join page shows it now.')).toBeVisible();
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  await context.clearCookies();
  await page.goto(`/j/${s.joinCode}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your bookshop card');
});
