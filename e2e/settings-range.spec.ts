import { expect, test, type Locator, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';


async function dragRange(page: Page, slider: Locator, touch: boolean) {
  await slider.press('Home');
  await slider.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const r = (await slider.boundingBox())!;
  const from = Math.round(r.x + 12);
  const mid = Math.round(r.x + r.width * .53);
  const to = Math.round(r.x + r.width - 12);
  const y = Math.round(r.y + r.height / 2);
  const min = Number(await slider.getAttribute('min'));
  const max = Number(await slider.getAttribute('max'));
  if (!touch) {
    await page.mouse.move(from, y);
    await page.mouse.down();
    try {
      await page.mouse.move(mid, y, { steps: 8 });
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(min + (max - min) * .25);
      await page.mouse.move(to, y, { steps: 8 });
      await expect(slider).toHaveValue(String(max));
      await page.mouse.move(from, y, { steps: 8 });
      await expect(slider).toHaveValue(String(min));
    } finally { await page.mouse.up(); }
  } else {
    const session = await page.context().newCDPSession(page);
    const points = (x: number) => [{ x, y, id: 1 }];
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
      for (let step = 1; step <= 8; step++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(Math.round(from + (mid - from) * step / 8)) });
      }
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(min + (max - min) * .25);
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(to) });
      await expect(slider).toHaveValue(String(max));
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from) });
      await expect(slider).toHaveValue(String(min));
    } finally {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    }
  }
}

test('Colours designer heading is legible and intensity drags smoothly before release', async ({ context, page, browserName }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ design: { background: 'pattern', pattern: 'halftone', lineOpacity: 22 } });
  await signIn(context, shop.api);
  await page.goto('/app/card/design/colours');
  const label = page.getByRole('heading', { name: 'Lines and watermark' });
  const slider = page.getByRole('slider', { name: 'Line intensity' });
  await expect(label).toBeVisible();
  const pattern = page.locator('#studio-frame [data-linework="dots"]');
  await expect(pattern).toHaveAttribute('opacity', '0.22');
  await expect(slider).toHaveValue('22');
  if (browserName === 'chromium') await dragRange(page, slider, info.project.name !== 'desktop');
  // Merchant headings use dark ink on the light form; a white heading is not visible.
  await expect(label).toHaveCSS('color', 'rgb(25, 40, 64)');
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', '85%');
  await expect(pattern).toHaveAttribute('opacity', '0.85');
  await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  await page.goto('/app/card/design/colours');
  await expect(slider).toHaveValue('85');
});

