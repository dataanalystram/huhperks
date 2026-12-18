/** v2 app click-through, tab by tab (synthetic data; simulated Wallet). */
import { expect, test } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { BASE, seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

test('Today: greeting, join QR, paid visits today, numbers, activity, stamp shortcut', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Lena', visits: 2 }] });
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app');
  // v4 Today (prototype desk): greeting heading under "Today at <shop>", the painted join QR with a link to the real
  // join page, paid visits today, the numbers snapshot and recent activity
  await expect(page.getByText('Today at E2E Milk Bar')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)\.$/);
  await expect(page.getByRole('img', { name: 'QR code customers scan to get your card' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try the join page' })).toHaveAttribute('href', `${BASE}/j/${s.joinCode}`);
  await expect(page.getByRole('link', { name: /^Paid visits today 2/ })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Your first reward is next' })).toContainText('Repeat guests');
  await expect(page.getByRole('heading', { name: 'Recent activity' }).locator('..')).toContainText('Lena');
  await page.getByRole('link', { name: 'Stamp a card' }).first().click();
  await expect(page).toHaveURL(/\/app\/stamp$/);
  expect(errors).toEqual([]);
});

test('App skip link: first Tab on /app focuses it, it shows on screen and moves focus to main', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard check on desktop');
  const s = await seedShop({ customers: [] });
  await signIn(context, s.api);
  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  const top = await skip.evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});

test('Stamp: find, +1, +3, regular banner, reward ready, give reward, undo', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Aoife', visits: 2 }] });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  await page.getByRole('searchbox', { name: 'Search customers' }).fill('Aoi');
  await page.getByRole('button', { name: /^Aoife, 2 of 8 stamps/ }).click();
  await expect(page.getByRole('heading', { name: 'Aoife' })).toBeVisible();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aoife got a stamp.' })).toBeVisible();
  await page.getByRole('button', { name: 'Give 3 stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Fourth visit! Aoife is now a regular\./ })).toBeVisible();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The reward is ready' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo the last stamp' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stamp undone.' })).toBeVisible();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await page.getByRole('button', { name: 'Give the reward' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aoife got a free coffee.' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('0/8');
});

test('Stamp: cooldown asks "Stamp again"', async ({ page, context }) => {
  const s = await seedShop({ config: { earn: { cooldownHours: 4 } }, customers: [{ name: 'Cian', visits: 1 }] });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /^Cian/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: /waits 4 hours between stamps/ })).toBeVisible();
  await page.getByRole('button', { name: 'Stamp again' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cian got a stamp.' })).toBeVisible();
});

test('Customers: counts, filters in the URL, search, detail with stamps and delete', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Lena', visits: 4 }, { name: 'Tom', visits: 1 }, { name: 'Maya', visits: 0 }] });
  await signIn(context, s.api);
  await page.goto('/app/customers');
  // v4 loyalty directory: count under the heading, quick groups (in the URL), search, rows link to the detail
  const dir = page.getByRole('region', { name: 'Customers' });
  await expect(dir.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();
  await expect(dir.locator('p').filter({ hasText: '3 customers' }).first()).toBeVisible();
  await page.getByRole('group', { name: 'Quick groups' }).getByRole('button', { name: /^Regulars/ }).click();
  await expect(page).toHaveURL(/status=regular/);
  await expect(page.getByRole('link', { name: /^Lena / })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Tom / })).toHaveCount(0);
  await page.getByRole('group', { name: 'Quick groups' }).getByRole('button', { name: /^All/ }).click();
  await page.getByLabel('Find a customer by name or card number').fill('zzz');
  await expect(page.getByText('No one by that name or card number.')).toBeVisible();
  await page.getByLabel('Find a customer by name or card number').fill('Tom');
  await page.getByRole('link', { name: /^Tom / }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tom' })).toBeVisible();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('3 of 8 stamps');
  await expect(page.getByText('Got 2 stamps at once')).toBeVisible();
  await page.getByRole('button', { name: 'Delete card' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tom' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete card' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete the card' }).click();
  await expect(page).toHaveURL(/\/app\/customers$/);
  await expect(page.getByRole('region', { name: 'Customers' }).locator('p').filter({ hasText: '2 customers' }).first()).toBeVisible();
});

test('Messages: audience counts, template, offer, notification length counter, schedule, save draft, automations', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Lena', visits: 1 }] });
  await signIn(context, s.api);
  await page.goto('/app/campaigns');
  await expect(page.getByRole('button', { name: 'Send to 1 person' })).toBeDisabled();
  await page.getByRole('group', { name: 'Choose an audience' }).getByRole('button', { name: /^More/ }).click();
  await expect(page.getByRole('group', { name: 'More audiences' }).getByRole('button', { name: /Birthday this month/ })).toBeVisible();
  await page.getByRole('button', { name: 'Rainy day' }).click();
  await expect(page.getByLabel('Sample lock screen', { exact: true })).toContainText('Grey out there?');
  await page.getByRole('button', { name: 'Add an offer' }).click();
  await expect(page.getByLabel('Sample lock screen', { exact: true })).toContainText('20% off');
  // Google's notification limit: body (message + offer) < 80 characters, counted live; too long blocks Save/Send
  await expect(page.locator('#msg-count')).toContainText('/79 characters');
  await page.getByLabel('Your message').fill('x'.repeat(70));
  await expect(page.locator('#msg-count')).toContainText('too long');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Rainy day' }).click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  // the simulated wallet sends for real (test mode), so scheduling is allowed once the message fits
  await expect(page.getByRole('button', { name: 'Schedule it' })).toBeEnabled();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Saved. Find it in your message history.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Message history' })).toContainText('Grey out there?');
  const bday = page.locator('[data-hp-auto="birthday"]');
  await bday.locator('label.hp-auto-switch').click();
  await expect(page.getByRole('checkbox', { name: 'On their birthday: off' })).not.toBeChecked();
  await expect(bday.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await page.reload();
  // the automations load after the page shell; give a busy machine longer than the 5 s default
  await expect(page.getByRole('checkbox', { name: 'On their birthday: off' })).not.toBeChecked({ timeout: 15_000 });
});

const KINDS: [string, string][] = [['stamps', 'Stamps'], ['spin', 'Spin to win'], ['points', 'Points'], ['levels', 'Levels'], ['prepaid', 'Prepaid'], ['membership', 'Membership'], ['visit_pack', 'Visit pack'], ['coupon', 'Coupon']];
for (const [i, [kind, name]] of KINDS.entries()) {
  test(`Card designer: ${name} — pick the kind, walk every part, publish`, async ({ page, context }) => {
    const s = await seedShop({ kind: i === 0 ? 'coupon' : 'stamps' });
    await signIn(context, s.api);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // v5 deep links: the older ?part= link still opens the part
    // design-3: the designer's kind panel is the ported prototype coverflow, titled by its fieldset legend
    const kindTitle = page.locator('legend').filter({ hasText: /Which card fits your shop/ });
    await page.goto('/app/card/design?part=kind');
    await expect(kindTitle).toBeVisible();
    await page.goto('/app/card/design');
    await page.getByRole('button', { name: /^Kind of card/ }).click();
    await expect(page).toHaveURL(/\/app\/card\/design\/kind$/); // v5: each part has its own path
    await expect(kindTitle).toBeVisible();
    for (let n = 0; n < 9; n++) {
      if ((await page.locator('#studio-kind-name').textContent())?.trim() === name) break;
      await page.getByRole('button', { name: 'Next card type' }).click();
    }
    await expect(page.locator('#studio-kind-name')).toHaveText(name);
    await page.getByRole('button', { name: /^(Use|Keep) this card$/ }).click();
    if (kind === 'stamps') {
      // Stamps stays in the designer: walk Next: … through every part, then publish from the overview
      await expect(page.getByRole('button', { name: 'Publish changes' })).toBeVisible();
      for (let guard = 0; guard < 10; guard++) {
        const next = page.getByRole('button', { name: /^Next: / });
        if ((await next.count()) === 0) break;
        await next.click();
      }
      await expect(page.getByRole('heading', { name: 'Your name and logo' })).toBeVisible();
      // Done publishes what is set and lands on the card hub, a first Stamps setup included (this shop's card was a
      // Coupon; the prototype's Done opens the card's own dashboard, not the reward moment)
      await page.getByRole('button', { name: /^Done/ }).click();
      await expect(page).toHaveURL(/\/app\/card$/, { timeout: 15_000 });
      const prog = await s.api.call('GET', `/api/t/${s.tid}/program`);
      expect((prog.program?.revision ?? prog.revision).kind).toBe('stamps');
      await page.goto('/app/card/design');
      await expect(page.getByRole('button', { name: 'Publish changes' })).toHaveCount(0);
    } else {
      // design-2 (P7): every other kind sets up in the stepper, one step per URL, ending on the review
      await expect(page).toHaveURL(new RegExp(`/app/card/setup/${kind}/[a-z_]+$`));
      await expect(page.locator('[data-hp-id="card.setup.page"]')).toHaveAttribute('data-kind', kind);
      for (let guard = 0; guard < 16; guard++) {
        const next = page.locator('[data-hp-id="card.setup.next"]');
        if ((await next.count()) === 0) break;
        await next.click();
      }
      await expect(page).toHaveURL(new RegExp(`/app/card/setup/${kind}/review$`));
      const publish = page.locator('[data-hp-id="card.setup.review-publish"]');
      await publish.click();
      await expect(publish).toHaveText('Published', { timeout: 15_000 });
      await page.goto('/app/card/design');
    }
    await page.reload();
    await expect(page.getByRole('button', { name: `Kind of card: ${name}` })).toBeVisible();
    await page.getByRole('radio', { name: 'Google Wallet' }).or(page.getByRole('button', { name: 'Google Wallet' })).first().click();
    // stamp kinds draw the v4 studio phone (a region), the other kinds the v3 pass figure
    await expect(page.getByRole('figure', { name: /in Google Wallet/ }).or(page.getByRole('region', { name: /^Google Wallet preview/ })).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('Card designer: the Stamps tile label never overlaps its circles (every viewport)', async ({ page, context }) => {
  const s = await seedShop({ config: { stamps: 12 } });
  await signIn(context, s.api);
  await page.goto('/app/card/design');
  // v4 studio bento: the Stamps tile shows its count as a row of pips
  const tile = page.locator('.studio-bento-tile[data-studio-tile="count"]');
  await expect(tile).toBeVisible();
  // the text itself (a Range), not the element boxes: the number's element can be a wide block
  const textBox = (sel: string) => tile.locator(sel).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; });
  const [label, pips, value, box] = await Promise.all([textBox('.studio-tile-label'), tile.locator('.studio-tile-pips').boundingBox(), textBox('strong'), tile.boundingBox()]);
  const hit = (a: any, b: any) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(hit(label, pips), 'label vs circles').toBe(false);
  expect(hit(value, pips), 'number vs circles').toBe(false);
  // the circles stay inside the tile
  expect(pips!.x + pips!.width).toBeLessThanOrEqual(box!.x + box!.width);
  expect(pips!.y + pips!.height).toBeLessThanOrEqual(box!.y + box!.height);
});

test('Card designer: stamps parts change the live preview; colours, background, stamp symbol', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card/design?part=stamps');
  await expect(page.getByRole('heading', { name: 'How many stamps fill the card?' })).toBeVisible();
  await page.getByRole('slider', { name: 'Stamps on a full card' }).fill('10');
  // Google Wallet layout is the default preview (Android first); the count is the pass's "Stamps" field
  const gw = page.getByRole('region', { name: /^Google Wallet preview/ }).first();
  await expect(gw).toContainText(/Stamps\s*3\s*\/\s*10/);
  await page.getByRole('button', { name: 'Apple Wallet' }).first().click();
  await expect(page.getByRole('group', { name: '3 of 10 stamps' })).toBeVisible();
  await page.getByRole('button', { name: 'Google Wallet' }).first().click();
  await page.getByRole('button', { name: 'Next: Reward' }).click();
  await expect(page.getByText('The reward for 10 stamps.')).toBeVisible();
  await page.getByRole('button', { name: 'A free pastry' }).click();
  await page.getByRole('button', { name: 'Next: Gift on the way' }).click();
  await page.getByRole('button', { name: 'Yes, add a gift' }).click();
  await expect(page.getByText('5 of 10, the middle')).toBeVisible();
  await page.getByRole('button', { name: 'Next: Colours' }).click();
  await page.getByRole('radio', { name: 'Navy' }).click();
  await page.getByRole('button', { name: 'Next: Background' }).click();
  await page.getByRole('group', { name: 'Background source' }).getByRole('button', { name: 'Photo or gallery' }).click();
  await page.getByRole('radio', { name: 'Jade CRT', exact: true }).click();
  await page.getByRole('button', { name: 'Next: Stamp' }).click();
  await page.getByRole('group', { name: 'Stamp symbols' }).getByRole('button', { name: 'Scissors' }).click();
  await page.getByRole('button', { name: 'Publish changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published.' })).toBeVisible();
  await page.goto('/app/card');
  // the hub tile reads the reward mid-sentence (shared rewardMidSentence: 'A free pastry' -> 'a free pastry')
  await expect(page.getByRole('link', { name: /What they earn/ })).toContainText('stamps, then a free pastry');
});

test('What they earn, When it is full, Join page, Posters save and preview', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/programs');
  await page.getByRole('button', { name: /Per amount spent/ }).click();
  await expect(page.getByText('1 stamp per €10 spent')).toBeVisible();
  await page.getByRole('group', { name: 'Double stamp days' }).getByRole('button', { name: 'Tue' }).click();
  await expect(page.getByText('Double stamps on Tuesdays')).toBeVisible();
  await page.getByRole('button', { name: 'Save programs' }).click();
  await expect(page.getByText('Saved. Wallet cards update in a minute.')).toBeVisible();
  await page.getByRole('link', { name: /When it is full/ }).click();
  await expect(page).toHaveURL(/\/app\/reward$/);
  // v4 reward editor: effect picker + Play the moment on the phone preview; the Wallet pass itself only changes
  // picture, gets a Rewards field and the pass message
  await expect(page.getByRole('group', { name: 'Celebration effects' }).getByRole('button', { name: 'Confetti' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play the moment' })).toBeVisible();
  await expect(page.getByText(/The stamp picture changes to the full card/)).toBeVisible();
  const pass = page.getByRole('group', { name: 'On their Wallet pass' });
  const box = pass.getByRole('textbox', { name: /^Pass message \d+\/79 characters/ });
  await expect(box).toHaveValue("That's your card full. Your reward is waiting at the counter.");
  await box.fill('Card full! Your free coffee is waiting at the counter, Lena.');
  await expect(pass.getByText(/60\/79 characters — fine; the collapsed alert shows the first 39\./).first()).toBeVisible();
  const phone = page.getByRole('figure', { name: 'Preview on a customer’s phone' });
  await expect(phone).toContainText(/Stamps\s*8\s*\/\s*8/);
  await expect(phone).toContainText('Reward ready');
  // the Google preview echoes the typed pass message as the prototype's Wallet update on the pass (.hp-pass-updates);
  // Apple passes do not get it, so the Apple face does not show it
  await page.getByRole('button', { name: 'Google Wallet', exact: true }).click();
  await expect(phone.locator('.hp-pass-updates')).toContainText('Card full! Your free coffee is waiting at the counter, Lena.');
  await page.getByRole('button', { name: 'Apple Wallet', exact: true }).click();
  await expect(phone.locator('.hp-pass-updates')).toHaveCount(0);
  await pass.getByRole('button', { name: 'Save pass message' }).click();
  await expect(page.getByText('Saved. The next full card gets this message.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: /^Pass message \d+\/79 characters/ })).toHaveValue('Card full! Your free coffee is waiting at the counter, Lena.');
  // too long for a Wallet notification -> Save is blocked
  await page.getByRole('textbox', { name: /^Pass message \d+\/79 characters/ }).fill('x'.repeat(80));
  await expect(page.getByRole('button', { name: 'Save pass message' })).toBeDisabled();
  await page.goto('/app/join-page');
  await page.getByLabel('Headline').fill('Get our coffee card');
  await page.getByRole('checkbox', { name: 'Ask for their email' }).check({ force: true });
  await expect(page.getByRole('region', { name: 'Interactive customer preview' })).toContainText('Email');
  await page.getByRole('button', { name: 'Save join page' }).click();
  await expect(page.getByText('Saved. Your join page shows the new version now.')).toBeVisible();
  await page.goto('/app/poster');
  await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Bold' }).click();
  await page.getByRole('group', { name: 'Format' }).getByRole('button', { name: 'Table tent' }).click();
  await expect(page.getByRole('figure', { name: 'Poster preview' })).toHaveClass(/k-poster--tent/);
});

test('Numbers: period in the URL, KPIs, visit trend, segment links', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Lena', visits: 4 }, { name: 'Tom', visits: 1 }] });
  await signIn(context, s.api);
  await page.goto('/app/numbers');
  await expect(page.getByRole('heading', { level: 1, name: 'Your numbers' })).toBeVisible();
  // design-3 (Ram's report layout): second-visit / paid visits / rewards waiting
  const paid = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Paid visits' }) });
  await expect(paid.locator('strong')).toHaveText('5');
  await expect(paid).toContainText('2 unique customers');
  await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Rewards waiting now' }) })).toBeVisible();
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).click();
  await expect(page).toHaveURL(/days=7/);
  await expect(page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hp-num-trend-total strong')).toHaveText('5');
  await expect(page.getByRole('group', { name: 'Paid visits compared with previous period' }).getByRole('button')).toHaveCount(7);
  await page.getByRole('region', { name: 'Find a customer group' }).getByRole('link', { name: /^Regulars 1/ }).click();
  await expect(page).toHaveURL(/status=regular/);
});

test('Shop hub and every sub-page: details save, reviews, station, friends, team invite + permissions + remove, locations, account, plan', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/shop');
  await page.getByRole('link', { name: /Shop details/ }).click();
  await page.getByLabel('Address').fill('12 Market Street, Ennis');
  await page.getByRole('button', { name: /^More: Average spend per visit in / }).click();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();
  await page.goto('/app/shop');
  await expect(page.getByRole('link', { name: /Shop details/ })).toContainText('12 Market Street, Ennis');
  await page.getByRole('link', { name: /Reviews/ }).click();
  await expect(page.getByText(/No reviews yet/).first()).toBeVisible();
  // ROADMAP-2 Phase 1: every regular is asked (never only happy ones, never rewarded); the old rating-gated copy is gone
  await expect(page.getByRole('switch', { name: /happy customers/i })).toHaveCount(0);
  await expect(page.getByText(/whatever stars they gave/)).toBeVisible();
  await page.getByRole('switch', { name: 'Ask regulars for a Google review' }).click();
  await page.getByPlaceholder('https://g.page/r/…').fill('https://g.page/r/example');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();
  await page.goto('/app/station');
  // v3 counter tablet is live: the button is ready (not pressed here, since it signs this browser out)
  await expect(page.getByRole('button', { name: /Use this device/ })).toBeEnabled();
  await page.goto('/app/friends');
  await page.getByRole('button', { name: 'More: Extra stamps each' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();
  await page.goto('/app/team');
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const link = await page.getByLabel('Invite link').inputValue();
  expect(link).toMatch(/\/invite#/);
  // a staff member accepts, then the owner edits and removes them
  const tok = link.split('#')[1]!;
  const r = await fetch(`${new URL(link).origin}/api/auth/invite/${tok}/accept`, { method: 'POST', headers: { origin: new URL(link).origin, 'content-type': 'application/json' }, body: JSON.stringify({ email: `staff-${Date.now()}@example.test`, password: 'staff-password-1', displayName: 'Aoife' }) });
  expect(r.status).toBe(200);
  await page.reload();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('switch', { name: 'Give bonus stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved\.$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Remove from team' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove from team' }).click();
  await expect(page.getByText('Aoife', { exact: true })).toHaveCount(0);
  await page.goto('/app/locations');
  await page.getByLabel('Map point').fill('53.35, -6.26');
  await page.getByLabel('Lock screen message (preview only)').fill('Coffee time? We are right here.');
  await page.getByRole('button', { name: 'Save locations' }).click();
  await expect(page.getByText('Locations saved.')).toBeVisible();
  await expect(page.getByText('Map point set')).toBeVisible();
  await page.goto('/app/account');
  await expect(page.getByRole('button', { name: 'Change password' })).toBeDisabled();
  await page.goto('/app/billing');
  await expect(page.getByRole('heading', { name: 'Free pilot is active' })).toBeVisible();
});

test('Public join page: shop design, first name + birthday behind consent, then the card', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await context.clearCookies();
  await page.goto(`/j/${s.joinCode}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get your stamp card');
  await page.getByLabel('First name').fill('Lena');
  await expect(page.getByRole('button', { name: 'Get my card' })).toBeDisabled();
  // design-3: the prototype's select-controls draw each select as a button + listbox (the native select stays, hidden)
  const pick = async (label: string, option: string) => {
    await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
    await page.getByRole('listbox', { name: `${label} options` }).getByRole('option', { name: option, exact: true }).click();
    await expect(page.getByRole('button', { name: `${label}: ${option}` })).toBeVisible();
  };
  await expect(page.getByRole('button', { name: /^Birthday, day:/ })).toBeDisabled();
  await page.getByRole('checkbox', { name: /may keep these details/ }).check();
  await pick('Birthday, month', 'April');
  await expect(page.getByRole('button', { name: 'Get my card' })).toBeDisabled();
  await expect(page.getByText('Choose a birthday day, or clear the month to leave it blank.')).toBeVisible();
  await pick('Birthday, day', '4');
  await page.getByRole('button', { name: 'Get my card' }).click();
  await expect(page).toHaveURL(/\/card#/);
  const list = await s.api.call('GET', `/api/t/${s.tid}/members?q=Lena`);
  expect(list.members).toHaveLength(1);
});

for (const [kind, name] of [['stamps', 'Stamps'], ['spin', 'Spin to win'], ['points', 'Points'], ['coupon', 'Coupon']] as const) {
  test(`Onboarding wizard: ${name} end to end, then sign up, land on the card hub, then Today`, async ({ page }) => {
    await page.goto('/create');
    await expect(page.getByRole('heading', { name: /What kind of shop is it/i })).toBeVisible();
    // design-3: Ram's 11 templates, no filter chips in the first-run gallery
    await page.getByTestId('tpl-beauty').click();
    await expect(page).toHaveURL(/\/create\/kind$/);
    await expect(page.getByRole('heading', { name: /Which card/i })).toBeVisible();
    for (let n = 0; n < 8 && (await page.locator('.k-flow-meta h2').textContent()) !== name; n++) await page.getByRole('button', { name: 'Next card' }).click();
    await page.getByRole('button', { name: 'Choose this card' }).click();
    await expect(page).toHaveURL(/\/create\/name$/);
    await expect(page.getByRole('button', { name: /^Next/ })).toBeDisabled();
    await page.getByLabel('Business name').fill(`Lumen ${kind}`);
    await page.getByRole('button', { name: /^Next/ }).click();
    await page.getByRole('button', { name: 'Bring customers back more often' }).click();
    for (let g = 0; g < 6 && !/\/create\/look$/.test(page.url()); g++) await page.getByRole('button', { name: /^Next/ }).click();
    await expect(page).toHaveURL(/\/create\/look$/);
    await page.getByRole('radio', { name: 'Forest' }).click();
    await page.getByRole('button', { name: /^Next/ }).click();
    await expect(page.getByRole('heading', { name: `Where is Lumen ${kind}?` })).toBeVisible();
    await page.getByRole('button', { name: /Skip this/ }).click();
    await page.getByRole('button', { name: /An invitation/ }).click();
    await page.getByRole('button', { name: /Make my card/ }).click();
    await expect(page).toHaveURL(/\/create\/designing$/);
    await expect(page).toHaveURL(/\/create\/save$/, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Your card is ready. Where should we keep it?' })).toBeVisible();
    // the draft survives a reload (localStorage, design data only)
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your card is ready. Where should we keep it?' })).toBeVisible();
    await page.getByLabel(/^Email/).fill(`wiz-${kind}-${Date.now()}@example.test`);
    await page.getByLabel(/^Password/).fill('correct-horse-9');
    const nameField = page.getByLabel('Your name');
    if (await nameField.count()) await nameField.first().fill('Ana');
    await page.getByRole('button', { name: /Create account|Sign up/ }).click();
    await page.getByRole('button', { name: 'Save my card' }).click();
    await expect(page).toHaveURL(/\/app\/card$/); // setup Done lands on the card hub (first setup included)
    await page.goto('/app');
    await expect(page.getByText(`Today at Lumen ${kind}`)).toBeVisible();
  });
}

test('Google preview: the ported studio band previews one, halfway and full (reward ready)', async ({ page, context }) => {
  // design-3 (9614679): the designer's faces draw the prototype's stamp band (renderStampArt), not the Wallet hero PNG.
  // The real Google pass still carries the generated/theme hero (v32.spec.ts (a) checks it answers 200 image/png).
  const s = await seedShop({ config: { stamps: 8, reward: 'A free cut' }, design: { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'rings', symbol: 'scissors' } });
  await signIn(context, s.api);
  await page.goto('/app/card/design');
  await page.locator('[data-card-preview="google"]').click();
  const gw = page.getByRole('region', { name: /^Google Wallet preview/ }).first();
  const band = gw.locator('svg.stamp-panel');
  const show = async (n: number) => {
    await gw.getByRole('button', { name: `Preview ${n} of 8 stamps` }).click();
    await expect(gw.locator('.studio-score')).toHaveAttribute('aria-label', `${n} of 8 stamps`);
    await expect(band).toHaveAttribute('aria-label', `${n} of 8 stamps`);
    await expect(band.locator('g[data-state="filled"]')).toHaveCount(n);
  };
  await show(1);
  await show(4);
  await expect(gw).toContainText(/Stamps\s*4\s*\/\s*8/);
  await show(8);
  await expect(gw).toContainText('Reward ready');
  await expect(page.locator('img[src$=".gif"]')).toHaveCount(0);
  // (the real pass's hero answering 200 image/png for every design is v32.spec.ts (a))
});
