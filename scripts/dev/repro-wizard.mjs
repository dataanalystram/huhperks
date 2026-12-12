import { chromium, devices } from '@playwright/test';
const B = 'http://localhost:8788';
const out = process.env.SHOTS ?? '../work/shots-v32/phone';
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
for (const [name, dev] of [['pixel7', devices['Pixel 7']], ['iphone14', { ...devices['iPhone 14'], defaultBrowserType: 'chromium' }]]) {
  const { defaultBrowserType, ...d } = dev;
  const ctx = await browser.newContext(d);
  const p = await ctx.newPage();
  await p.goto(`${B}/create`);
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${name}-wiz-kind.png` });
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  console.log(name, 'kind scrollWidth/innerWidth', sw);
  const cta = p.getByRole('button', { name: 'Choose this card' });
  const box = await cta.boundingBox();
  const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.className + ' ' + e.tagName + ' ' + (e.textContent || '').slice(0, 30) : null; }, [box.x + box.width / 2, box.y + box.height / 2]);
  console.log(name, 'cta box', JSON.stringify(box), 'element at centre:', hit);
  try { await cta.tap({ timeout: 4000 }); } catch (e) { console.log('tap failed', e.message.split('\n')[0]); }
  await p.waitForTimeout(800);
  console.log(name, 'after tap url', p.url());
  await p.screenshot({ path: `${out}/${name}-wiz-place.png` });
  if (p.url().includes('/place')) {
    const before = await p.getByRole('option', { selected: true }).textContent();
    // swipe on the wheel
    const w = await p.locator('.k-wheel').boundingBox();
    await p.touchscreen.tap(w.x + w.width / 2, w.y + w.height / 2 + 104);
    await p.waitForTimeout(500);
    const after = await p.getByRole('option', { selected: true }).textContent();
    console.log(name, 'wheel tap below:', before, '->', after);
  }
  await ctx.close();
}
await browser.close();
