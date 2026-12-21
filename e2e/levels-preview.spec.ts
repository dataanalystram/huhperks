import {expect, test} from '@playwright/test';
import {Api, seedShop, signIn} from './v2-seed';

for (const size of [2,5]) {
  test(`Levels: ${size} tiers, preview promotions, save/reload and safe checkout`, async ({page,context,browser}, info) => {
    test.setTimeout(60_000);
    page.setDefaultTimeout(7500);
    if(info.project.name==='iphone') await page.setViewportSize({width:320,height:700});
    const shop=await seedShop({kind:'levels',customers:[{name:'Member Test',visits:0}]});
    await signIn(context,shop.api);
    const member=shop.members[0]!;
    const read=async()=> (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program.revision;
    const before=(await read()).id;
    const preview=page.getByRole('complementary',{name:'Live preview'});
    const form=page.locator('.hp-setup-form');
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Levels card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    await expect(form.getByRole('heading')).toHaveText('Which levels, and what does each one get?');
    if(size===2) {
      await form.getByRole('button',{name:'Remove Gold',exact:true}).click();
      await expect(form.getByRole('button',{name:'Remove Silver',exact:true})).toBeDisabled();
    } else {
      await form.getByRole('button',{name:'Add a level'}).click();
      await expect(form.getByLabel('Level 4 name')).toHaveValue('Platinum');
      await expect(form.getByLabel('Visits for Platinum')).toHaveValue('25');
      await form.getByRole('button',{name:'Add a level'}).click();
      await expect(form.getByLabel('Level 5 name')).toHaveValue('Diamond');
      await expect(form.getByRole('button',{name:'Add a level'})).toBeDisabled();
    }
    const names=['Starter','Regular','Local','Neighbour','Top tier'];
    const levels=[];
    for(let i=0;i<size;i++){
      await form.getByLabel('Level '+(i+1)+' name',{exact:true}).fill(names[i]!);
      if(i) await form.getByLabel('Visits for '+names[i],{exact:true}).fill(String(i));
      const perk=i===1?'Free sample upgrade':null;
      await form.getByLabel('Perk for '+names[i],{exact:true}).fill(perk??'');
      levels.push({name:names[i],after:i,perk});
    }
    if(size===5){
      await form.getByLabel('Visits for Local').fill('1');
      await expect(form.getByText('Each level needs more visits than the one before.')).toBeVisible();
      await page.getByRole('button',{name:'Next: Colours',exact:true}).click();
      await expect(page.getByRole('alert')).toContainText('higher than the previous level');
      await expect(page).toHaveURL(/\/levels\/levels$/);
      await page.getByRole('button',{name:/Done: save design/}).click();
      await expect(page.getByRole('alert')).toContainText('higher than the previous level');
      expect((await read()).id).toBe(before);
      await form.getByLabel('Visits for Local').fill('2');
    }
    for(const wallet of ['Apple Wallet','Google Wallet']){
      await preview.getByRole('button',{name:wallet}).click();
      await expect(preview.locator('#programme-balance')).toHaveText(names[Math.min(3,size-1)]!);
      const samples = form.getByRole('group',{name:'Preview a level'});
      await samples.getByRole('button',{name:'Starter',exact:true}).click();
      await expect(preview.locator('#programme-balance')).toHaveText('Starter');
      await expect(preview.locator('.programme-ledger > em')).toHaveText('1 more visit to Regular');
      await samples.getByRole('button',{name:names[size-1],exact:true}).click();
      await expect(preview.locator('#programme-balance')).toHaveText(names[size-1]!);
      await expect(preview.locator('.programme-ledger > em')).toHaveText('Top level reached');
      await samples.getByRole('button',{name:'Sample visits',exact:true}).click();
    }
    const next=(label:string)=>page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await next('Colours');
    await form.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await form.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Name and logo');
    await form.getByRole('textbox',{name:/Card name/}).fill('Levels Lab');
    await next('Review');
    await page.reload();
    await expect(preview.locator('#programme-balance')).toHaveText('Starter');
    await expect(preview).toContainText('1 to Regular');
    const save=page.getByRole('button',{name:'Save design',exact:true});
    await save.click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await read()).toMatchObject({kind:'levels',shopName:'E2E Milk Bar', cardName:'Levels Lab',config:{levels}});

    for(let i=1;i<size;i++){
      await page.getByRole('button',{name:'Add a visit',exact:true}).click();
      await expect(preview.locator('#programme-balance')).toHaveText(names[i]!);
      if(i===1) await expect(preview).toContainText('Free sample upgrade');
    }
    await expect(preview).toContainText('Top level');
    await preview.getByRole('button',{name:'Apple Wallet'}).click();
    await expect(preview.locator('#programme-balance')).toHaveText(names[size-1]!);
    await page.getByRole('button',{name:'Start over',exact:true}).click();
    await expect(preview.locator('#programme-balance')).toHaveText('Starter');
    expect(await preview.evaluate(el=>el.ownerDocument.documentElement.scrollWidth-el.ownerDocument.defaultView!.innerWidth)).toBeLessThanOrEqual(1);

    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Member Test, Levels preview/}).click();
    await expect(page.getByText('No Levels checkout actions are available in this preview.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Give a stamp',exact:true})).toHaveCount(0);
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText('Levels is design-only. Checkout actions are unavailable.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Give a stamp',exact:true})).toHaveCount(0);
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest=await browser.newContext();
    try{
      const customer=await guest.newPage();
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Levels test card. It does not record visits, activate perks or save to Wallet.')).toBeVisible();
      await expect(customer.locator('#programme-balance')).toHaveText('Starter');
      await expect(customer.locator('[data-preview-artwork]')).toHaveCount(0);
      await expect(customer.getByRole('button',{name:/Save to simulated wallet/})).toHaveCount(0);
      await expect(new Api().call('POST','/api/public/card/save',{cardToken:member.token})).rejects.toThrow('409');
    } finally {await guest.close();}
  });
}
