import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';
import { stubTurnstile } from './turnstile-stub';

test('Challenge link previews on the last-day step and customers only see the unlocked link', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge', customers: [{ name: 'Link Sample', visits: 0 }] });
  await signIn(context, shop.api);
  await page.goto('/app/card/setup/challenge/link');
  const label = 'Completion guide', url = 'https://example.com/complete';
  await page.getByRole('textbox', { name: /What it is called/ }).fill(label);
  await page.getByRole('textbox', { name: 'The link', exact: true }).fill(url);
  await expect(page.getByTestId('challenge-link-preview')).toContainText(label);
  await page.getByRole('button', { name: 'Final day', exact: true }).click();
  const preview = page.getByRole('complementary', { name: 'Live preview' });
  await expect(preview.locator('.challenge-art')).toHaveAttribute('aria-label', 'Day 30 of 30');
  await expect(preview.getByText('Reward ready', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'In progress', exact: true }).click();
  await expect(preview.locator('.challenge-art')).toHaveAttribute('aria-label', 'Day 12 of 30');
  await page.getByRole('button', { name: /^Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  await expect(page.locator('[data-part="link"]')).toContainText(label);
  const member = shop.members[0]!;
  await context.clearCookies();

  const gated = page.getByRole('link', { name: label, exact: true });
  const first = page.waitForResponse('**/api/public/card');
  await page.goto('/card#' + member.token);
  const before = await (await first).json();
  expect(before.program.config).not.toHaveProperty('lastDayLink');
  expect(before.card.challenge.lastDayLink).toBeNull();
  await expect(gated).toHaveCount(0);

  // The actual calendar transition and claim are exercised separately in the D1
  // integration test. At the browser boundary, replay those future states.
  let collected = false;
  await page.route('**/api/public/card', (route) => route.fulfill({ json: {
    ...before, card: { ...before.card, challenge: { ...before.card.challenge,
      status: collected ? 'redeemed' : 'ready', day: 7, done: 7, days: 7, toGo: 0, lastDayLink: { label, url },
    } },
  } }));
  await page.reload();
  await expect(gated).toHaveAttribute('href', url);
  await expect(page.locator('.challenge-art')).toHaveAttribute('aria-label', 'Day 7 of 7');
  collected = true;
  await page.reload();
  await expect(gated).toHaveAttribute('href', url);
});

test('Challenge counter refreshes automatically after a final pending check-in', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge', customers: [{ name: 'Timer Sample', visits: 0 }] });
  await signIn(context, shop.api);
  const member = shop.members[0]!;
  const path = '/api/t/' + shop.tid + '/members/' + member.id;
  const base = await shop.api.call('GET', path);
  let reads = 0;
  await page.route('**' + path, (route) => {
    const pending = ++reads === 1;
    return route.fulfill({ json: { ...base, customer: { ...base.customer, challenge: {
      ...base.customer.challenge, status: pending ? 'pending' : 'ready', done: 7, days: 7, day: 7,
      todayDone: true, countsAt: pending ? Date.now() + 1500 : null, countsAtText: pending ? '12:02 pm' : null,
    } } } });
  });
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /Timer Sample/ }).click();
  await expect(page.getByRole('group', { name: 'Their challenge' })).toHaveAttribute('data-status', 'pending');
  await expect(page.getByRole('button', { name: 'Give the reward' })).toBeVisible();
  expect(reads).toBe(2);
});

