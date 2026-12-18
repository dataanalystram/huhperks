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
  await expect(page).toHaveURL(/\/app\/card$/);

  const guestContext = await stubTurnstile(await browser.newContext());
  try {
    const guest = await guestContext.newPage();
    await guest.goto('/j/'+shop.joinCode);
    await guest.getByLabel('First name').fill('Spin Client');
    await guest.getByRole('checkbox',{name:/may keep these/}).check();
    const join = guest.waitForResponse(r=>r.request().method()==='POST' && r.url().includes('/api/public/join/'));
    await guest.getByRole('button',{name:'Get my card'}).click();
    const { card:memberCard } = await (await join).json();
    expect(memberCard.stamps).toBe(0);
    await expect(guest).toHaveURL(/\/card#/);

    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Spin Client,/}).click();
    const addThree = page.getByRole('button',{name:'Give 3 stamps',exact:true});
    const addOne = page.getByRole('button',{name:'Give a stamp',exact:true});
    await addThree.click();
    await expect(page.getByText('1 to go',{exact:true}).first()).toBeVisible();
    await addOne.click();
    const draw = page.getByRole('button',{name:'Spin the wheel',exact:true});
    await expect(draw).toBeEnabled();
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
    const result = page.getByRole('dialog',{name:redemption.rewardText,exact:true});
    await expect(result).toBeVisible();
    await result.getByRole('button',{name:'Done',exact:true}).click();
    await expect(draw).toHaveCount(0);
    await guest.reload();
    await expect(guest.getByRole('heading',{level:1})).not.toHaveText('Your reward is ready.');

    const lookup = await shop.api.call('POST','/api/t/'+shop.tid+'/lookup',{code:memberCard.memberCode});
    await page.goto('/app/customers/'+lookup.member.id);
    await expect(page.getByText(redemption.rewardText,{exact:true})).toBeVisible();
  } finally { await guestContext.close(); }
});

