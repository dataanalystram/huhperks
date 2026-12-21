import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import jsQR from 'jsqr';
import { Api, seedShop, signIn } from './v2-seed';

test('poster, story and acquisition panels flow without nested scrolling; the real exports and attribution still work', async ({ context, page }, info) => {
  await page.setViewportSize(info.project.name === 'desktop' ? { width: 1115, height: 854 } : { width: info.project.name === 'iphone' ? 320 : 390, height: 760 });
  const shop = await seedShop({ kind: 'challenge', config: { days: 30, reward: 'A free bath' } });
  await signIn(context, shop.api);
  await page.goto('/app/poster');
  const tools = page.getByRole('region', { name: 'Print a sign' });
  const story = page.getByRole('region', { name: 'Instagram story' });
  const sources = page.getByRole('region', { name: 'Where customers come from' });
  const preview = page.getByRole('figure', { name: 'Poster preview' });
  await expect(preview).toContainText('Join the challenge');
  await expect(preview).toContainText('30 days in a row, then a free bath');
  await expect(sources.getByText('No scans yet')).toBeVisible();

  const boxes = await page.locator('.hp-poster-studio').evaluate((el) => {
    const css = (selector: string) => {
      const n = el.querySelector(selector)!;
      const s = getComputedStyle(n), r = n.getBoundingClientRect();
      return { overflow: s.overflowY, top: r.top, bottom: r.bottom, left: r.left };
    };
    return {
      fit: Boolean(el.closest('[data-fit]')), widthFits: document.documentElement.scrollWidth <= innerWidth,
      settings: css('.hp-poster-tools'), stage: css('.hp-poster-stage'), extras: css('.hp-poster-extras'),
      story: css('.hp-poster-story'), sources: css('.hp-poster-sources'),
    };
  });
  await expect(tools.locator('.hp-poster-section-head')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(boxes.fit).toBe(false);
  expect(boxes.widthFits).toBe(true);
  for (const panel of [boxes.settings, boxes.stage, boxes.extras, boxes.story, boxes.sources]) expect(panel.overflow).toBe('visible');
  expect(boxes.story.top).toBeGreaterThanOrEqual(Math.max(boxes.stage.bottom, boxes.settings.bottom));
  if (info.project.name === 'desktop') expect(boxes.sources.left).toBeGreaterThan(boxes.story.left);
  else expect(boxes.sources.top).toBeGreaterThanOrEqual(boxes.story.bottom);

  for (const style of ['Paper', 'Your card', 'Bold', 'Arcade']) {
    await tools.getByRole('button', { name: style, exact: true }).click();
    await expect(tools.getByRole('button', { name: style, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  for (const [label, size] of [['A4', 'a4'], ['A5', 'a5'], ['Table tent', 'tent']] as const) {
    await tools.getByRole('button', { name: label, exact: true }).click();
    await expect(preview).toHaveAttribute('data-size', size);
  }
  await expect(preview.locator('article')).toHaveCount(2);
  await expect.poll(async () => { const data = await shop.api.call('GET', `/api/t/${shop.tid}/settings`); return (data.settings ?? data).poster?.format; }).toBe('tent');
  await page.reload();
  await expect(preview).toHaveAttribute('data-size', 'tent');

  await page.emulateMedia({ media: 'print' });
  await expect(story).toBeHidden();
  await expect(sources).toBeHidden();
  await expect(preview).toBeVisible();
  expect((await page.pdf({ preferCSSPageSize: true })).toString('latin1')).toMatch(/\/Count\s+1\b/);
  await page.emulateMedia({ media: 'screen' });

  const png = await story.getByRole('img', { name: 'Instagram story preview' }).evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 240;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 300, 1120, 480, 480, 0, 0, 240, 240);
    return Array.from(ctx.getImageData(0, 0, 240, 240).data);
  });
  const link = await story.getByRole('textbox', { name: 'Story link' }).inputValue();
  expect(link).toContain('?src=story');
  expect(jsQR(new Uint8ClampedArray(png), 240, 240)?.data).toBe(link);

  // The download and clipboard buttons remain reachable through ordinary page scroll.
  await story.getByRole('button', { name: 'Copy story link' }).click();
  await expect(story.getByRole('status')).toHaveText(/Story link copied|Link selected/);
  const event = page.waitForEvent('download');
  await story.getByRole('button', { name: 'Download story image' }).click();
  const download = await event;
  expect(download.suggestedFilename()).toBe('huhperks-story-1080x1920.png');
  const bytes = await readFile((await download.path())!);
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920]);

  const anon = new Api();
  for (const src of ['poster', 'story']) {
    await anon.call('GET', `/api/public/join/${shop.joinCode}?src=${src}`);
    await anon.call('POST', `/api/public/join/${shop.joinCode}`, { src, cardToken: randomBytes(32).toString('base64url'), turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: {} });
  }
  await page.reload();
  for (const label of ['Poster', 'Instagram story']) {
    const row = sources.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) });
    await expect(row.getByRole('cell')).toHaveText(['1', '1', '100%']);
  }
  if (info.project.name !== 'desktop') {
    for (const column of ['Scans', 'Joined', 'Rate']) {
      const cell = sources.getByRole('columnheader', { name: column });
      if (info.project.name === 'iphone') await expect(cell).toHaveCSS('white-space', 'nowrap');
      expect(await cell.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      })).toBe(1);
    }
  }
  await story.getByRole('img', { name: 'Instagram story preview' }).evaluate((img: HTMLImageElement) => img.decode());
  await page.screenshot({ path: info.outputPath('poster-redesign.png'), fullPage: true });
});