test('right-hand Challenge controls update the same artwork in both Wallet previews', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge', config: { countAfterMinutes: 60, layout: 'stamps' } });
  await signIn(context, shop.api);
  const base = '/app/card/setup/challenge/';
  const left = page.getByRole('complementary', { name: 'Live preview' });
  const art = left.locator('.challenge-art');
  await page.goto(base + 'length');
  await page.getByRole('slider', { name: 'Days in the challenge' }).press('End');
  await expect(art).toHaveAttribute('aria-label', 'Day 12 of 42');
  await page.goto(base + 'reward');
  await page.getByPlaceholder('Your own reward').fill('Complimentary strength session');
  await expect(left.getByText('Complimentary strength session', { exact: false }).first()).toBeVisible();
  await page.goto(base + 'timer');
  await page.getByRole('button', { name: 'After 15 minutes' }).click();
  await expect(left.getByText('Counts at 6:20 am')).toBeVisible();
  await page.goto(base + 'layout');
  const controls = page.getByRole('group', { name: 'Day layout' });
  for (const [label, layout] of [['Weeks','weeks'], ['Calendar','calendar'], ['Count','count'], ['Ring','ring'], ['Stamps','stamps']]) {
    const option = controls.getByRole('button', { name: label, exact: true });
    await option.click();
    for (const wallet of ['Apple', 'Google']) {
      await left.getByRole('button', { name: wallet + ' Wallet' }).click();
      await expect(art).toHaveAttribute('data-challenge-layout', layout!);
      expect(await art.evaluate((e) => e.outerHTML)).toBe(await option.locator('.challenge-art').evaluate((e) => e.outerHTML));
    }
  }
});

