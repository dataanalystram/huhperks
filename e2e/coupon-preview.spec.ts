import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

for (const days of [1,45,null]){
  const dated=days!==null;
  const validity=days===null?'No end date':days===1?'1 day':`${days} days`;
  test(`Coupon ${validity}: setup, both previews, terms and one use`, async ({page,context,browser}, info) => {
    if(info.project.name==='iphone') await page.setViewportSize({width:320,height:700});
    const terms=dated?'One per customer. Excludes gift cards.':'';
    const shop=await seedShop({kind:'coupon',welcomeStamp:true,customers:[{name:'Coupon Test',visits:0}]});
    await shop.api.call('PUT',`/api/t/${shop.tid}/settings/money`,{value:{timezone:'America/Los_Angeles'}});
    await page.clock.setFixedTime(new Date('2026-03-29T06:30:00Z'));
    const expectedDate=days===1?'2026-03-28':days===45?'2026-05-11':null;
    const member=shop.members[0]!;
    const read=async()=> (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program.revision;
    const before=(await read()).id;
    const next=(label:string)=>page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await signIn(context,shop.api);
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Coupon card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    const offerInput=page.getByRole('textbox',{name:'Or write your own',exact:true});
    const templates=page.getByRole('group',{name:'Offer',exact:true}).getByRole('button');
    await expect(templates).toHaveCount(3);
    await templates.nth(1).click();
    await expect(page.locator('.programme-offer-text')).toHaveText('A free coffee');
    await templates.nth(2).click();
    await expect(page.locator('.programme-offer-text')).toHaveText('Bring a friend for free');
    const chosen=templates.first();
    await chosen.click();
    await expect(chosen).toHaveAttribute('aria-pressed','true');
    const offer=dated?'20% off any pastry before noon':(await chosen.textContent())!.trim();
    if(dated){
      await offerInput.fill(' ');
      await next('Time to use it');
      await expect(page.getByRole('alert')).toContainText('Enter an offer');
      await offerInput.fill(offer);
    }
    await next('Time to use it');
    const expiry=page.getByRole('spinbutton',{name:'Or your own number of days',exact:true});
    for(const [label,value,date] of [['7 days','7','2026-04-03'],['14 days','14','2026-04-10'],['30 days','30','2026-04-26'],['60 days','60','2026-05-26'],['3 months','90','2026-06-25']]){
      await page.getByRole('button',{name:label,exact:true}).click();
      await expect(expiry).toHaveValue(value!);
      await expect(page.locator('#programme-card-note time')).toHaveAttribute('datetime',date!);
    }
    if(dated){
      await expiry.fill('730.1');
      await next('Small print');
      await expect(page.getByRole('alert')).toContainText('1 to 730 days');
      await expiry.fill(String(days));
    }else{
      await page.getByRole('button',{name:'No end date',exact:true}).click();
      await expect(expiry).toHaveValue('');
    }
    await next('Small print');
    const print=page.getByRole('textbox',{name:/Small print \(optional\)/});
    if(dated){
      await print.fill('<sample>');
      await next('Colours');
      await expect(page.getByRole('alert')).toContainText('without angle brackets');
    }
    await print.fill(terms);
    await next('Colours');
    await page.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await page.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Name and logo');
    await page.getByRole('textbox',{name:/Card name/}).fill('Coupon Lab');
    await next('Review');
    const review=page.locator('.hp-setup-review');
    await expect(review).toContainText(offer);
    await expect(review).toContainText(validity);
    await expect(review).toContainText(terms||'None');
    await page.getByRole('button',{name:'Change small print',exact:true}).click();
    await expect(print).toHaveValue(terms);
    await page.goBack();
    await page.reload();
    expect((await read()).id).toBe(before);
    await page.getByRole('button',{name:'Save design',exact:true}).click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await read()).toMatchObject({kind:'coupon',shopName:'E2E Milk Bar', cardName:'Coupon Lab',config:{offer,days,smallPrint:terms}});
    const preview=page.getByRole('complementary',{name:'Live preview'});
    const phone=preview.locator('.studio-wallet-preview');
    const practice=page.getByRole('region',{name:'Practice'});
    const use=practice.getByRole('button',{name:'Use the coupon',exact:true});
    const check=async (status:string, openTerms=false)=>{
      for(const wallet of ['Apple Wallet','Google Wallet']){
        const toggle=preview.getByRole('button',{name:wallet,exact:true});
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed','true');
        await expect(phone).toHaveAttribute('data-device',wallet.startsWith('Apple')?'apple':'android');
        await expect(phone.locator('#programme-balance')).toHaveText(status);
        await expect(phone.locator('.studio-pass-head')).toContainText('Coupon Lab');
        await expect(phone.getByLabel('Sample checkout QR, not scannable')).toBeAttached();
        const text=phone.locator('.programme-offer-text');
        await expect(text).toHaveText(offer);
        await expect(phone.locator('#programme-card-note')).toContainText(offer);
        await text.scrollIntoViewIfNeeded();
        await expect(text).toBeInViewport();
        if(expectedDate) {
          const until=phone.locator('#programme-card-note time');
          await expect(until).toHaveAttribute('datetime',expectedDate);
          await expect(phone.locator('.programme-coupon-hint')).toContainText(await until.innerText());
        } else {
          await expect(phone.locator('#programme-card-note time')).toHaveCount(0);
          await expect(phone.locator('.programme-coupon-hint')).toHaveText('No end date');
        }
        const smallPrint=phone.locator('summary').filter({hasText:'Small print'});
        if(!dated) await expect(smallPrint).toHaveCount(0);
        else if(openTerms){
          await smallPrint.click();
          const termsText=phone.getByText(terms,{exact:true});
          await termsText.scrollIntoViewIfNeeded();
          await expect(termsText).toBeInViewport();
        }
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        if(openTerms && info.project.name==='desktop') await phone.screenshot({path:info.outputPath(wallet + '.png')});
      }
    };
    await check('Ready',true);
    if(dated){
      const last=practice.getByRole('button',{name:'Jump to last valid day',exact:true});
      if(days===1) await expect(last).toBeDisabled();
      else await last.click();
      await expect(use).toBeEnabled();
    }else await expect(practice.getByRole('button',{name:'Jump to expiry',exact:true})).toHaveCount(0);
    await use.click();
    await expect(use).toBeDisabled();
    await check('Redeemed');
    await practice.getByRole('button',{name:'Start over',exact:true}).click();
    if(dated){
      await practice.getByRole('button',{name:'Jump to expiry',exact:true}).click();
      await expect(use).toBeDisabled();
      await check('Expired');
      await practice.getByRole('button',{name:'Start over',exact:true}).click();
    }
    await check('Ready');
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/Coupon Test, Coupon preview/}).click();
    await expect(page.getByText('No Coupon checkout actions are available in this preview.')).toBeVisible();
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText('Coupon is design-only. Checkout actions are unavailable.')).toBeVisible();
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest=await browser.newContext();
    try{
      const customer=await guest.newPage();
      await customer.goto(new URL('/j/'+shop.joinCode,page.url()).href);
      await expect(customer.getByRole('heading',{name:'Try the Coupon preview'})).toBeVisible();
      await expect(customer.locator('.join-welcome-badge')).toHaveCount(0);
      await customer.getByRole('button',{name:'Open coupon preview',exact:true}).click();
      await expect(customer).toHaveURL(/\/card#/);
      const newcomerToken=new URL(customer.url()).hash.slice(1);
      const newcomer=await new Api().call('POST','/api/public/card',{cardToken:newcomerToken});
      expect(newcomer.card.stamps).toBe(0);
      expect(newcomer.card.wallet.mode).toBe('off');
      await expect(customer.locator('#programme-balance')).toHaveText('Not issued');
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Coupon test card.',{exact:false})).toBeVisible();
      await expect(customer.locator('#programme-balance')).toHaveText('Not issued');
      await expect(customer.locator('#programme-card-note time')).toHaveCount(0);
      // the customer's real card never shows the prototype's sample QR (8a00ef6: customerProgrammePhone hideSampleQr); design-only kinds have no real checkout code either
      await expect(customer.getByLabel('Sample checkout QR, not scannable')).toHaveCount(0);
      await expect(customer.getByRole('button',{name:/save to wallet/i})).toHaveCount(0);
      await expect(new Api().call('POST','/api/public/card/save',{cardToken:member.token})).rejects.toThrow('409');
    } finally { await guest.close(); }
  });
}
