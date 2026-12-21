import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn, BASE } from './v2-seed';

test('copied HTML from all five styles works on a separate website; edits do not change the hosted join page', async ({ browser, page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  // Deterministic system clipboard handoff across Chromium device profiles (no real Mac clipboard edits).
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.documentElement.dataset.clipboard = text; } } }));
  await page.goto('/app/join-page');
  const link = page.getByLabel('Join link', { exact: true });
  const original = await link.inputValue();
  const oldDestination = new URL(original).pathname;
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Join link copied.' })).toBeVisible();
  expect(await page.locator('html').getAttribute('data-clipboard')).toBe(original);
  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  const live = await opened;
  await expect(live.getByRole('heading', { name: 'Get your stamp card' })).toBeVisible();
  await live.close();

  const web = await browser.newContext({ viewport: { width: page.viewportSize()!.width, height: 800 } });
  const host = await web.newPage();
  let exported = '';
  try {
    for (const style of ['card', 'button', 'outline', 'banner', 'corner']) {
      await page.locator(`[data-join-widget="${style}"]`).click();
      if (style === 'card') await expect(page.frameLocator('[data-hp-id="join-page.widgets.preview-frame"]').locator('main > a')).toContainText('You');
      await page.getByRole('button', { name: 'Copy HTML' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'HTML copied.' })).toBeVisible();
      const html = (await page.locator('html').getAttribute('data-clipboard'))!;
      await host.route('https://embed.example.test/', async (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main style="width:min(100%,480px);margin:auto">${html}</main>` }));
      await host.goto('https://embed.example.test/');
      const a = host.getByRole('link');
      await expect(a).toHaveAttribute('href', original + '?src=website');
      await expect(a).toBeVisible();
      expect(await host.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
      // Load all five real links from an independent browser context. Submit just one synthetic registration.
      const popup = host.waitForEvent('popup');
      await a.click();
      const landing = await popup;
      await expect(landing.getByRole('heading', { name: 'Get your stamp card' })).toBeVisible();
      if (style === 'button') {
        await landing.getByRole('button', { name: 'Get my card' }).click();
        await expect(landing).toHaveURL(/\/card#/);
      }
      await landing.close();
      await host.unroute('https://embed.example.test/');
      if (style === 'banner') exported = html;
    }
    const report = await s.api.call('GET', `/api/t/${s.tid}/growth`);
    expect(report.sources.find((source: { source: string }) => source.source === 'website')).toMatchObject({ label: 'Your website', joined: 1 });

    const website = page.getByTestId('website-buttons');
    await website.getByText('Show HTML', { exact: true }).click();
    await expect(website.getByLabel('Website button HTML')).toBeVisible();
    await website.getByText('Hide HTML', { exact: true }).click();
    await expect(website.getByLabel('Website button HTML')).toBeHidden();

    // Editing pasted HTML affects only the host site. Saving here affects future visitors from the old snippet as well.
    await host.setContent(exported.replace('E2E Milk Bar', 'Changed only on external website'));
    await expect(host.getByText('Changed only on external website')).toBeVisible();
    await page.getByLabel('Headline').fill('A new join headline');
    await page.getByRole('switch', { name: 'Ask for their birthday' }).uncheck();
    await page.getByRole('switch', { name: 'Ask for their email' }).check();
    await page.getByRole('switch', { name: 'Welcome stamp' }).check();
    await page.getByLabel('Opening hours').fill('Tue–Fri, 9–5');
    await page.getByLabel('Address').fill('12 Example Street');
    await page.getByLabel('Instagram').fill('https://www.instagram.com/example.shop/');
    const guest = await web.newPage();
    await guest.goto(BASE + oldDestination);
    await expect(guest.getByRole('heading', { name: 'Get your stamp card' })).toBeVisible();
    await page.getByRole('button', { name: 'Save join page' }).click();
    await expect(page.getByText('Saved. Your join page shows it now.')).toBeVisible();
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'A new join headline' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Open my card' })).toBeVisible();
    await guest.getByRole('button', { name: 'Test card: start another customer on this phone' }).click();
    await expect(guest.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect(guest.getByRole('combobox', { name: 'Birthday, month' })).toHaveCount(0);
    await expect(guest.getByText('Tue–Fri, 9–5')).toBeVisible();
    await expect(guest.getByRole('link', { name: '@example.shop' })).toHaveAttribute('href', 'https://www.instagram.com/example.shop/');
    await expect(guest.getByRole('link', { name: '12 Example Street' })).toBeVisible();
    await expect(host.getByText('Changed only on external website')).toBeVisible();
    await guest.getByRole('textbox', { name: 'Email' }).fill('example-guest@example.test');
    await guest.getByRole('checkbox', { name: /may keep these details/ }).check();
    await guest.getByRole('button', { name: 'Get my card' }).click();
    await expect(guest.locator('[data-hp-id="join.success.card"]')).toContainText('1/8');

    await page.getByText('Change the link words').click();
    const slug = `audit-store-${Date.now()}`;
    await page.getByLabel('Your join link words').fill(slug);
    await page.getByRole('button', { name: 'Save link', exact: true }).click();
    await expect(link).toHaveValue(BASE + '/j/' + slug);
    await guest.goto(BASE + '/j/' + slug);
    await expect(guest.getByRole('heading', { name: 'A new join headline' })).toBeVisible();
    await guest.goto(BASE + oldDestination); // old printed QR / pasted widget still works
    await expect(guest.getByRole('heading', { name: 'A new join headline' })).toBeVisible();
    await page.getByRole('button', { name: 'Use the suggested words for this card' }).click();
    await expect(page.getByLabel('Headline')).toHaveValue('Get your stamp card');
    await page.getByRole('button', { name: 'Discard edits' }).click();
    await expect(page.getByLabel('Headline')).toHaveValue('A new join headline');
    await page.getByRole('link', { name: 'Print a poster with the QR code' }).click();
    await expect(page).toHaveURL(/\/app\/poster$/);
  } finally { await web.close(); }
});

test('team invite supports clipboard denial without falsely claiming a copy', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } }); });
  await page.goto('/app/team');
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const link = page.getByLabel('Invite link');
  await expect(link).toBeVisible();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(link).toBeFocused();
  expect(await link.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!)).toBe((await link.inputValue()).length);
  await expect(page.getByRole('status').filter({ hasText: 'Link selected.' })).toBeVisible();
});

test('Bring a friend settings persist; the shared link and first paid visit update both cards', async ({ browser, page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Aoife', visits: 0 }] });
  await signIn(context, s.api);
  await page.goto('/app/friends');
  const getFriends = async () => (await s.api.call('GET', `/api/t/${s.tid}/settings`)).settings.friends;
  const toggle = page.getByRole('switch', { name: 'Bring a friend' });
  await toggle.click();
  await expect.poll(getFriends).toMatchObject({ on: false });
  await toggle.click();
  await expect.poll(getFriends).toMatchObject({ on: true });
  const increment = page.getByRole('button', { name: 'More: Extra stamps each' });
  const decrement = page.getByRole('button', { name: 'Fewer: Extra stamps each' });
  await expect(decrement).toBeDisabled();
  await increment.click();
  await expect.poll(getFriends).toMatchObject({ extraStamps: 2 });
  await decrement.click();
  await expect.poll(getFriends).toMatchObject({ extraStamps: 1 });
  await increment.click();
  await expect.poll(getFriends).toMatchObject({ extraStamps: 2 });
  const cap = page.locator('select').filter({ has: page.locator('option[value="100"]') });
  expect(await cap.locator('option').allTextContents()).toEqual(['3', '5', '10', '20', '50', '100']);
  await cap.selectOption('3');
  await expect.poll(getFriends).toEqual({ on: true, extraStamps: 2, maxRewards: 3 });
  await page.reload();
  await expect(cap).toHaveValue('3');
  await expect(page.getByTestId('friends-took')).toHaveText('0');

  const customer = await browser.newContext({ viewport: { width: page.viewportSize()!.width, height: 800 } });
  try {
    const member = s.members[0]!;
    const original = await customer.newPage();
    await original.goto(BASE + '/card#' + member.token);
    await original.getByText('Bring a friend', { exact: true }).click();
    await original.evaluate(() => {
      Object.defineProperty(navigator, 'share', { value: undefined });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } });
    });
    const link = original.getByLabel('Your invite link');
    await original.getByRole('button', { name: 'Share my link' }).click();
    await expect(link).toBeFocused();
    await expect(original.getByRole('status').filter({ hasText: 'Link selected.' })).toBeVisible();
    const referral = await link.inputValue();
    expect(referral).toMatch(/\?ref=[A-Z2-9]{6}$/);
    const friend = await customer.newPage();
    await friend.goto(referral);
    await expect(friend.getByRole('heading', { name: 'Get your stamp card' })).toBeVisible();
    await friend.getByLabel('First name').fill('Niamh');
    await friend.getByRole('checkbox', { name: /may keep these details/ }).check();
    await friend.getByRole('button', { name: 'Get my card' }).click();
    await expect(friend.getByRole('heading', { name: 'You’re in, Niamh!' })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('friends-took')).toHaveText('1');
    await expect(page.getByTestId('friends-came')).toHaveText('0');

    const api = new Api();
    const cardToken = new URL(friend.url()).hash.slice(1);
    const card = async (cardToken: string) => (await api.call('POST', '/api/public/card', { cardToken })).card;
    const friendCard = await card(cardToken);
    const found = await s.api.call('POST', `/api/t/${s.tid}/lookup`, { code: friendCard.memberCode });
    const paid = { memberId: found.member.id, checkoutRef: 'audit-visit-01' };
    const pay = (key = 'audit-first-visit-001') => s.api.call('POST', `/api/t/${s.tid}/visits`, paid, { 'idempotency-key': key });
    expect(await pay()).toMatchObject({ friendBonus: true, member: { stamps: 3 } });
    expect(await pay('audit-first-visit-002')).toMatchObject({ duplicate: true, member: { stamps: 3 } });
    expect((await card(member.token)).stamps).toBe(2);
    expect((await card(cardToken)).stamps).toBe(3);
    await page.reload();
    await expect(page.getByTestId('friends-came')).toHaveText('1');
    await expect(page.getByTestId('friends-top')).toContainText('Aoife');
  } finally { await customer.close(); }
});
