import { expect,test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

for (const mode of ['visit', 'spend'] as const) {
  test('Points ' + mode + ': preview, save, reload, rehearse and keep checkout disabled', async ({ context,page,browser }, info) => {
    test.setTimeout(55_000);
    page.setDefaultTimeout(7500);
    if (info.project.name === 'iphone') await page.setViewportSize({width:320,height:700});
    const shop = await seedShop({kind:'points',customers:[{name:'Points Test Member',visits:0}]});
    await signIn(context,shop.api);
    const member = shop.members[0]!;
    const visit = mode === 'visit';
    const getProgram = async () => (await shop.api.call('GET',`/api/t/${shop.tid}/program`)).program;
    const before = (await getProgram()).revision.id;
    await page.goto('/app/card/design/kind');
    await page.getByRole('button',{name:'Points card',exact:true}).click();
    await page.getByRole('button',{name:'Keep this card',exact:true}).click();
    const form = page.locator('.hp-setup-form');
    const view = page.getByRole('complementary',{name:'Live preview'});
    const next = (label: string) => page.getByRole('button',{name:'Next: '+label,exact:true}).click();
    await view.getByRole('button',{name:'Google Wallet'}).click();
    if (info.project.name === 'desktop') {
      await expect.poll(() => view.locator('.programme-points-meter').evaluate(el => {
        const meter = el.getBoundingClientRect();
        const screen = el.closest('.wallet-google-viewport')!.getBoundingClientRect();
        const qr = el.closest('.studio-pass')!.querySelector('.studio-scan-paper')!.getBoundingClientRect();
        return meter.top >= screen.top && meter.bottom <= screen.bottom && qr.width >= 90;
      })).toBe(true);
    }
    if (visit) await form.getByRole('button',{name:'The same every visit'}).click();
    const rate = form.getByRole('slider').first();
    const rateInput = form.getByRole('spinbutton',{name:visit?'Points per visit':'Points per unit of spend'});
    await rateInput.fill(visit ? '51' : '21');
    await next('Rewards');
    await expect(page.getByRole('alert')).toHaveText(visit ? /1 to 50 points/ : /1 to 20 points/);
    await rate.press('Home');
    await expect(rateInput).toHaveValue('1');
    if (!visit) {
      await form.getByRole('button',{name:'More points per purchase'}).click();
      await rate.press('ArrowRight');
    }
    await expect(rateInput).toHaveValue(visit ? '1' : '3');
    await next('Rewards');
    await form.getByLabel('Reward 1',{exact:true}).fill('Test coffee');
    await form.getByLabel('Points for reward 1',{exact:true}).fill(visit ? '2' : '15');
    await expect(form.getByText(visit ? 'After 2 visits' : /After .*5 spent/)).toBeVisible();
    await form.getByLabel('Reward 2',{exact:true}).fill('Test lunch');
    await form.getByLabel('Points for reward 2',{exact:true}).fill(visit ? '4' : '25');
    if (visit) {
      await form.getByRole('button',{name:'Add a reward'}).click();
      await next('For joining');
      await expect(page.getByRole('alert')).toHaveText(/Give each reward a name/);
      await form.getByLabel('Reward 3',{exact:true}).fill('Test cake');
      await form.getByLabel('Points for reward 3',{exact:true}).fill('100001');
      await next('For joining');
      await expect(page.getByRole('alert')).toHaveText(/Give each reward a name/);
      await form.getByRole('button',{name:'Remove Test cake'}).click();
    }
    await next('For joining');
    const welcome = form.getByRole('slider',{name:'Points for joining'});
    await form.getByRole('spinbutton',{name:'Welcome points'}).fill('101');
    await next('Points end');
    await expect(page.getByRole('alert')).toHaveText(/Enter a whole number from 0 to 100/);
    await welcome.press('Home');
    if (visit) await form.getByRole('button',{name:'More welcome points'}).click();
    else await welcome.press('End');
    for (const wallet of ['Apple Wallet','Google Wallet']) {
      await view.getByRole('button',{name:wallet}).click();
      await expect(view.locator('#programme-balance')).toHaveText(visit ? '1' : '100');
      await expect(view.locator('.programme-points-meter strong')).toHaveText(visit ? '1' : '100');
      await expect(view.locator('.programme-points-meter > span')).toHaveAttribute('style',visit?'--programme-progress:25%':'--programme-progress:100%');
      await expect(view.locator('.programme-points-meter > span > i')).toHaveCount(2);
      const fields = view.locator('#programme-card-note');
      await expect(fields.locator('dt')).toHaveText([visit ? 'Next reward' : 'Reward ready', 'To go', 'Member']);
      await expect(fields.locator('dd').first()).toHaveText(visit ? 'Test coffee' : 'Test lunch');
      await expect(fields.locator('dd').nth(1)).toHaveText(visit ? '1 point' : 'Ready');
      const phone = view.locator('.studio-wallet-preview');
      const flow = await phone.locator('.studio-pass').evaluate(pass =>
        Array.from(pass.children).map(el => el.classList.contains('studio-scan') ? 'qr' : el.classList.contains('programme-art-strip') ? 'strip' : el.id === 'programme-card-note' ? 'fields' : '').filter(Boolean)
      );
      expect(flow).toEqual(wallet === 'Apple Wallet' ? ['strip','fields','qr'] : ['qr','strip','fields']);
    }
    await next('Points end');
    for (const option of ['After 6 months', 'After 12 months', 'After 24 months', 'Never', ...(visit ? ['After 6 months'] : [])]) {
      await form.getByRole('button',{name:option,exact:true}).click();
      await expect(form.getByRole('button',{name:option,exact:true})).toHaveAttribute('aria-pressed','true');
    }
    await expect(form.getByText(/No real balances expire/)).toBeVisible();
    await next('Colours');
    await form.getByRole('radiogroup',{name:'Colour pairs'}).getByRole('radio').nth(1).click();
    await next('Background');
    await form.getByRole('radiogroup',{name:'Background style'}).getByRole('radio').nth(1).click();
    await next('Stamp');
    await next('Name and logo');
    await form.getByRole('textbox',{name:/Card name/}).fill('Points Lab');
    await next('Review');
    const save = page.getByRole('button',{name:'Save design', exact:true});
    await page.reload();
    await expect(save).toBeEnabled();
    expect((await getProgram()).revision.id).toBe(before);
    await save.click();
    await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    const data = await getProgram();
    // card-section: the card has its own name; saving the card never renames the shop
    expect(data.revision).toMatchObject({ kind:'points', shopName:'E2E Milk Bar', cardName:'Points Lab', config:{
      earnBy:mode, pointsPerVisit:visit?1:10,pointsPerEuro:visit?1:3, welcomePoints:visit?1:100,expiryMonths:visit?6:null,
      rewards:[{title:'Test coffee',points:visit?2:15},{title:'Test lunch',points:visit?4:25}],
    }});
    const add = page.getByRole('button',{name:visit?'Add a visit':/^Add a sample purchase of /});
    await add.click();
    await expect(view.locator('#programme-balance')).toHaveText(visit?'2':'130');
    if (visit) {
      await expect(view.locator('#programme-card-note')).toContainText('Reward ready');
      await expect(view.locator('#programme-card-note')).toContainText('2 points to Test lunch');
      await expect(page.getByRole('button',{name:'Use Test lunch',exact:true})).toBeDisabled();
    }
    await page.getByRole('button',{name:visit?'Use Test coffee':'Use Test lunch',exact:true}).click();
    await expect(view.locator('#programme-balance')).toHaveText(visit?'0':'105');

    if (visit) {
      await add.click();
      await page.getByRole('button',{name:'Jump to last valid day'}).click();
      await expect(view.locator('#programme-balance')).toHaveText('1');
      await page.getByRole('button',{name:'Jump to expiry'}).click();
      await expect(view.locator('#programme-balance')).toHaveText('0');
      await expect(page.getByText('Unused sample points expired. No real balance changed.')).toBeVisible();
      await add.click();
      await expect(view.locator('#programme-balance')).toHaveText('1');
      await expect(page.getByRole('button',{name:'Jump to expiry'})).toBeEnabled();
    } else {
      await expect(page.getByRole('button',{name:'Jump to expiry'})).toHaveCount(0);
    }
    await page.getByRole('button',{name:'Start over',exact:true}).click();
    await expect(view.locator('#programme-balance')).toHaveText(visit?'1':'100');
    expect((await getProgram()).revision.id).toBe(data.revision.id);
    await page.goto('/app/card/design');
    for (const wallet of ['Apple Wallet','Google Wallet']) {
      const overview = page.locator('#card-editor-live-preview');
      await overview.getByRole('button',{name:wallet}).click();
      await expect(overview.getByText('Test coffee',{exact:true})).toBeVisible();
      await expect(overview.locator('.programme-points-meter > span > i')).toHaveCount(2);
    }
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Points Test Member, Points preview/}).click();
    await expect(page.getByText('No Points checkout actions are available in this preview.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Give a stamp',exact:true})).toHaveCount(0);
    await page.goto('/app/customers/'+member.id);
    await expect(page.getByText('Points is design-only. Checkout actions are unavailable.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Give a stamp',exact:true})).toHaveCount(0);
    await expect(shop.api.call('POST',`/api/t/${shop.tid}/program/status`,{status:'live'})).rejects.toThrow('409');
    const guest = await browser.newContext();
    try {
      const customer = await guest.newPage();
      await customer.goto(new URL('/card#'+member.token,page.url()).href);
      await expect(customer.getByText('Points test card. It cannot earn, spend or save points to Wallet.')).toBeVisible();
      await expect(customer.getByRole('button',{name:/Save to simulated wallet/})).toHaveCount(0);
    } finally { await guest.close(); }
  });
}
