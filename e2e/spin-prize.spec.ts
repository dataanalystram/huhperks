import { expect,test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';
import { stubTurnstile } from './turnstile-stub';

test('Spin: publish four stamps, customer joins, counter reveals the server’s saved prize and history agrees', async ({page,context,browser}, info) => {
  test.setTimeout(55_000);
  const shop = await seedShop({welcomeStamp:false});
  await signIn(context,shop.api);
  await page.emulateMedia({reducedMotion: info.project.name === 'desktop' ? 'no-preference' : 'reduce'});
  await page.goto('/app/card/design/kind');
  await page.getByRole('button',{name:'Spin to win card',exact:true}).click();
  await page.getByRole('button',{name:'Use this card',exact:true}).click();
  await page.getByRole('slider',{name:'Stamps on a full card'}).press('Home');
  await page.getByRole('button',{name:'Next: Prizes'}).click();
  await page.getByLabel('Prize 1',{exact:true}).fill('Test espresso');
  await page.getByLabel('Prize 2',{exact:true}).fill('Test biscuit');
  await page.getByRole('button',{name:/Done: publish these settings/}).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);

  const guestContext = await stubTurnstile(await browser.newContext());
  try {
    const guest = await guestContext.newPage();
    await guest.goto('/j/'+shop.joinCode);
    await guest.getByLabel('First name').fill('Spin Client');
    await guest.getByRole('checkbox',{name:/may keep these details/}).check();
    const join = guest.waitForResponse(r=>r.request().method()==='POST' && r.url().includes('/api/public/join/'));
    await guest.getByRole('button',{name:'Get my card'}).click();
    const responseToJoin = await join;
    expect(responseToJoin.ok(), `Join returned HTTP ${responseToJoin.status()}`).toBe(true);
    const { card:memberCard } = await responseToJoin.json();
    expect(memberCard.stamps).toBe(0);
    await expect(guest).toHaveURL(/\/card#/);
    await guest.getByRole('button',{name:'Not now, show my card'}).click(); // card-section (join): "You're in" shows once first
    await guest.getByText('Prizes and chances', {exact:true}).click();
    await expect(guest.getByText('Test espresso', {exact:true})).toBeVisible();
    await expect(guest.getByText('72.7%', {exact:true})).toBeVisible();
    await expect(guest.getByText('18.2%', {exact:true})).toBeVisible();

    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Spin Client,/}).click();
    await expect(page.getByRole('heading', { name: 'Customer Wallet preview' })).toHaveCount(0);
    const addThree = page.getByRole('button',{name:'Give 3 stamps',exact:true});
    const addOne = page.getByRole('button',{name:'Give a stamp',exact:true});
    await addThree.click();
    await expect(page.getByText('1 to go',{exact:true}).first()).toBeVisible();
    await addOne.click();
    const draw = page.getByRole('button',{name:'Spin the wheel',exact:true});
    await expect(draw).toBeEnabled();
    await guest.reload();
    await expect(guest.getByRole('heading', { name:'Your spin is ready.', exact:true })).toBeVisible();
    let lostResult: { redemption: { id: string; rewardText: string } } | undefined;
    if (info.project.name === 'desktop') {
      // The server commits, but the first response never reaches the till.
      await page.route('**/redemptions', async route => {
        const response = await route.fetch();
        lostResult = await response.json();
        await route.abort('connectionreset');
      }, { times: 1 });
      await draw.click();
      await expect(page.getByText('Could not reach HuhPerks.', {exact:false})).toBeVisible();
      expect(lostResult?.redemption.id).toBeTruthy();
      await expect(draw).toBeEnabled();
    }
    const redeem = page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/redemptions'));
    await draw.click();
    const response = await redeem;
    expect(response.status()).toBe(201);
    if (lostResult) expect(response.headers()['idempotent-replayed']).toBe('true');
    const { redemption, member } = await response.json();
    expect(['Test espresso','Test biscuit','Your next visit free']).toContain(redemption.rewardText);
    expect(member.stamps).toBe(0);
    if (lostResult) expect(redemption).toMatchObject(lostResult.redemption);
    if (info.project.name === 'desktop') {
      // Preview and counter use the same exact sectors, not the rounded odds displayed next to prizes.
      const keys = ['Test espresso','Test biscuit','Your next visit free'];
      const weights = [8,2,1];
      const index = keys.indexOf(redemption.rewardText);
      const midpoint = (weights.slice(0,index).reduce((a,b)=>a+b,0) + weights[index]!/2)/11*360;
      await expect(page.locator('.hp-setup-wheel-rotor')).toHaveCSS('transition-duration','3s');
      const rotation = (await page.locator('.hp-setup-wheel-rotor').getAttribute('style'))?.match(/rotate\(([-.0-9]+)deg\)/);
      expect(Number(rotation?.[1])).toBeCloseTo(2160-midpoint, 2);
    }
    const result = page.getByRole('dialog',{name:redemption.rewardText,exact:true});
    await expect(result).toBeVisible();
    await result.getByRole('button',{name:'Done',exact:true}).click();
    await expect(draw).toHaveCount(0);
    await guest.reload();
    await expect(guest.getByRole('heading',{level:1})).toHaveText('4 to go.');

    const lookup = await shop.api.call('POST','/api/t/'+shop.tid+'/lookup',{code:memberCard.memberCode});
    await page.goto('/app/customers/'+lookup.member.id);
    await expect(page.getByText(redemption.rewardText,{exact:true})).toBeVisible();
  } finally { await guestContext.close(); }
});