test('all merchant settings ranges share the Site track, fit the panel and keep native input', async ({ context, page, browserName }, info) => {
  test.setTimeout(110_000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  const routes = '/app/card/setup/';
  const form = page.locator('.hp-setup-form');

  async function check(slider: Locator) {
    await expect(slider).toBeVisible();
    await expect(slider).toHaveAttribute('data-hp-settings-range', '');
    if (browserName === 'chromium') await dragRange(page, slider, info.project.name !== 'desktop');
    await slider.press('Home');
    const small = (await slider.getAttribute('min'))!;
    await expect(slider).toHaveValue(small);
    await expect(slider).toHaveCSS('--hp-settings-fill', '0%');
    await slider.press('ArrowRight');
    const step = Number(await slider.getAttribute('step'));
    const large = (await slider.getAttribute('max'))!;
    if (Number(small) + step <= Number(large)) await expect(slider).toHaveValue(String(Number(small) + step));
    await slider.press('End');
    await expect(slider).toHaveValue(large);
    if (large !== small) await expect(slider).toHaveCSS('--hp-settings-fill', '100%');
    await expect(slider).toHaveCSS('outline-style', 'solid');
    if (large !== small && browserName === 'chromium') {
      const r = (await slider.boundingBox())!;
      await slider.click({ position: { x: r.width / 2, y: r.height / 2 } });
      expect(Number(await slider.inputValue())).toBeLessThan(Number(large));
    }
    const fit = await slider.evaluate((node) => {
      const css = getComputedStyle(node), box = node.getBoundingClientRect();
      const bounds = node.closest('.hp-setup-form')!.getBoundingClientRect();
      return { tagged: node.closest('.k-slider')?.querySelectorAll('input').length, accent: css.getPropertyValue('--hp-range-accent').trim(),
        hitArea: box.height, viewportFit: box.left >= -1 && box.right <= innerWidth + 1,
        panelFit: box.left >= bounds.left - 1 && box.right <= bounds.right + 1,
        pageOverflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(fit).toMatchObject({ tagged: 1, accent: '#c9f43a', hitArea: 44, viewportFit: true, panelFit: true });
    expect(fit.pageOverflow).toBeLessThanOrEqual(1);
  }

  await page.goto(routes + 'challenge/length');
  await expect(form.locator('.k-ticks span').filter({ hasText: /^30$/ })).toHaveCSS('--hp-range-tick', '65.71428571428571%');
  await check(form.getByRole('slider', { name: 'Days in the challenge' }));
  await page.goto(routes + 'challenge/rest');
  await check(form.getByRole('slider', { name: 'Rest days in the whole challenge' }));

  for (const kind of ['stamps', 'spin']) {
    await page.goto(routes + kind + '/stamps');
    await check(form.getByRole('slider'));
    await page.goto(routes + kind + '/gift');
    await form.getByRole('button', { name: 'Yes, add a gift' }).click();
    await check(form.getByRole('slider', { name: 'The stamp that earns the gift' }));
  }

  await page.goto(routes + 'points/earn');
  await form.getByRole('button', { name: 'By what they spend' }).click();
  await check(form.getByRole('slider', { name: /Points for every.*spent/ }));
  await form.getByRole('button', { name: 'The same every visit' }).click();
  await check(form.getByRole('slider', { name: 'Points for each visit' }));

  for (const step of ['prepaid/bonus', 'membership/visits', 'visit_pack/pack']) {
    await page.goto(routes + step);
    await check(form.getByRole('slider'));
  }

  await page.goto(routes + 'stamps/background');
  await form.getByRole('button', { name: 'Pattern', exact: true }).click();
  await form.getByRole('radio', { name: 'Arcade Rings', exact: true }).click();
  await page.goto(routes + 'stamps/colours');
  await check(form.getByRole('slider', { name: 'Line intensity' }));
  await page.goto(routes + 'stamps/background');
  await form.getByRole('button', { name: 'Photo or gallery', exact: true }).click();
  await check(form.getByRole('slider', { name: 'Tint strength' }));
  const saved = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(saved.program.revision.kind).toBe('stamps');
});

test('Rest-day count follows the Challenge duration hierarchy and keeps both limits readable', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/card/setup/challenge/length');
  const durationSize = await page.getByTestId('challenge-length-value').evaluate(el => getComputedStyle(el).fontSize);
  await page.goto('/app/card/setup/challenge/rest');
  const count = page.getByTestId('challenge-rest-value');
  const slider = page.getByRole('slider', { name: 'Rest days in the whole challenge' });
  const ticks = page.locator('.hp-setup-rest-total .k-ticks > span');
  await expect(count).toHaveText('3 rest days');
  await expect(count).toHaveCSS('font-size', durationSize);
  expect(parseFloat(durationSize)).toBeGreaterThanOrEqual(38);
  await expect(ticks).toHaveText(['1', '10']);
  for (const tick of await ticks.all()) {
    await expect(tick).toBeVisible();
    expect(await tick.evaluate(el => {
      const r = el.getBoundingClientRect(), panel = el.closest('.hp-setup-panel')!.getBoundingClientRect();
      return parseFloat(getComputedStyle(el).fontSize) >= 14 && r.left >= panel.left && r.right <= panel.right;
    })).toBe(true);
  }
  await slider.press('Home');
  await expect(count).toHaveText('1 rest day');
  await expect(slider).toHaveAttribute('aria-valuetext', '1 rest day');
  await slider.press('End');
  await expect(count).toHaveText('10 rest days');
  await expect(slider).toHaveAttribute('aria-valuetext', '10 rest days');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
