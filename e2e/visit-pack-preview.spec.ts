import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

for (const days of [7, 730, null]) {
  const short = days === 7, count = short ? 2 : days === null ? 10 : 20;
  const validUntil = days === 7 ? '2026-04-03' : days === 730 ? '2028-03-26' : null;
  test(`Visit Pack ${count} visits, ${days} days: setup, both Wallets, depletion and expiry`, async ({page,context,browser}, info) => {
    if(info.project.name==='iphone') await page.setViewportSize({width:320,height:700});
    const shop=await seedShop({kind:'visit_pack',customers:[{name:'Pack Test',visits:0}]});
    const member=shop.members[0]!, currency=short?'EUR':'GBP', symbol=short?'€':'£';
    await shop.api.call('PUT',`/api/t/${shop.tid}/settings/money`,{value:{currency,timezone:'America/Los_Angeles'}});
    await page.clock.setFixedTime(new Date('2026-03-29T06:30:00Z'));
    const read=async()=> (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program.revision;
    const before=(await read()).id;
    const next=(label:string)=>page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await signIn(context,shop.api);
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Visit pack card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    await page.getByRole('button',{name:'More visits',exact:true}).click();
    await expect(page.getByRole('spinbutton',{name:'Visit count'})).toHaveValue('11');
    await expect(page.getByRole('textbox',{name:'Pack name',exact:true})).toHaveValue('11 visit pack');
    await page.getByRole('button',{name:'Fewer visits',exact:true}).click();
    if (days !== null) await page.getByRole('slider',{name:'Visits in a pack',exact:true}).press(short?'Home':'End');
    const name=page.getByRole('textbox',{name:'Pack name',exact:true});
    await name.fill(' ');
    await next('Price');
    await expect(page.getByRole('alert')).toContainText('Enter a pack name');
    await name.fill('Studio Classes');
    await next('Price');
    const price=page.getByRole('spinbutton',{name:`Price of the pack in ${currency}`,exact:true});
    await price.fill('30.001');
    await next('Time to use it');
    await expect(page.getByRole('alert')).toContainText('two decimal places');
    await price.fill('39.95');
    await expect(page.getByText(/a visit, for/)).toContainText(symbol);
    await next('Time to use it');
    const validity=page.getByRole('spinbutton',{name:'Or your own number of days',exact:true});
    const preview=page.getByRole('complementary',{name:'Live preview'});
    const phone=preview.locator('.studio-wallet-preview');
    for(const [preset,value,date] of [['3 months','90','2026-06-25'],['6 months','180','2026-09-23'],['A year','365','2027-03-27']]){
      await page.getByRole('button',{name:preset,exact:true}).click();
      await expect(validity).toHaveValue(value!);
      await expect(phone.locator('time')).toHaveAttribute('datetime',date!);
    }
    await page.getByRole('button',{name:'No end date',exact:true}).click();
    await expect(phone.locator('time')).toHaveCount(0);
    await expect(phone.getByText('No end date',{exact:true})).toBeAttached();
    if (days !== null) {
      await validity.fill(short?'6':'731');
      await next('Colours');
      await expect(page.getByRole('alert')).toContainText('7 to 730 days');
      await validity.fill(String(days));
    }
    await next('Colours');
    await page.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await page.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Stamp');
    await page.getByRole('radio',{name:'Name initials',exact:true}).click();
    await next('Name and logo');
    await page.getByRole('textbox',{name:/Card name/}).fill('Pack Lab');
    await next('Review');
    const review=page.locator('.hp-setup-review');
    await expect(review).toContainText(`Studio Classes · ${count} visits`);
    await expect(review).toContainText(symbol+'39.95');
    await page.getByRole('button',{name:'Change time to use it',exact:true}).click();
    await expect(validity).toHaveValue(days === null ? '' : String(days));
    await page.goBack();
    await page.reload();
    expect((await read()).id).toBe(before);
    await page.getByRole('button',{name:'Save design',exact:true}).click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await read()).toMatchObject({kind:'visit_pack',shopName:'E2E Milk Bar', cardName:'Pack Lab',config:{visits:count,validDays:days,packName:'Studio Classes',priceCents:3995}});
    const score=phone.locator('#programme-balance');
    const practice=page.getByRole('region',{name:'Practice'});
    const use=practice.getByRole('button',{name:'Use a visit',exact:true});
    const wallets=async (value:string, screenshot=false)=>{
      for(const wallet of ['Apple Wallet','Google Wallet']){
        const toggle=preview.getByRole('button',{name:wallet,exact:true});
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed','true');
        await expect(phone).toHaveAttribute('data-device',wallet.startsWith('Apple')?'apple':'android');
        await expect(score).toHaveText(value);
        const centered = await phone.evaluate(el => {
          const stage = el.closest('.hp-setup-card')!.getBoundingClientRect();
          const card = el.getBoundingClientRect();
          return Math.abs(card.x + card.width / 2 - stage.x - stage.width / 2) <= 1;
        });
        expect(centered, wallet + ' centered in the preview stage').toBe(true);
        await expect(phone.locator('.studio-pass-head')).toContainText('Pack Lab');
        await expect(phone.getByLabel('Sample checkout QR, not scannable')).toBeAttached();
        const pack=phone.getByText('Studio Classes',{exact:true});
        await pack.scrollIntoViewIfNeeded();
        await expect(pack).toBeInViewport();
        expect(await phone.locator('.stamp-panel [data-slot]').count()).toBe(count);
        expect(await phone.locator('.stamp-panel [data-state="reward"]').count()).toBe(0);
        if (validUntil) await expect(phone.locator('time')).toHaveAttribute('datetime', validUntil);
        else {
          await expect(phone.locator('time')).toHaveCount(0);
          await expect(phone.getByText('No end date',{exact:true})).toBeVisible();
        }
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        if(screenshot && info.project.name==='desktop') await phone.screenshot({path:info.outputPath(wallet+'.png')});
      }
    };
    await expect(score).toHaveText(count+'/'+count);
    if (validUntil) {
      await practice.getByRole('button',{name:'Jump to last valid day',exact:true}).click();
      // the practice line shows the date for people (ISO stays in the data)
      await expect(practice).toContainText(new Date(validUntil + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    } else await expect(practice.getByRole('button',{name:/jump to/i})).toHaveCount(0);
    await expect(use).toBeEnabled();
    await use.click();
    await wallets((count-1)+'/'+count,true);
    if(short){
      await use.click();
      await expect(use).toBeDisabled();
      await wallets('0/'+count);
    }
    await practice.getByRole('button',{name:'Start over',exact:true}).click();
    await expect(score).toHaveText(count+'/'+count);
    if (validUntil) {
      await practice.getByRole('button',{name:'Jump to expiry',exact:true}).click();
      await expect(use).toBeDisabled();
      await wallets('Expired');
    }
    await practice.getByRole('button',{name:'Start over',exact:true}).click();
    await wallets(count+'/'+count);
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/Pack Test, Visit pack preview/i}).click();
    await expect(page.getByText(/No Visit pack checkout actions are available/i)).toBeVisible();
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText(/Visit pack is design-only. Checkout actions are unavailable/i)).toBeVisible();
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest=await browser.newContext();
    try {
      const customer=await guest.newPage();
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Visit Pack test card.',{exact:false})).toBeVisible();
      await expect(customer.locator('#programme-balance')).toHaveText('Not issued');
      // the customer's real card never shows the prototype's sample QR (8a00ef6: customerProgrammePhone hideSampleQr); design-only kinds have no real checkout code either
      await expect(customer.getByLabel('Sample checkout QR, not scannable')).toHaveCount(0);
      await expect(customer.getByRole('button',{name:/save to wallet/i})).toHaveCount(0);
      await expect(new Api().call('POST','/api/public/card/save',{cardToken:member.token})).rejects.toThrow('409');
    } finally { await guest.close(); }
  });
}
