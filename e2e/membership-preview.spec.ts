import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

for (const period of ['week','month'] as const) {
  test(`Membership ${period}: setup, both previews, review, persistence and isolated practice`, async ({page,context,browser}, info) => {
    if (info.project.name === 'iphone') await page.setViewportSize({width:320,height:700});
    const shop = await seedShop({kind:'membership',customers:[{name:'Member Test',visits:0}]});
    const member = shop.members[0]!;
    const weekly = period === 'week', currency = weekly ? 'GBP' : 'EUR', symbol = weekly ? '£' : '€';
    const visits = weekly ? 1 : 30;
    await shop.api.call('PUT',`/api/t/${shop.tid}/settings/money`,{value:{currency,timezone:'America/Los_Angeles'}});
    await page.clock.setFixedTime(new Date('2026-02-01T06:30:00Z'));
    const date1 = weekly ? '2026-02-07' : '2026-02-28';
    const date2 = weekly ? '2026-02-14' : '2026-03-31';
    const date3 = weekly ? '2026-02-21' : '2026-04-30';
    const read = async () => (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program.revision;
    const before = (await read()).id;
    await signIn(context,shop.api);
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Membership card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    const next = (label:string) => page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await page.getByRole('button',{name:weekly?'Every week':'Every month',exact:true}).click();
    const plan = page.getByRole('textbox',{name:'Plan name',exact:true});
    const defaultPlan = weekly ? 'Weekly membership' : 'Monthly membership';
    const title = page.locator('.programme-ledger[data-feature="membership"] > small');
    const customPlan = weekly ? 'Studio Pass' : 'All Access Strength and Recovery Club';
    await expect(plan).toHaveValue(defaultPlan);
    for (const wallet of ['Apple Wallet','Google Wallet']) {
      await page.getByRole('button',{name:wallet,exact:true}).click();
      await expect(title).toHaveText(defaultPlan);
    }
    await plan.fill(' ');
    await next('Price');
    await expect(page.getByRole('alert')).toContainText('Enter a plan name');
    await plan.fill(customPlan);
    await expect(title).toHaveText(customPlan);
    await page.getByRole('button',{name:weekly?'Every month':'Every week',exact:true}).click();
    await expect(plan).toHaveValue(customPlan);
    await expect(title).toHaveText(customPlan);
    await page.getByRole('button',{name:weekly?'Every week':'Every month',exact:true}).click();
    await expect(title).toHaveText(customPlan);
    const count = page.getByRole('spinbutton',{name:'Visit count',exact:true});
    await count.fill('31');
    await next('Price');
    await expect(page.getByRole('alert')).toContainText('1 to 30 visits');
    await count.fill('8');
    await page.getByRole('button',{name:'More visits',exact:true}).click();
    await expect(count).toHaveValue('9');
    await page.getByRole('button',{name:'Fewer visits',exact:true}).click();
    await expect(count).toHaveValue('8');
    await expect(page.locator('#programme-balance')).toHaveText('5');
    await expect(page.locator('#programme-card-note time')).toHaveAttribute('datetime',date1);
    await page.getByRole('slider',{name:'Visits a '+period,exact:true}).press(weekly?'Home':'End');
    await next('Price');
    const price = page.getByRole('spinbutton',{name:`Price a ${period} in ${currency}`});
    await price.fill('20.005');
    await next('Colours');
    await expect(page.getByRole('alert')).toContainText('two decimal places');
    await price.fill('29.95');
    await expect(page.getByText(`That is ${symbol}${weekly?'29.95':'1.00'} a visit`,{exact:false})).toBeVisible();
    await next('Colours');
    await page.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await page.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Name and logo');
    await page.getByRole('textbox',{name:/Card name/}).fill('Membership Lab');
    await next('Review');
    const review = page.locator('.hp-setup-review');
    await expect(review).toContainText(`${visits} a ${period} · ${customPlan}`);
    await expect(review).toContainText(`${symbol}29.95 a ${period}`);
    await page.getByRole('button',{name:'Change price',exact:true}).click();
    await expect(price).toHaveValue('29.95');
    await next('Colours');
    await page.goBack();
    await page.goBack();
    await page.reload();
    const practice = page.getByRole('region',{name:'Practice'});
    const preview = page.getByRole('complementary',{name:'Live preview'});
    const phone = preview.locator('.studio-wallet-preview');
    const value = phone.locator('#programme-balance');
    await expect(value).toHaveText(String(visits));
    expect((await read()).id).toBe(before);
    await page.getByRole('button',{name:'Save design',exact:true}).click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await read()).toMatchObject({kind:'membership',shopName:'E2E Milk Bar', cardName:'Membership Lab',config:{visits,period,planName:customPlan,priceCents:2995}});
    const use = practice.getByRole('button',{name:'Use a visit',exact:true});
    await use.click();
    for (const wallet of ['Apple Wallet','Google Wallet']) {
      const toggle = preview.getByRole('button',{name:wallet});
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed','true');
      await expect(phone).toHaveAttribute('data-device',wallet.startsWith('Apple')?'apple':'android');
      await expect(value).toHaveText(String(visits-1));
      await expect(phone.locator('.studio-pass-head')).toContainText('Membership Lab');
      const planDetail = phone.locator('#programme-card-note').getByText(customPlan,{exact:true});
      await expect(title).toHaveText(customPlan);
      expect(await title.evaluate(el=>el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await planDetail.scrollIntoViewIfNeeded();
      await expect(planDetail).toBeInViewport();
      await expect(phone.locator('time')).toHaveAttribute('datetime',date1);
      const strip=(await phone.locator('.programme-art-strip').boundingBox())!;
      const qr=(await phone.locator('.studio-scan-paper').boundingBox())!;
      expect(strip.height).toBeLessThanOrEqual(142);
      expect(qr.width).toBeGreaterThanOrEqual(100);
      expect(Math.abs(qr.width-qr.height)).toBeLessThanOrEqual(1);
      expect(await phone.evaluate(el=>{
        const stage=el.closest('.hp-setup-card')!.getBoundingClientRect(); const card=el.getBoundingClientRect();
        return Math.abs(card.x+card.width/2-stage.x-stage.width/2)<=1;
      })).toBe(true);
      await expect(phone.getByLabel('Sample checkout QR, not scannable')).toBeAttached();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      if(info.project.name==='desktop') await phone.screenshot({path:info.outputPath(wallet + '.png')});
    }
    const early = practice.getByRole('button',{name:'Renew early',exact:true});
    if (weekly) {
      await expect(use).toBeDisabled();
      await expect(early).toBeDisabled();
      await practice.getByRole('button',{name:'Start over',exact:true}).click();
    }
    await early.click();
    await expect(value).toHaveText(String(weekly ? 2 : 59));
    await expect(phone.locator('time')).toHaveAttribute('datetime',date2);
    await expect(practice).toContainText('carried over');
    await use.click();
    await expect(value).toHaveText(String(weekly ? 1 : 58));
    await practice.getByRole('button',{name:'Next '+period,exact:true}).click();
    await expect(value).toHaveText(String(visits));
    await expect(phone.locator('time')).toHaveAttribute('datetime',date3);
    await practice.getByRole('button',{name:'Start over',exact:true}).click();
    for (const wallet of ['Apple Wallet','Google Wallet']) {
      await preview.getByRole('button',{name:wallet}).click();
      await expect(value).toHaveText(String(visits));
      await expect(phone.locator('time')).toHaveAttribute('datetime',date1);
      const strip=(await phone.locator('.programme-art-strip').boundingBox())!;
      const qr=(await phone.locator('.studio-scan-paper').boundingBox())!;
      expect(strip.height).toBeLessThanOrEqual(142);
      expect(qr.width).toBeGreaterThanOrEqual(100);
      expect(Math.abs(qr.width-qr.height)).toBeLessThanOrEqual(1);
    }
    await page.reload();
    await expect(value).toHaveText(String(visits));
    await expect(title).toHaveText(customPlan);
    await page.goto('/app/card/design/kind');
    await expect(page.locator('button.studio-kind-pass[data-position="0"] .kind-points-kicker')).toHaveText(customPlan);
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/Member Test, Membership preview/}).click();
    await expect(page.getByText('No Membership checkout actions are available in this preview.')).toBeVisible();
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText('Membership is design-only. Checkout actions are unavailable.')).toBeVisible();
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest = await browser.newContext();
    try {
      const customer = await guest.newPage();
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Membership test card.',{exact:false})).toBeVisible();
      await expect(customer.locator('#programme-balance')).toHaveText('Not started');
      await expect(customer.locator('#programme-card-note time')).toHaveCount(0);
      // the customer's real card never shows the prototype's sample QR (8a00ef6: customerProgrammePhone hideSampleQr); design-only kinds have no real checkout code either
      await expect(customer.getByLabel('Sample checkout QR, not scannable')).toHaveCount(0);
      await expect(customer.getByLabel('Your card code, show it at the counter')).toHaveCount(0);
      await expect(customer.getByRole('button',{name:/save to wallet/i})).toHaveCount(0);
      await expect(new Api().call('POST','/api/public/card/save',{cardToken:member.token})).rejects.toThrow('409');
    } finally { await guest.close(); }
  });
}
