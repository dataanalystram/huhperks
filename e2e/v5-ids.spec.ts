/**
 * v5: every button, link and input on every tab carries a stable `data-hp-id` (page.section.element), unique on the
 * page (src/shared/ui-ids.ts, src/web/lib/hp-ids.ts, docs/ANALYTICS-IDS.md). Writes the count per page to
 * test-results/hp-ids-<project>.json for the report.
 */
import { expect, test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { seedShop, signIn } from './v2-seed';
import { stubTurnstile } from './turnstile-stub';

/** Settle without waiting for 'networkidle' forever (sign-in pages keep the Turnstile widget polling). */
async function settle(page: import('@playwright/test').Page) {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
}

const APP = ['/app', '/app/stamp', '/app/customers', '/app/messages', '/app/messages/history?page=1', '/app/card', '/app/card/design', '/app/card/design/stamps', '/app/card/design/colours', '/app/programs', '/app/reward', '/app/join-page', '/app/poster', '/app/numbers', '/app/shop', '/app/settings', '/app/settings/counter', '/app/feedback', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing', '/app/no-such-page'];
const PUBLIC = ['/', '/create', '/signin', '/reset', '/privacy', '/credits', '/no-such-page'];
const RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){2,}$/;

async function audit(page: import('@playwright/test').Page) {
  await page.waitForTimeout(250); // tagger runs in a microtask after each render
  return page.evaluate(() => {
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab], [role=link], [role=checkbox], [role=radio]';
    const els = [...document.querySelectorAll(sel)];
    const missing = els.filter((e) => !e.getAttribute('data-hp-id')).map((e) => e.outerHTML.slice(0, 120));
    const ids = [...document.querySelectorAll('[data-hp-id]')].map((e) => e.getAttribute('data-hp-id')!);
    const seen = new Map<string, number>();
    for (const i of ids) seen.set(i, (seen.get(i) ?? 0) + 1);
    return { total: els.length, explicit: document.querySelectorAll('[data-hp-id]:not([data-hp-derived])').length, missing, dupes: [...seen].filter(([, n]) => n > 1).map(([i]) => i), ids };
  });
}

test('every interactive element on every tab has a unique, well-formed data-hp-id', async ({ page, context }, info) => {
  test.setTimeout(300_000);
  await stubTurnstile(context);
  const counts: Record<string, { total: number; explicit: number }> = {};
  for (const p of PUBLIC) {
    await page.goto(p);
    await settle(page);
    const r = await audit(page);
    expect(r.missing, `${p} missing ids`).toEqual([]);
    expect(r.dupes, `${p} duplicate ids`).toEqual([]);
    for (const id of r.ids) expect(id, `${p} ${id}`).toMatch(RE);
    counts[p] = { total: r.total, explicit: r.explicit };
  }
  const s = await seedShop({ customers: [{ name: 'Ids Ana', visits: 2 }] });
  await signIn(context, s.api);
  for (const p of APP) {
    await page.goto(p);
    await expect(page.locator('main#main')).not.toHaveAttribute('aria-busy', 'true');
    await settle(page);
    const r = await audit(page);
    expect(r.missing, `${p} missing ids`).toEqual([]);
    expect(r.dupes, `${p} duplicate ids`).toEqual([]);
    for (const id of r.ids) expect(id, `${p} ${id}`).toMatch(RE);
    counts[p] = { total: r.total, explicit: r.explicit };
  }
  // the same element keeps the same id across a reload
  await page.goto('/app/stamp');
  const before = await page.locator('[data-hp-id="counter.scan.button"]').count();
  await page.reload();
  expect(await page.locator('[data-hp-id="counter.scan.button"]').count()).toBe(before);
  // analytics events use the same ids
  await page.locator('[data-hp-id="counter.scan.manual-code"]').click().catch(() => undefined);
  const evs = await page.evaluate(() => (window as unknown as { __hpAnalytics?: { id: string }[] }).__hpAnalytics ?? []);
  expect(evs.some((e) => e.id === 'counter.scan.manual-code')).toBe(true);
  mkdirSync('test-results', { recursive: true });
  writeFileSync(`test-results/hp-ids-${info.project.name}.json`, JSON.stringify(counts, null, 1));
});
