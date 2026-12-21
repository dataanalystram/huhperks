import { expect,test } from '@playwright/test';
import { seedShop,signIn } from './v2-seed';

test('Counter shows all five compact Challenge layouts from the actual check-in state', async ({page,context}) => {
  for (const layout of ['weeks','calendar','count','ring','stamps']) {
    const shop = await seedShop({kind:'challenge',config:{layout,days:30,reward:'A free bath',closedWeekdays:[],countAfterMinutes:0},
      design:{cardColor:'#151D3D',stampColor:'#1CD9EF',pattern:'ribbon',symbol:'dumbbell'},customers:[{name:'Ciara',visits:0}]});
    await signIn(context,shop.api);
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Ciara,/}).click();
    const card = page.getByRole('group',{name:'Their challenge'});
    const art = card.locator('svg.challenge-art');
    await expect(art).toHaveAttribute('data-challenge-layout',layout);
    await expect(art).toHaveAttribute('aria-label','Day 0 of 30');
    await expect(art.locator('[data-day]')).toHaveCount(30);
    if(layout==='weeks') await expect(art.locator('[data-weekday]')).toHaveCount(7);
    if(layout==='count') await expect(art.getByText('Day 0',{exact:true})).toBeVisible();
    await expect(card).toContainText('A free bath');
    const checkin=page.getByRole('button',{name:'Check in for today'});
    expect(await art.evaluate(svg => {const a=svg.getBoundingClientRect();return a.width/a.height})).toBeCloseTo(480/185,1);
    await checkin.click();
    await expect(card).toHaveAttribute('data-status','active');
    await expect(card).toContainText('1/30');
    await expect(art).toHaveAttribute('aria-label','Day 1 of 30');
    await expect(page.getByRole('button',{name:'Checked in today'})).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
  }
});
