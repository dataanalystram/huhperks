import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const plan = 'All Access Strength and Recovery Club';
const cases: [string, Record<string, unknown>][] = [
  ['membership', { visits: 11, period: 'month', planName: plan, priceCents: 4000 }],
  ['stamps', { reward: 'A complimentary signature drink and seasonal pastry' }],
  ['challenge', { days: 30, closedWeekdays: [1, 2, 3, 4, 5, 6] }],
  ['spin', { stamps: 12, line: 'Choose your favourite seasonal prize after your visit' }],
  ['points', {}],
  ['levels', {}],
  ['prepaid', { amountsCents: [2000, 5099, 10005, 99999], bonusPercent: 10 }],
  ['visit_pack', { packName: 'Full season strength and conditioning', visits: 20, validDays: 730 }],
  ['coupon', { offer: 'Twenty percent off your next full breakfast and drink', days: 365, smallPrint: 'Valid on weekdays when you order before midday' }],
];

test('long summaries cannot stretch the card editor or displace its Wallet preview', async ({ context, page }, info) => {
  test.setTimeout(120_000);
  await page.setViewportSize(info.project.name === 'desktop' ? {width:1191,height:794} :
    info.project.name === 'phone' ? {width:849,height:780} : {width:320,height:700});
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const bound = info.project.name === 'desktop' ? 210 : 150;
  for (const [kind,config] of cases) {
    const shop = await seedShop({ kind, config });
    await signIn(context, shop.api);
    await page.goto('/app/card/design');
    const settings = page.getByRole('group',{name:'Card settings'});
    const preview = page.locator('#card-editor-live-preview');
    await expect(settings.locator('[data-part=kind]')).toBeVisible();
    const geometry = () => settings.getByRole('button').evaluateAll(nodes=>nodes.map(node=>{
      const b=node.getBoundingClientRect();
      return { part: node.getAttribute('data-part'), height: Math.round(b.height), right: Math.round(b.right) };
    }));
    const baseline = await geometry();
    expect(baseline.length).toBeGreaterThan(4);
    expect(new Set(baseline.map(tile=>tile.height)).size, kind + ' equal row heights').toBe(1);
    for(const tile of baseline){
      expect(tile.height, kind + ' / ' + tile.part).toBeLessThanOrEqual(bound);
      expect(tile.right, kind + ' / ' + tile.part).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    const kindTile=settings.locator('[data-part=kind] strong');
    expect(await kindTile.evaluate(el=>Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight)))).toBe(1);
    expect(await kindTile.evaluate(el => el.scrollWidth <= el.clientWidth + 1), kind + ' title fits beside its icon').toBe(true);
    if(kind==='membership'){
      const visits=settings.locator('[data-part=visits]');
      await expect(visits.locator('strong')).toHaveText('11');
      await expect(visits).toHaveAttribute('aria-label',new RegExp(plan));
      await expect(visits.locator('.hp-allowance-caption')).toContainText('a month');
      expect(await visits.locator('.hp-allowance-name').evaluate(el => {
        const bottom = el.closest('button')!.getBoundingClientRect().bottom;
        return bottom - el.getBoundingClientRect().bottom >= 8;
      })).toBe(true);
    }
    for (const mode of ['Apple','Google']) {
      await preview.getByRole('button',{name:mode+' Wallet'}).click();
      const face=preview.locator('.studio-wallet-preview');
      await expect(face).toHaveAttribute('data-device', mode === 'Apple' ? 'apple' : 'android');
      expect(await geometry(), kind + ' / ' + mode).toEqual(baseline);
      const art=face.locator('[data-preview-artwork]');
      const vector=['stamps','spin','challenge','visit_pack'].includes(kind);
      await expect(art).toHaveCount(1);
      await expect(art).toHaveAttribute('data-preview-artwork',vector?'vector':'content');
      const [artBox, qr] = await Promise.all([art.boundingBox(),face.locator('.studio-scan-paper').boundingBox()]);
      const frame=await face.boundingBox(), stage=await preview.boundingBox();
      expect(artBox!.width, kind+' artwork spans the pass').toBeGreaterThan(frame!.width-7);
      expect(artBox!.height, kind+' compact artwork').toBeLessThanOrEqual(kind==='coupon'?175:145);
      if(!vector) {
        expect(await art.evaluate(el => Array.from(el.querySelectorAll('.programme-feature > *, .programme-points-meter > *')).every(node=>{
          const content=node.getBoundingClientRect(), panel=el.getBoundingClientRect();
          return content.top >= panel.top-.5 && content.bottom <= panel.bottom+.5 && content.left >= panel.left-.5 && content.right <= panel.right+.5;
        })),kind+' artwork retains long labels').toBe(true);
      }
      expect(qr!.width, kind+' QR remains readable').toBeGreaterThanOrEqual(90);
      if(vector) {
        expect(await art.evaluate(svg => Array.from(svg.querySelectorAll('[data-slot],[data-day]')).every(node=>{
          const shape=node.getBoundingClientRect(), canvas=svg.getBoundingClientRect();
          return shape.top >= canvas.top-.5 && shape.bottom <= canvas.bottom+.5 && shape.left >= canvas.left-.5 && shape.right <= canvas.right+.5;
        })),kind+' artwork retains every mark').toBe(true);
      }
      expect(frame && stage && frame.x >= stage.x-1 && frame.x+frame.width <= stage.x+stage.width+1).toBeTruthy();
      if(mode==='Google') {
        const screen=face.locator('.wallet-google-viewport');
        await expect.poll(()=>screen.evaluate(el=>el.scrollTop)).toBe(0);
        const header=screen.locator('.studio-pass-head');
        const [view, head] = await Promise.all([screen.boundingBox(),header.boundingBox()]);
        expect(view && head && head.y >= view.y-1 && head.y+head.height <= view.y+view.height+1).toBeTruthy();
        if(kind==='membership'){
          const moved=await screen.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop});
          expect(moved).toBeGreaterThan(0);
          await preview.getByRole('button',{name:'Apple Wallet'}).click();
          await preview.getByRole('button',{name:'Google Wallet'}).click();
          await expect.poll(()=>screen.evaluate(el=>el.scrollTop)).toBe(0);
        }
      }
    }
  }
});
