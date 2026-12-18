import { expect, test, type Page } from '@playwright/test';
import { defaultKindConfig, PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { seedShop, signIn } from './v2-seed';

const editor = '/app/card/design';
async function measure(page: Page, wallet: 'apple' | 'google') {
  const panel = page.getByRole('article', { name: 'Live preview' });
  await panel.getByRole('button', { name: wallet === 'apple' ? 'Apple Wallet' : 'Google Wallet', exact: true }).click();
  const phone = panel.locator('.studio-phone');
  await expect(phone).toHaveCount(1);
  await expect(phone).toHaveClass(new RegExp('wallet-' + wallet));
  return phone.evaluate((face, wallet) => {
    const cell = face.closest('#studio-frame')!;
    const panel = face.closest('article[aria-label="Live preview"]')!;
    const rect = face.getBoundingClientRect();
    const available = cell.getBoundingClientRect();
    const qr = face.querySelector('.studio-scan-paper svg')!.getBoundingClientRect();
    const screen = face.querySelector('.wallet-google-viewport');
    return {
      width: rect.width,
      ratio: rect.height / rect.width,
      clipped: rect.left < available.left - 1 || rect.right > available.right + 1,
      qrClipped: qr.left < rect.left - 1 || qr.right > rect.right + 1 || (wallet === 'apple' && qr.bottom > rect.bottom + 1),
      qrIsSquare: Math.abs(qr.width - qr.height) <= 1,
      panelOverflowX: panel.scrollWidth - panel.clientWidth,
      panelScrolls: /^(auto|scroll)$/.test(getComputedStyle(panel).overflowY),
      frameOverflowX: cell.scrollWidth - cell.clientWidth,
      deviceOverflowX: (screen ?? face).scrollWidth - (screen ?? face).clientWidth,
      viewportBottom: rect.bottom,
      winHeight: innerHeight,
    };
  }, wallet);
}

test('wallet frame stays consistent across all card kinds and device sizes', async ({ page, context }, info) => {
  const shop = await seedShop();
  const result = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  const rev = result.program.revision;
  await signIn(context, shop.api);
  const sizes = info.project.name === 'desktop' ? [{width:1191,height:794}, {width:1512,height:792}, {width:320,height:568}, {width:768,height:900}] : [page.viewportSize()!];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.goto(editor);
    const stampWidths: Record<string, number> = {};
    for (const kind of PROGRAM_KINDS) {
      await page.evaluate(({tid, rev, kind, config}) => sessionStorage.setItem('huhperks.card-draft.' + tid, JSON.stringify({
        kind, config, design: rev.design, shopName: rev.shopName, logoUrl: rev.logoUrl, logoAssetId: rev.logoAssetId, placeType: rev.placeType
      })), {tid:shop.tid, rev, kind, config:defaultKindConfig(kind)});
      await page.reload();
      for (const wallet of ['apple', 'google'] as const) {
        const fit = await measure(page, wallet);
        const label = kind + ' ' + wallet + ' at ' + size.width + '×' + size.height + ': ' + JSON.stringify(fit);
        expect(fit.clipped, label).toBe(false);
        expect(fit.qrClipped, label).toBe(false);
        expect(fit.qrIsSquare, label).toBe(true);
        expect(fit.panelOverflowX, label).toBeLessThanOrEqual(1);
        expect(fit.panelScrolls, label).toBe(false);
        expect(fit.frameOverflowX, label).toBeLessThanOrEqual(1);
        expect(fit.deviceOverflowX, label).toBeLessThanOrEqual(1);
        if (kind === 'stamps') stampWidths[wallet] = fit.width;
        expect(Math.abs(fit.width - stampWidths[wallet]!), label).toBeLessThanOrEqual(1);
        if (wallet === 'google') expect(fit.ratio, label).toBeCloseTo(2, 1);
      }
    }
  }
});

test('switching from Stamps to Spin to win keeps both preview frames fully visible', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'The all-kind regression also covers mobile dimensions.');
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.setViewportSize({width:1191,height:794});
  await page.goto(editor);
  await page.getByRole('button', {name:'Kind of card: Stamps'}).click();
  await page.getByRole('button', {name:'Spin to win card', exact:true}).click();
  await page.getByRole('button', {name:'Use this card', exact:true}).click();
  await expect(page).toHaveURL(/\/app\/card\/setup\/spin/);
  await page.getByRole('link', {name:'Back to the kinds of card'}).click();
  await page.getByRole('button', {name:/Back to your card/i}).click();
  await expect(page.getByRole('button', {name:'Kind of card: Spin to win'})).toBeVisible();
  for (const wallet of ['apple','google'] as const) {
    const fit = await measure(page, wallet);
    expect(fit.clipped).toBe(false);
    expect(fit.viewportBottom).toBeLessThanOrEqual(fit.winHeight);
  }
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.kind).toBe('stamps');
});

