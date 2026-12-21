import { expect, test, type Page } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';
import { KIND_META, setupSteps } from '../src/shared/card-model';
import { COUNTER_READY_KINDS, PROGRAM_KINDS } from '../src/shared/schemas/programs';

const id = (suffix: string) => '[data-hp-id="card.setup.' + suffix + '"]';
const card = (p: Page) => p.locator('.hp-setup-card .studio-phone');
async function choose(page: Page, kind: typeof PROGRAM_KINDS[number]) {
  await page.goto('/app/card/design/kind');
  await page.getByRole('button', { name: KIND_META[kind].name + ' card', exact: true }).click();
  await page.getByRole('button', { name: /^(Keep|Use) this card$/ }).click();
  await expect(page.locator(id('page'))).toHaveAttribute('data-kind', kind);
}
async function fit(page: Page) {
  const panel = page.getByRole('complementary', { name: 'Live preview' });
  for (const wallet of ['Apple', 'Google']) {
    await panel.getByRole('button', { name: wallet + ' Wallet', exact: true }).click();
    await expect(card(page)).toHaveCount(1);
    const m = await card(page).evaluate((el) => {
      const r = el.getBoundingClientRect(), stage = el.closest('.hp-setup-card')!.getBoundingClientRect();
      return { fit: r.left >= stage.left - 1 && r.right <= stage.right + 1, ratio: r.height / r.width,
        stageOverflow: el.closest('.hp-setup-card')!.scrollWidth - el.closest('.hp-setup-card')!.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(m.fit, wallet + ': ' + JSON.stringify(m)).toBe(true);
    expect(m.stageOverflow).toBeLessThanOrEqual(1);
    expect(m.pageOverflow).toBeLessThanOrEqual(1);
    if (wallet === 'Google') expect(m.ratio).toBeCloseTo(2, 1);
  }
}

test('all nine cards: choose, edit every screen, review, publish once, reload from D1', async ({ page, context }, info) => {
  test.setTimeout(155_000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  page.setDefaultTimeout(4500);
  const shop = await seedShop();
  await signIn(context, shop.api);
  const read = async () => (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program;
  for (const kind of PROGRAM_KINDS) await test.step(KIND_META[kind].name, async () => {
    const before = await read();
    await choose(page, kind);
    await fit(page);
    const steps = setupSteps(kind);
    const form = page.locator('.hp-setup-form');
    const fill = (name: string, value: string) => form.getByLabel(name, { exact: true }).fill(value);
    const button = (name: string | RegExp) => form.getByRole('button', { name, exact: typeof name === 'string' });
    const slider = () => form.getByRole('slider').first();
    const config: Record<string, unknown> = {};
    for (const [i, step] of steps.entries()) {
      await expect(page.locator(id('page'))).toHaveAttribute('data-step', step);
      await expect(page.locator(id('kicker'))).toHaveText('Step ' + (i + 1) + ' of ' + steps.length);
      if (step === 'review') break;
      await expect(form.locator('h1')).toBeVisible();
      switch (step) {
        case 'stamps': await slider().press('End'); config.stamps = 12; await form.getByRole('switch', {name:/First stamp free/}).click(); if (kind === 'spin') { await fill('The line under the stamps', 'Spin for a small treat'); config.line = 'Spin for a small treat'; } break;
        case 'reward': await form.getByPlaceholder('Your own reward').fill('A test flat white'); config.reward = 'A test flat white'; break;
        case 'prizes':
          await expect(page.getByRole('region', {name:'Prize wheel'})).toBeVisible();
          await fill('Prize 1', 'A test espresso');
          await form.getByLabel('Frequency for prize 1').selectOption('often');
          await expect(page.getByRole('region', {name:'Prize wheel'})).toContainText('A test espresso');
          await button(/Add a prize/).click();
          await fill('Prize 4', 'A test cookie');
          await fit(page);
          config.prizes = expect.arrayContaining([expect.objectContaining({ title:'A test espresso', odds:'often' }), expect.objectContaining({ title:'A test cookie' })]);
          break;
        case 'gift': await button(/Yes, add a gift/).click(); await fill('What is the gift?', 'A sample tea'); config.gift = expect.objectContaining({ on:true,text:'A sample tea' }); break;
        case 'length': await slider().press('Home'); config.days = 7; break;
        case 'link': await form.getByPlaceholder('Book your next visit').fill('Book again'); await form.getByPlaceholder('https://', {exact:true}).fill('https://example.test/book'); config.lastDayLink = {label:'Book again',url:'https://example.test/book'}; break;
        case 'timer': await button('At the scan').click(); config.countAfterMinutes = 0; break;
        case 'rest': await button('Two a week').click(); await slider().press('ArrowRight'); config.restPerWeek = 2; break;
        case 'closed': await button(/Closed on Sunday/).click(); config.closedWeekdays = expect.arrayContaining([6]); break;
        case 'reminder': await button('No reminder').click(); config.reminderHour = null; break;
        case 'layout': await form.locator(id('control-layout-layout-2')).click(); config.layout = 'calendar'; break;
        case 'earn': await button('The same every visit').click(); await slider().press('End'); config.earnBy = 'visit'; config.pointsPerVisit = 50; break;
        case 'rewards': await fill('Reward 1', 'Test pastry'); await fill('Points for reward 1', '75'); config.rewards = expect.arrayContaining([{title:'Test pastry',points:75}]); break;
        case 'levels': await fill('Level 2 name','Silver Club'); await fill('Visits for Silver Club','6'); await fill('Perk for Silver Club','Test coffee upgrade'); config.levels = expect.arrayContaining([{name:'Silver Club',after:6,perk:'Test coffee upgrade'}]); break;
        case 'topups': await form.getByRole('spinbutton').first().fill('25'); config.amountsCents = [2500,5000,10000]; break;
        case 'bonus': await slider().press('End'); config.bonusPercent = 30; break;
        case 'visits': await button('Every week').click(); await slider().press('Home'); await fill('Plan name','Weekly test club'); config.period = 'week'; config.visits = 1; config.planName = 'Weekly test club'; break;
        case 'price': await form.getByRole('spinbutton').fill('28'); config.priceCents = 2800; break;
        case 'pack': await slider().press('End'); await fill('Pack name','Test visit pack'); config.visits = 20; config.packName = 'Test visit pack'; break;
        case 'offer': await form.getByPlaceholder('Your own offer').fill('20% off the next tea'); config.offer = '20% off the next tea'; break;
        case 'days': // the visit pack's validity has its own step (presets in months); the coupon's is in days
          if (kind === 'visit_pack') { await button('3 months').click(); config.validDays = 90; } else { await button('14 days').click(); config.days = 14; }
          break;
        case 'print': await form.getByRole('textbox').fill('One offer per test member.'); config.smallPrint = 'One offer per test member.'; break;
        case 'colours': await form.getByRole('radiogroup', {name:'Colour pairs'}).getByRole('radio').nth(1).click(); break;
        case 'background': await form.getByRole('radiogroup', {name:'Background style'}).getByRole('radio').nth(1).click(); break;
        case 'stamp': await form.getByRole('radio', { name: 'Name initials', exact: true }).click(); break;
        case 'name':
          await form.getByRole('textbox', {name:/Card name/}).fill('Test ' + kind);
          if (kind === 'stamps') {
            const png = Buffer.from(await page.evaluate(() => {
              const canvas = document.createElement('canvas');
              canvas.width = canvas.height = 96;
              const art = canvas.getContext('2d')!;
              art.fillStyle = '#172535';
              art.fillRect(0,0,96,96);
              art.fillStyle = '#d7f64c';
              art.fillRect(24,24,48,48);
              return canvas.toDataURL('image/png').split(',')[1]!;
            }), 'base64');
            await form.locator('input[type=file]').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:png});
            await expect(form.getByAltText('Your logo')).toBeVisible();
          }
          break;
      }
      await page.locator(id('next')).click();
    }
    const review = page.locator(id('review'));
    await expect(review.locator('dt')).toHaveCount(steps.length);
    await expect(review).toContainText('Test ' + kind);
    await page.reload();
    await expect(review).toContainText('Test ' + kind);
    expect((await read()).revision).toEqual(before.revision);
    const publish = page.locator(id('review-publish'));
    const saved = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/program'));
    await publish.click();
    expect((await saved).ok()).toBe(true);
    await expect(publish).toHaveText(COUNTER_READY_KINDS.includes(kind) ? 'Published' : 'Saved');
    const after = await read();
    // card-section: a design-only kind is kept as that kind's design (program.kindDesigns) beside the active
    // counter-ready card; only stamps, challenge and spin replace the active card. The card name never renames the shop.
    const ready = COUNTER_READY_KINDS.includes(kind);
    const active = after.revision.kind as typeof kind;
    if (ready) {
      expect(after.revision).toMatchObject({kind,shopName:'E2E Milk Bar',cardName:'Test ' + kind,config,design:{cardName:'Test ' + kind,stampStyle:'seal'}});
      expect(after.revision.id).not.toBe(before.revision.id);
    } else {
      expect(after.kindDesigns[kind]).toMatchObject({config,design:{cardName:'Test ' + kind,stampStyle:'seal'}});
      expect(after.revision.id).toBe(before.revision.id);
    }
    expect(after.status).toBe('test');
    if (kind === 'stamps') expect(after.revision.logoAssetId).toBeTruthy();
    await page.reload();
    await expect(review).toContainText('Test ' + kind);
    await expect(publish).toBeDisabled();
    await page.goto('/app/card/design');
    await expect(page.locator('[data-part="kind"]')).toContainText(KIND_META[active].name);
    await page.locator('[data-part="stamp"]').click();
    await expect(page.getByRole('heading', { name: 'What is your stamp?' })).toBeVisible();
    if (active !== 'stamps') await expect(page).toHaveURL(new RegExp('/app/card/setup/' + active + '/stamp$'));
    await expect(page.getByRole('radio', { name: 'Name initials', exact: true })).toHaveAttribute('aria-checked', 'true');
  });
});

test('Spin rejects an unfinished prize; welcome stamp grants once and only when allowed', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'The full workflow tests the other browser layouts.');
  const shop = await seedShop({welcomeStamp:true});
  await signIn(context, shop.api);
  await choose(page,'spin');
  await page.locator(id('next')).click();
  await page.getByRole('button',{name:/Add a prize/}).click();
  await page.locator(id('done')).click();
  await expect(page.getByRole('alert')).toContainText('Give every prize a name');
  expect((await shop.api.call('GET','/api/t/'+shop.tid+'/program')).program.revision.kind).toBe('stamps');
  await page.locator('.hp-setup-form').getByLabel('Prize 4',{exact:true}).fill('Sample tea');
  await page.locator(id('done')).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  for (const [mode, balance] of [['on',1],['off',0]] as const) {
    if (mode === 'off') await shop.api.call('PUT','/api/t/'+shop.tid+'/settings/join_page',{value:{welcomeStamp:false}});
    const guest = new Api(), token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    expect((await guest.call('GET','/api/public/join/'+shop.joinCode)).program.joinPage.welcomeStamp).toBe(mode === 'on');
    const join = () => guest.call('POST','/api/public/join/'+shop.joinCode,{cardToken:token,turnstileToken:'XXXX.DUMMY.TOKEN.XXXX'});
    const first = await join();
    expect(first.card.stamps).toBe(balance);
    const retry = await join();
    expect(retry.created).toBe(false);
    expect(retry.card.stamps).toBe(balance);
  }
});

test('Spin setup stays within the viewport on narrow and desktop screens', async ({ page, context }, info) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/card/setup/spin/prizes');
  const wheel = page.getByRole('region', { name: 'Prize wheel' });
  const rotor = wheel.locator('.hp-setup-wheel-rotor');
  const segments = rotor.locator('g').filter({ has: page.locator('title') }).locator('path');
  await expect(segments).toHaveCount(3);
  const oldGeometry = await segments.first().getAttribute('d');
  await page.getByLabel('Prize 1', { exact: true }).fill('Espresso with an extra shot');
  await page.getByLabel('Frequency for prize 1').selectOption('often');
  await expect(wheel.locator('li').first()).toHaveText('Espresso with an extra shot · 57.1%');
  await expect(segments.first()).not.toHaveAttribute('d', oldGeometry!);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /Add a prize/ }).click();
  await expect(segments).toHaveCount(6);
  await expect(page.getByRole('button', { name: /Add a prize/ })).toBeDisabled();
  for (const [w,h] of info.project.name === 'desktop' ? [[1191,794],[768,900],[320,568]] : [[page.viewportSize()!.width,page.viewportSize()!.height]]) {
    await page.setViewportSize({width:w!,height:h!});
    await fit(page);
    await page.getByRole('button',{name:'Wheel',exact:true}).click();
    await expect(wheel).toBeVisible();
    const geometry = await rotor.evaluate(el => {
      const r = el.getBoundingClientRect();
      const p = el.closest('.hp-setup-preview')!.getBoundingClientRect();
      return { square: Math.abs(r.width - r.height) <= 1, fits: r.left >= p.left && r.right <= p.right };
    });
    expect(geometry).toEqual({ square: true, fits: true });
    await expect(segments).toHaveCount(6);
  }
});
