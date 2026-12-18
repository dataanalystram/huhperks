import { expect, test, type Locator } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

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