test('all five Challenge layouts show completion and persist through publish, reload and both Wallet previews', async ({ context, page }, info) => {
  test.setTimeout(75_000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ kind: 'challenge', config: { days: 42, layout: 'weeks', closedWeekdays: [1,6], countAfterMinutes: 60 }, customers: [{ name: 'Sample Member', visits: 0 }] });
  await signIn(context, shop.api);
  const designPath = '/app/card/setup/challenge/layout';
  const base = '/api/t/' + shop.tid + '/program';
  await page.goto(designPath);
  const preview = page.getByRole('complementary', { name: 'Live preview' });
  const art = preview.locator('.challenge-art');
  const controls = page.getByRole('group', { name: 'Day layout' });
  for (const [label, layout] of [['Calendar','calendar'], ['Count','count'], ['Ring','ring'], ['Stamps','stamps'], ['Weeks','weeks']] as const) {
    await controls.getByRole('button', { name: label, exact: true }).click();
    for (const wallet of ['Apple', 'Google']) {
      await preview.getByRole('button', { name: wallet + ' Wallet' }).click();
      await page.getByRole('button',{name:'Final day',exact:true}).click();
      await expect(art).toHaveAttribute('aria-label', 'Day 42 of 42');
      await expect(art).toHaveAttribute('data-challenge-layout', layout);
      await expect(art.locator('[data-day="42"]')).toHaveCount(1);
      const weekdayNames = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
      const weekdayRow = art.locator('text[data-weekday]');
      if (layout === 'weeks') {
        await expect(weekdayRow).toHaveText(['M','T','W','T','F','S','S']);
        expect(await weekdayRow.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(weekdayNames);
        await expect(art).toContainText('STREAK');
        await expect(art).toContainText('42 days');
        expect(await art.evaluate(svg => Array.from(svg.querySelectorAll('text[data-weekday]')).every(node => {
          const label = (node as SVGGraphicsElement).getBBox();
          const vb = (svg as SVGSVGElement).viewBox.baseVal;
          const cell = svg.querySelector(`g[data-weekday-column="${node.getAttribute('data-weekday')}"]`);
          const cellX = cell?.getAttribute('transform')?.split('(')[1]?.split(' ')[0];
          return label.width >= 4 && label.y >= vb.y && label.y + label.height <= vb.y + vb.height
            && cellX && Number(cellX) === Number(node.getAttribute('x'));
        }))).toBe(true);
      } else {
        await expect(weekdayRow).toHaveCount(0);
      }
      await expect(preview.locator('#programme-card-note')).toContainText('Reward ready');
      await expect(preview.locator('#programme-card-note')).toContainText('Aoife Murphy');
      if (layout === 'count') await expect(art).toContainText('DAY 42');
      if (layout === 'ring') {
        await expect(art).toContainText('Day 42: A free coffee');
        await expect(art).toContainText('100%');
        await expect(art).not.toContainText('TODAY COUNTS AT');
      }
      if (wallet === 'Google' && info.project.name === 'desktop') {
        await expect.poll(() => art.evaluate(el => {
          const grid = el.getBoundingClientRect();
          const screen = el.closest('.wallet-google-viewport')!.getBoundingClientRect();
          const qr = el.closest('.studio-pass')!.querySelector('.studio-scan-paper')!.getBoundingClientRect();
          return grid.top >= screen.top && grid.bottom <= screen.bottom && qr.width >= 90;
        })).toBe(true);
      }
      await page.getByRole('button',{name:'In progress',exact:true}).click();
      await expect(art).toHaveAttribute('aria-label', 'Day 12 of 42');
      if (layout === 'count') await expect(art).toContainText('Today counts at 7:05 am');
      if (layout === 'ring') await expect(art).toContainText('OF 42');
      if (layout === 'weeks') {
        await expect(art).toContainText('12 days');
        await expect(art).toContainText('Today counts at 7:05 am');
      }
    }
    await page.getByRole('button',{name:/^Done:/}).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    expect((await shop.api.call('GET',base)).program.revision.config.layout).toBe(layout);
    await page.reload();
    await expect(page.locator('#card-editor-live-preview .challenge-art')).toHaveAttribute('data-challenge-layout',layout);
    await page.goto(designPath);
    await expect(controls.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-pressed','true');
  }
});

test('a real localhost join and counter check-in reach the customer card and do not duplicate', async ({ context, page, browser }) => {
  const shop = await seedShop({ kind: 'challenge', welcomeStamp: true, config: { days: 7, layout: 'weeks', countAfterMinutes: 0, closedWeekdays: [], reminderHour: null } });
  await signIn(context, shop.api);
  const guestContext = await stubTurnstile(await browser.newContext());
  try {
    const guest = await guestContext.newPage();
    await guest.goto('/j/' + shop.joinCode);
    await guest.getByLabel('First name').fill('Challenge Member');
    await guest.getByRole('checkbox',{name:/may keep these details/}).check();
    const joining = guest.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/api/public/join/'));
    await guest.getByRole('button',{name:'Get my card'}).click();
    const joined = await joining;
    expect(joined.ok()).toBe(true);
    expect((await joined.json()).card.stamps).toBe(0);
    await expect(guest).toHaveURL(/\/card#/);
    await guest.getByRole('button',{name:'Not now, show my card'}).click(); // card-section (join): "You're in" shows once first
    await expect(guest.locator('.challenge-art')).toHaveAttribute('aria-label','Day 0 of 7');

    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/Challenge Member/}).click();
    const check = page.getByRole('button',{name:'Check in for today',exact:true});
    const result = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/checkin'));
    await check.click();
    const response = await result;
    expect(response.status()).toBe(201);
    const { challenge } = await response.json();
    await expect(page.getByRole('group',{name:'Their challenge'})).toHaveAttribute('data-status','active');
    await expect(page.getByRole('button',{name:/Checked in today/})).toBeDisabled();
    await guest.reload();
    await expect(guest.locator('.challenge-art')).toHaveAttribute('aria-label','Day 1 of 7');
    await expect(guest.locator('.challenge-art')).toHaveAttribute('data-challenge-layout','weeks');
    await expect(guest.locator('.challenge-art text[data-weekday]')).toHaveText(['M','T','W','T','F','S','S']);
    await expect(guest.locator('.challenge-art [data-day="1"]')).toHaveAttribute('data-weekday-column', String(challenge.startWeekday));
    await expect(guest.locator('.challenge-art')).toContainText('1 day');
  } finally { await guestContext.close(); }
});

