import {expect, test} from '@playwright/test';
import {Api, seedShop, signIn} from './v2-seed';

for (const size of [1,4]) {
  test(`Prepaid: ${size} amounts, saved cents, sample balance and no live or Wallet writes`, async ({page,context,browser}, info) => {
    test.setTimeout(60_000);
    page.setDefaultTimeout(7500);
    if(info.project.name==='iphone') await page.setViewportSize({width:320,height:700});
    const shop=await seedShop({kind:'prepaid',customers:[{name:'Prepaid Test',visits:0}]});
    const member=shop.members[0]!;
    const many=size===4;
    const currency=many?'GBP':'EUR';
    const symbol=many?'£':'€';
    if(many) await shop.api.call('PUT',`/api/t/${shop.tid}/settings/money`,{value:{currency}});
    await signIn(context,shop.api);
    const read=async()=> (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program.revision;
    const before=(await read()).id;
    const view=page.getByRole('complementary',{name:'Live preview'});
    const form=page.locator('.hp-setup-form');
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Prepaid card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    const amount=(n:number)=>form.getByRole('spinbutton',{name:`Amount ${n} in ${currency}`,exact:true});
    await expect(form.getByRole('spinbutton')).toHaveCount(4);
    await amount(1).fill('20.05');
    await amount(2).fill('');
    // Clearing the middle field must not move or overwrite amount 3.
    await expect(amount(3)).toHaveValue('100');
    if(many){
      await amount(4).fill('25.05');
      await amount(2).fill('20.05');
      await expect(form.getByText('Use a different amount for each top-up option.')).toBeVisible();
      await page.getByRole('button',{name:'Next: Extra credit',exact:true}).click();
      await expect(page).toHaveURL(/\/prepaid\/topups$/);
      await expect(page.getByRole('alert')).toContainText('different amount');
      await page.getByRole('button',{name:/Done: save design/}).click();
      await expect(page.getByRole('alert')).toContainText('different amount');
      expect((await read()).id).toBe(before);
      await amount(2).fill('50');
    }else{
      await amount(3).fill('');
      await amount(1).fill('0.50');
      await expect(form.getByText(/Use amounts from 1 to 10,000/)).toBeVisible();
      await amount(1).fill('20.05');
    }
    const next=(label:string)=>page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await next('Extra credit');
    const extra = form.getByRole('spinbutton',{name:'Extra credit, in percent',exact:true});
    await extra.fill('3');
    await next('Colours');
    await expect(page.getByRole('alert')).toContainText('steps of 5%');
    await extra.fill('10');
    await form.getByRole('button',{name:'More extra credit',exact:true}).click();
    await expect(extra).toHaveValue('15');
    await form.getByRole('button',{name:'Less extra credit',exact:true}).click();
    await expect(extra).toHaveValue('10');
    await form.getByRole('slider',{name:'Extra credit',exact:true}).press(many?'End':'Home');
    await expect(extra).toHaveValue(many?'30':'0');
    await expect(form.getByText(many?'Example: £100.00 paid gives £130.00 in sample credit.':'Example: €20.05 paid gives €20.05 in sample credit.')).toBeVisible();
    await expect(view.locator('#programme-balance')).toHaveText(many?'£130.00':'€20.05');
    await next('Colours');
    await form.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await form.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Name and logo');
    await form.getByRole('textbox',{name:/Card name/}).fill('Prepaid Lab');
    await next('Review');
    const review=page.locator('.hp-setup-review');
    await expect(review).toContainText(many?'£20.05 · £50 · £100 · £25.05':'€20.05');
    await expect(review).toContainText(many?'30% extra':'0% extra');
    await page.getByRole('button',{name:'Change top-ups',exact:true}).click();
    await expect(amount(many?4:1)).toHaveValue(many?'25.05':'20.05');
    await page.goBack();
    await page.reload();
    await expect(view.locator('#programme-balance')).toHaveText(symbol+'0.00');
    expect((await read()).id).toBe(before);
    await page.getByRole('button',{name:'Save design',exact:true}).click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await read()).toMatchObject({kind:'prepaid',shopName:'E2E Milk Bar', cardName:'Prepaid Lab',config:{
      amountsCents:many?[2005,5000,10000,2505]:[2005],bonusPercent:many?30:0,
    }});
    const pay=page.getByRole('button',{name:'Sample spend '+symbol+'5.00',exact:true});
    await expect(pay).toBeDisabled();
    await page.getByRole('button',{name:'Sample top-up '+symbol+(many?'25.05':'20.05'),exact:true}).click();
    await expect(view.locator('#programme-balance')).toHaveText(symbol+(many?'32.57':'20.05'));
    await pay.click();
    for(const wallet of ['Apple Wallet','Google Wallet']){
      await view.getByRole('button',{name:wallet}).click();
      const phone = view.locator('.studio-wallet-preview');
      await expect(phone).toHaveAttribute('data-device',wallet === 'Apple Wallet' ? 'apple' : 'android');
      await expect(phone.locator('#programme-balance')).toHaveText(symbol+(many?'27.57':'15.05'));
      await expect(phone.locator('.studio-pass-head')).toContainText('Prepaid Lab');
      await expect(phone.locator('.studio-pass-head')).toBeInViewport();
      if (wallet === 'Google Wallet') {
        const googleScroll = phone.getByRole('region',{name:'Google Wallet preview, scroll for card details'});
        await googleScroll.focus();
        await googleScroll.press('End');
        await expect(phone.getByText('With your balance',{exact:true})).toBeInViewport();
        await googleScroll.press('Home');
        await expect(phone.locator('.studio-pass-head')).toBeInViewport();
      }
      await expect(phone.locator('.programme-art-strip')).toBeAttached();
      await expect(phone.locator('.programme-ledger > em')).toHaveText(many?'Top up at the counter and get 30% extra':'Top up at the counter');
      const strip = (await phone.locator('.programme-art-strip').boundingBox())!;
      const qr = (await phone.locator('.studio-scan-paper').boundingBox())!;
      expect(strip.height).toBeLessThanOrEqual(129);
      expect(qr.width).toBeGreaterThanOrEqual(100);
      expect(Math.abs(qr.width-qr.height)).toBeLessThanOrEqual(1);
      await expect(phone.getByText('Sample checkout QR, not scannable')).toHaveCount(0);
      await expect(phone.getByLabel('Sample checkout QR, not scannable')).toBeAttached();
      await expect(phone).toContainText('SAMPLE · NOT SCANNABLE');
      await expect(phone.getByText(many?'30% extra':'No extra credit',{exact:true})).toBeAttached();
      await expect(view.getByRole('button',{name:wallet})).toHaveAttribute('aria-pressed','true');
      const spendDetail=phone.getByText('With your balance',{exact:true});
      await spendDetail.scrollIntoViewIfNeeded();
      await expect(spendDetail).toBeInViewport();
      await expect(spendDetail).toBeVisible();
      expect(await view.evaluate(el=>el.ownerDocument.documentElement.scrollWidth-el.ownerDocument.defaultView!.innerWidth)).toBeLessThanOrEqual(1);
      if(info.project.name==='desktop') await phone.screenshot({path:info.outputPath(wallet + '.png')});
    }
    await page.getByRole('button',{name:'Start over',exact:true}).click();
    await expect(pay).toBeDisabled();
    await expect(view.locator('#programme-balance')).toHaveText(symbol+'0.00');

    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Prepaid Test, Prepaid preview/}).click();
    await expect(page.getByText('No Prepaid checkout actions are available in this preview.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Give a stamp',exact:true})).toHaveCount(0);
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText('Prepaid is design-only. Checkout actions are unavailable.')).toBeVisible();
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest=await browser.newContext();
    try{
      const customer=await guest.newPage();
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Prepaid test card. It cannot take payments, load credit, spend or save to Wallet.')).toBeVisible();
      await expect(customer.locator('#programme-balance')).toHaveText(symbol+'0.00');
      await expect(customer.getByRole('button',{name:/Save to simulated wallet/})).toHaveCount(0);
      await expect(new Api().call('POST','/api/public/card/save',{cardToken:member.token})).rejects.toThrow('409');
    } finally {await guest.close();}
  });
}
