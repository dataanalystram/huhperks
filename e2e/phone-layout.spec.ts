// v3.2 phone layout (Ram's top complaint): every route at 360, 390 and 412 px. Nothing may reach past the right edge
// (html clips overflow-x, so scrollWidth alone hides it: we also measure every element), the bottom nav is on screen
// in the dashboard, and the designer's Background step (whose 76-label slider once forced the page ~1250px wide) fits.
import { expect, test, type Page } from '@playwright/test';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 180_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'width sweep runs once, in the phone project'));

const WIDTHS = [360, 390, 412];

async function rightEdge(page: Page) {
  return page.evaluate(() => {
    const W = window.innerWidth;
    let worst = { right: 0, what: '' };
    for (const e of document.querySelectorAll('body *')) {
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      let clipped = false;
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o !== 'visible') { clipped = true; break; }
      }
      if (!clipped && b.right > worst.right) worst = { right: b.right, what: `${e.tagName}.${String((e as HTMLElement).className)}` };
    }
    return { W, sw: document.documentElement.scrollWidth, ...worst };
  });
}

test('no route overflows sideways at 360/390/412', async ({ page, context }) => {
  await stubTurnstile(context);
  const s = await seedShop({ config: { stamps: 8, reward: 'A free cut' }, design: { cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'scissors' }, customers: [{ name: 'Cian Ó Briain-MacGiollaphádraig', visits: 3 }] });
  await signIn(context, s.api);
  const parts = ['kind', 'stamps', 'reward', 'gift', 'colours', 'background', 'stamp', 'name'];
  const routes = ['/', '/create', '/create/name', '/create/look', '/signin', '/privacy', `/j/${s.joinCode}`, '/station', '/app', '/app/stamp', '/app/customers', `/app/customers/${s.members[0]!.id}`, '/app/campaigns', '/app/card', ...parts.map((p) => `/app/card/design?part=${p}`), '/app/programs', '/app/reward', '/app/join-page', '/app/poster', '/app/numbers', '/app/shop', '/app/settings', '/app/feedback', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing'];
  const bad: string[] = [];
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const r of routes) {
      await page.goto(r);
      await page.waitForLoadState('networkidle').catch(() => {});
      const m = await rightEdge(page);
      if (m.W !== w || m.sw > w || m.right > w + 1) bad.push(`${w} ${r}: innerWidth=${m.W} scrollWidth=${m.sw} widest=${Math.round(m.right)} ${m.what}`);
      if (r.startsWith('/app')) await expect(page.getByRole('navigation', { name: 'Workspace (phone)' }), `${w} ${r} phone nav`).toBeInViewport();
    }
  }
  expect(bad, bad.join('\n')).toEqual([]);
});

// The line intensity slider moved from Background to Colours > Lines and watermark (Card.tsx, colours part).
test('long slider scales stay compact (Colours > line intensity)', async ({ page, context }) => {
  await stubTurnstile(context);
  const s = await seedShop({ design: { pattern: 'rings', background: 'pattern' } });
  await signIn(context, s.api);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/app/card/design?part=colours');
  const ticks = page.getByRole('group', { name: 'Lines and watermark' }).locator('.k-ticks').first();
  await expect(ticks).toBeVisible();
  expect(await ticks.locator('span').count()).toBeLessThanOrEqual(11);
  const m = await rightEdge(page);
  expect(m.right).toBeLessThanOrEqual(361);
});