test('two Challenge setups persist contrasting checkout, closure and reminder rules', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge' });
  await signIn(context, shop.api);
  const url = '/app/card/setup/challenge/';
  const read = async () => (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision.config;

  // A seven-day shop challenge, with immediate check-in and fewer rest days.
  await page.goto(url + 'length');
  await page.getByRole('slider', { name: 'Days in the challenge' }).press('Home');
  await page.goto(url + 'timer');
  await page.getByRole('button', { name: 'At the scan', exact: true }).click();
  await page.goto(url + 'rest');
  await page.getByRole('slider', { name: 'Rest days in the whole challenge' }).press('Home');
  await page.goto(url + 'closed');
  await page.getByRole('button', { name: 'Closed on Sunday', exact: true }).click();
  await page.goto(url + 'reminder');
  await expect(page.getByRole('button', { name: '9 pm', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'No reminder' }).click();
  await page.getByRole('button', { name: /^Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  expect(await read()).toMatchObject({ days: 7, countAfterMinutes: 0, restTotal: 1, closedWeekdays: [6], reminderHour: null });

  // A longer Challenge with a delayed check-in and a later permitted reminder.
  await shop.api.call('PUT', '/api/t/' + shop.tid + '/settings/messaging', { value: { quietFrom: 22, quietUntil: 9 } });
  await page.goto(url + 'length');
  await page.getByRole('slider', { name: 'Days in the challenge' }).press('End');
  await page.goto(url + 'timer');
  await page.getByRole('button', { name: 'After 90 minutes', exact: true }).click();
  await page.goto(url + 'rest');
  await page.getByRole('button', { name: 'Two a week' }).click();
  await page.getByRole('slider', { name: 'Rest days in the whole challenge' }).press('End');
  await page.goto(url + 'closed');
  await page.getByRole('button', { name: 'Closed on Sunday', exact: true }).click();
  await page.getByRole('button', { name: 'Closed on Wednesday', exact: true }).click();
  await page.goto(url + 'reminder');
  const late = page.getByRole('button', { name: '9 pm', exact: true });
  await expect(late).toBeEnabled();
  await late.click();
  await page.getByRole('button', { name: /^Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  expect(await read()).toMatchObject({ days: 42, countAfterMinutes: 90, restPerWeek: 2, restTotal: 10, closedWeekdays: [2], reminderHour: 21 });
  await page.goto(url + 'reminder');
  await expect(late).toHaveAttribute('aria-pressed', 'true');
});

test('gym pilot: fourteen days, check-in wait, two rest days and a guest pass save with matching previews', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ kind: 'challenge' });
  await signIn(context, shop.api);
  const base = '/app/card/setup/challenge/';
  const preview = page.getByRole('complementary', { name: 'Live preview' });
  await page.goto(base + 'length');
  const duration = page.getByRole('slider', { name: 'Days in the challenge' });
  await duration.press('Home');
  for (let i = 0; i < 7; i++) await duration.press('ArrowRight');
  await expect(duration).toHaveValue('14');
  await expect(page.getByText('Day 14 falls 13 days after', { exact: false })).toBeVisible();
  await page.goto(base + 'reward');
  await page.getByPlaceholder('Your own reward').fill('One free guest pass');
  await page.goto(base + 'timer');
  await page.getByRole('button', { name: 'After 15 minutes' }).click();
  await expect(preview.getByText('Counts at 6:20 am', { exact: true })).toBeVisible();
  await page.goto(base + 'rest');
  await page.getByRole('button', { name: 'One a week', exact: true }).click();
  const rest = page.getByRole('slider', { name: 'Rest days in the whole challenge' });
  await rest.press('Home');
  await rest.press('ArrowRight');
  await expect(rest).toHaveValue('2');
  await page.goto(base + 'closed');
  await page.getByRole('button', { name: 'Closed on Sunday', exact: true }).click();
  await page.goto(base + 'reminder');
  await page.getByRole('button', { name: 'No reminder' }).click();
  await page.goto(base + 'layout');
  await page.getByRole('group', { name: 'Day layout' }).getByRole('button', { name: 'Weeks', exact: true }).click();
  await page.goto(base + 'link');
  await page.getByRole('textbox', { name: /What it is called/ }).fill('Guest pass details');
  await page.getByRole('textbox', { name: 'The link', exact: true }).fill('https://example.com/guest-pass');
  await page.getByRole('button', { name: 'Final day', exact: true }).click();
  for (const wallet of ['Apple', 'Google']) {
    await preview.getByRole('button', { name: wallet + ' Wallet' }).click();
    await expect(preview.locator('.challenge-art')).toHaveAttribute('aria-label', 'Day 14 of 14');
    await expect(preview.locator('.challenge-art')).toHaveAttribute('data-challenge-layout', 'weeks');
  }
  await page.getByRole('button', { name: /^Done:/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.config).toMatchObject({
    days: 14, reward: 'One free guest pass', countAfterMinutes: 15, restPerWeek: 1, restTotal: 2, closedWeekdays: [6],
    reminderHour: null, layout: 'weeks', lastDayLink: { label: 'Guest pass details', url: 'https://example.com/guest-pass' },
  });
  await page.reload();
  await expect(page.locator('[data-part=length]')).toContainText('14 days');
});

test('customer Challenge shows the real pending check-in, full timing and QR without scrolling', async ({ context, page, browser }, info) => {
  const shop = await seedShop({ kind: 'challenge', config: {
    days: 30, layout: 'stamps', countAfterMinutes: 60, closedWeekdays: [],
    reward: 'A complimentary personal training session', lastDayLink: { label: 'Completion guide', url: 'https://example.com/complete' },
  }, customers: [{ name: 'Aoife Murphy', visits: 0 }] });
  await signIn(context, shop.api);
  const member = shop.members[0]!;
  const guestContext = await browser.newContext({ viewport: { width: info.project.name === 'desktop' ? 1280 : 320, height: 700 } });
  try {
    const guest = await guestContext.newPage();
    await guest.goto('/card#' + member.token);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('30 days to go.');
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: /Aoife Murphy/ }).click();
    await page.getByRole('button', { name: 'Check in for today', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Their challenge' })).toHaveAttribute('data-status', 'pending');
    // Keep the customer page open: the public API refresh, not a reload, must pick up the check-in.
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Day 1 of 30.');
    const face = guest.locator('.hp-card-face[data-kind="challenge"]');
    await expect(face.locator('#programme-balance')).toHaveText('1 / 30');
    await expect(face.locator('.challenge-art [data-day="1"]')).toHaveAttribute('data-check-in', 'pending');
    await expect(face.locator('.challenge-art [data-day="2"]')).not.toHaveAttribute('data-check-in', 'pending');
    await expect(face.locator('.programme-apple-fields dd').first()).toHaveText(/Counts at /);
    await expect(face.locator('.challenge-preview-reward')).toContainText('A complimentary personal training session');
    await expect(face.locator('.studio-scan small')).toHaveText(member.code);
    await expect(face.locator('.studio-scan-paper svg path')).not.toHaveCount(0);
    await expect(guest.getByRole('link', { name: 'Completion guide' })).toHaveCount(0);
    await expect.poll(() => guest.evaluate(() => {
      const qr = document.querySelector('.hp-card-face .studio-scan-paper')!.getBoundingClientRect();
      const timing = document.querySelector('.hp-card-face .programme-apple-fields dd') as HTMLElement;
      return qr.bottom <= innerHeight && qr.width >= 110 && timing.scrollWidth <= timing.clientWidth
        && document.documentElement.scrollWidth <= innerWidth;
    })).toBe(true);
    await guest.screenshot({path: info.outputPath('pending-customer-card.png')});
  } finally { await guestContext.close(); }
});
