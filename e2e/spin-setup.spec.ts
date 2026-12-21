import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';
import { stubTurnstile } from './turnstile-stub';

const prizes = [
  { title: 'Espresso upgrade', odds: 'very_often' },
  { title: 'Oat cookie', odds: 'often' },
  { title: 'Guest pass for the next weekday session', odds: 'sometimes' },
  { title: 'Protein snack', odds: 'rarely' },
  { title: 'Tea for two', odds: 'often' },
  { title: 'Free class', odds: 'rarely' },
];

test('Spin: all eight screens, six prizes, both Wallet previews, explicit publish and a customer spin ticket', async ({ context, page, browser }, info) => {
  test.setTimeout(85_000);
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ kind: 'spin', welcomeStamp: true });
  const getProgram = async () => (await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program;
  const before = (await getProgram()).revision;
  await signIn(context, shop.api);
  await page.goto('/app/card/design/kind');
  await page.getByRole('button', { name: 'Spin to win card', exact: true }).click();
  await page.getByRole('button', { name: 'Keep this card', exact: true }).click();
  const next = async (label: string) => page.getByRole('button', {name:'Next: '+label, exact:true}).click();
  const preview = page.getByRole('complementary', {name:'Live preview'});
  const form = page.locator('.hp-setup-form');

  await form.getByRole('slider', {name:'Stamps on a full card'}).press('End');
  await form.getByLabel('The line under the stamps').fill('Your gym visit earns a spin');
  await expect(preview).toContainText('Your gym visit earns a spin');
  await next('Prizes');
  const wheel = preview.getByRole('region', {name:'Prize wheel'});
  for (let i=0; i<3; i++) await form.getByRole('button', {name:'Add a prize'}).click();
  await next('Gift on the way');
  await expect(page.getByRole('alert')).toHaveText('Name every prize and choose a frequency before continuing.');
  for (const [i, prize] of prizes.entries()) {
    await form.getByLabel('Prize '+(i+1),{exact:true}).fill(prize.title);
    await form.getByLabel('Frequency for prize '+(i+1)).selectOption(prize.odds);
  }
  await expect(form.getByRole('button', {name:'Add a prize'})).toBeDisabled();
  await expect(wheel).toContainText('Free class · 5%');
  await expect(wheel).toContainText('Espresso upgrade · 40%');
  await expect(wheel).toContainText(prizes[2]!.title);
  const sizes = await wheel.locator('svg').evaluate(el => { const r = el.getBoundingClientRect(); return {width:r.width,height:r.height,overflow:document.documentElement.scrollWidth-innerWidth}; });
  expect(sizes.width).toBeGreaterThan(170);
  expect(sizes.width).toBeCloseTo(sizes.height,1);
  expect(sizes.overflow).toBeLessThanOrEqual(1);
  await wheel.screenshot({path:info.outputPath('six-prize-wheel.png')});
  for (const wallet of ['Apple Wallet','Google Wallet']) {
    await preview.getByRole('button', {name:wallet}).click();
    await expect(preview).toContainText('Your gym visit earns a spin');
    if (wallet === 'Google Wallet' && info.project.name === 'desktop') {
      await expect.poll(() => preview.locator('.programme-art-strip').evaluate(el => {
        const grid = el.getBoundingClientRect();
        const screen = el.closest('.wallet-google-viewport')!.getBoundingClientRect();
        const qr = el.closest('.studio-pass')!.querySelector('.studio-scan-paper')!.getBoundingClientRect();
        return grid.top >= screen.top && grid.bottom <= screen.bottom && qr.width >= 90;
      })).toBe(true);
    }
  }
  await preview.getByRole('button', {name:'Wheel',exact:true}).click();
  await expect(wheel).toBeVisible();

  await next('Gift on the way');
  await form.getByRole('button',{name:'Yes, add a gift',exact:true}).click();
  await form.getByLabel('What is the gift?').fill('Midway gift: water bottle');
  await form.getByRole('slider',{name:'The stamp that earns the gift'}).press('End');
  for (const wallet of ['Apple Wallet','Google Wallet']) {
    await preview.getByRole('button', {name:wallet}).click();
    await expect(preview.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-preview-gift-stamp','11');
    await expect(preview).toContainText('Midway gift: water bottle');
  }
  await form.getByRole('button',{name:'No gift',exact:true}).click();
  await expect(preview.locator('[data-preview-gift-stamp]')).toHaveCount(0);
  await form.getByRole('button',{name:'Yes, add a gift',exact:true}).click();

  await next('Colours');
  await form.getByRole('radiogroup', {name:'Colour pairs'}).getByRole('radio').nth(1).click();
  await next('Background');
  await form.getByRole('radiogroup', {name:'Background style'}).getByRole('radio').nth(1).click();
  await next('Stamp');
  await form.getByRole('radio', {name:'Name initials',exact:true}).click();
  await next('Name and logo');
  await form.getByRole('textbox',{name:/Card name/}).fill('Spin Lab');
  await next('Review');
  const review = page.locator('[data-hp-id="card.setup.review"]');
  await expect(review).toContainText('Spin Lab');
  const practice = page.getByRole('region',{name:'Practice'});
  await expect(practice).toContainText('1 of 12 stamps');
  await expect(preview.locator('#programme-balance')).toHaveText('1 / 12');
  await expect(practice.getByRole('button',{name:'Spin the wheel',exact:true})).toBeDisabled();
  await practice.getByRole('button',{name:'Add a stamp',exact:true}).click();
  await expect(preview.locator('#programme-balance')).toHaveText('2 / 12');
  await practice.getByRole('button',{name:'Start over',exact:true}).click();
  await expect(preview.locator('#programme-balance')).toHaveText('1 / 12');
  await page.reload();
  await expect(review).toContainText('Spin Lab');
  expect((await getProgram()).revision.id).toBe(before.id);
  const saved = page.waitForResponse(r=>r.request().method()==='PUT' && r.url().endsWith('/program'));
  await page.locator('[data-hp-id="card.setup.review-publish"]').click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.locator('[data-hp-id="card.setup.review-publish"]')).toBeDisabled();
  expect((await getProgram()).revision).toMatchObject({
    kind:'spin', shopName:'E2E Milk Bar', cardName:'Spin Lab', config:{stamps:12, firstStampFree:true, line:'Your gym visit earns a spin', prizes, gift:{on:true,atStamp:11,text:'Midway gift: water bottle'}},
    design:{stampStyle:'seal'},
  });

  const visitor = await stubTurnstile(await browser.newContext({viewport:page.viewportSize() ?? undefined, reducedMotion:'reduce'}));
  try {
    const guest = await visitor.newPage();
    await guest.goto('/j/'+shop.joinCode);
    await guest.getByLabel('First name').fill('Spin Member');
    await guest.getByRole('checkbox',{name:/may keep these details/}).check();
    const joined = guest.waitForResponse(r=>r.request().method()==='POST' && r.url().includes('/api/public/join/'));
    await guest.getByRole('button',{name:'Get my card'}).click();
    const responseToJoin = await joined;
    expect(responseToJoin.ok(), `Join returned HTTP ${responseToJoin.status()}`).toBe(true);
    const {card} = await responseToJoin.json();
    expect(card.stamps).toBe(1);
    const lookup = (await shop.api.call('POST',`/api/t/${shop.tid}/lookup`,{code:card.memberCode})).member;
    await guest.getByRole('button',{name:'Not now, show my card'}).click(); // card-section (join): "You're in" shows once first
    await guest.getByText('Prizes and chances',{exact:true}).click();
    await expect(guest.getByText(prizes[2]!.title,{exact:true})).toBeVisible();
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Spin Member,/}).click();
    for (let i=0;i<3;i++) {
      const visits = page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/visits'));
      await page.getByRole('button',{name:'Give 3 stamps',exact:true}).click();
      expect((await visits).ok()).toBe(true);
    }
    await page.getByRole('button',{name:'Give a stamp',exact:true}).click();
    const gift = page.getByRole('button',{name:'Give the gift',exact:true});
    await expect(gift).toBeVisible();
    await gift.click();
    await expect(gift).toHaveCount(0);
    expect((await shop.api.call('POST',`/api/t/${shop.tid}/lookup`,{code:card.memberCode})).member.stamps).toBe(11);
    await page.getByRole('button',{name:'Give a stamp',exact:true}).click();
    await expect(page.getByRole('button',{name:'Spin the wheel',exact:true})).toBeVisible();

    // owner decision 2026-12-19: a spin card plays the studio celebration. This card keeps spins at the counter (swipe
    // is off by default), so the customer sees the counter instruction and no swipe; the owner then lets customers
    // swipe to spin on "When it's full", and the server draws the prize in the redeem call while the wheel lands on it
    await guest.reload();
    const flow = guest.getByTestId('reward-flow');
    await expect(flow).toBeVisible();
    if (await flow.getAttribute('data-state') === 'celebrating') await guest.locator('[data-hp-id="customer-card.studio.continue"]').click();
    await expect(flow).toContainText('staff will spin for you');
    await expect(flow.locator('.hp-sw-knob')).toHaveCount(0);
    await guest.locator('[data-hp-id="customer-card.studio.keep"]').click();
    await page.goto('/app/reward');
    await page.locator('[data-hp-id="reward.self-redeem.toggle"]').click();
    await page.locator('[data-hp-id="reward.header.publish"]:visible, [data-hp-id="reward.dock.publish"]:visible').first().click();
    await page.getByRole('button',{name:'Turn on swipe'}).click();
    await expect(page.locator('[data-hp-id="reward.header.status"]')).toContainText('Published');
    // Leave the till on the full card before the other browser redeems it.
    await page.goto('/app/stamp');
    await page.getByRole('button',{name:/^Spin Member,/}).click();
    await expect(page.getByRole('button',{name:'Spin the wheel',exact:true})).toBeVisible();
    await guest.reload();
    await guest.getByRole('button',{name:'Use my spin'}).click();
    const spin = guest.getByRole('button',{name:'Swipe to spin the prize wheel'});
    await expect(spin).toBeVisible();
    const draw = guest.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/card/redeem'));
    await spin.press('Enter');
    const result = await draw;
    expect(result.status()).toBe(201);
    const {ticket, card: after} = await result.json();
    expect(prizes.map(p=>p.title)).toContain(ticket.reward);
    expect(after.stamps).toBe(0);
    await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 10_000 });
    await expect(flow.locator('.hp-mc')).toContainText(ticket.reward);
    await guest.locator('[data-hp-id="customer-card.studio.done"]').click();
    await guest.reload();
    await guest.getByRole('button',{name:'Show my reward ticket again'}).click();
    await expect(flow.locator('.hp-mc')).toContainText(ticket.reward);
    // A press on the stale till must refresh the balance, not create another prize.
    await page.getByRole('button',{name:'Spin the wheel',exact:true}).click();
    await expect(page.getByText('No reward is ready. The card balance has been refreshed.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Spin the wheel',exact:true})).toHaveCount(0);
    await page.goto('/app/customers/'+lookup.id);
    await expect(page.getByText(ticket.reward,{exact:true})).toBeVisible();
  } finally { await visitor.close(); }
});
