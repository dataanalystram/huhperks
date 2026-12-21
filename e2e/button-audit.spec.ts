/**
 * Button and link audit (hub fix, 16 Dec): on every signed-in owner page, the signed-out wizard, the public join page
 * and the customer's card page, click each visible button and link on its own and record where it went or what it did.
 *
 *  - an internal link must land on the URL it names (or the redirect that URL is known to take), with a 200 shell and
 *    no not-found page; an external link must answer below 400; a #hash link must have its target on the page
 *  - a button must do something visible: change the URL, change the page (a panel, a dialog, a pressed state, a status
 *    line), send a request, open a file picker, a print, a share sheet, a download or a new tab. "Nothing" is a dead
 *    button and fails the page.
 *  - a button that removes or ends something must ask first: it opens a confirm, which the audit cancels
 *  - named expectations (EXPECT) are checked exactly: Done on every setup step, the hub tiles, the rail
 *
 * Each page gets its own synthetic shop (the audit may publish, send a test or change a setting on it). Rows go to
 * test-results/button-audit/<page>.json; scripts/button-audit-report.mjs turns them into a table.
 * Run: npx playwright test e2e/button-audit.spec.ts --project=desktop (and phone / iphone).
 */
import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BASE, seedShop, signIn, Api } from './v2-seed';
import { pageFor } from '../src/shared/routes';

type Row = { page: string; hpId: string; label: string; kind: 'link' | 'button'; expected: string; actual: string; status: 'ok' | 'dead' | 'wrong' | '404' | 'error' | 'skipped' };

/** Exact destinations for the controls Ram asked about by name (data-hp-id → path). */
const EXPECT: Record<string, string> = {
  'card.setup.done': '/app/card/design',
  'card.designer.done': '/app/card/design',
  'card.hub.tile.design': '/app/card/design',
  'card.hub.tile.earn': '/app/programs',
  'card.hub.tile.full': '/app/reward',
  'card.hub.tile.join': '/app/join-page',
  'card.hub.tile.print': '/app/poster',
  'nav.rail.counter': '/app/stamp',
};
/** Known redirects: a link to the key lands on the value. */
const REDIRECTS: Record<string, string> = { '/dashboard': '/app', '/app/campaigns': '/app/messages' };
/** Controls that end or remove something: they must open a confirm (cancelled here), never act at once. */
const DESTRUCTIVE = /\b(delete|remove|close (the |my |this )?shop|erase|revoke|leave|cancel plan|end (the )?plan|undo|redeem|forget)\b/i;
/** Not clicked here (own test below, or would end the session for the remaining controls). */
const SKIP = /^(sign out|log out)$/i;

const OUT = 'test-results/button-audit';

async function collect(page: Page) {
  return page.evaluate(() => {
    const vis = (e: Element) => { if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true })) return false; const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05; };
    const els = [...document.querySelectorAll<HTMLElement>('a[href], button, [role="button"], summary, input[type="submit"]')]
      .filter((e) => vis(e) && !e.closest('[inert], [aria-hidden="true"]') && !e.closest('.hp-fitbox-in [aria-hidden="true"]'));
    return els.map((e, i) => {
      e.setAttribute('data-audit-i', String(i));
      const label = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || (e as HTMLInputElement).value || '').replace(/\s+/g, ' ').trim().slice(0, 70);
      return { i, hpId: e.getAttribute('data-hp-id') ?? '', label, tag: e.tagName.toLowerCase(), href: e.getAttribute('href') ?? '', target: e.getAttribute('target') ?? '', invalidForm: e.tagName === 'BUTTON' && (e as HTMLButtonElement).type === 'submit' && !!(e as HTMLButtonElement).form && !(e as HTMLButtonElement).form!.checkValidity(), disabled: (e as HTMLButtonElement).disabled || e.getAttribute('aria-disabled') === 'true', on: e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true' || (e.tagName === 'BUTTON' && e.getAttribute('aria-current') === 'true') };
    });
  });
}

const sig = (c: { hpId: string; label: string; tag: string; href: string }) => `${c.tag}|${c.hpId}|${c.label}|${c.href}`;

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.locator('main#main[aria-busy="true"]').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
}

async function instrument(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    const w = window as any;
    w.__audit = { mut: 0, print: 0, share: 0, clip: 0, open: 0 };
    new MutationObserver((l) => { w.__audit.mut += l.length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    w.print = () => { w.__audit.print++; };
    try { Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { w.__audit.share++; } }); } catch { /* */ }
    try { Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); } catch { /* */ }
    try { const c = navigator.clipboard; if (c) { c.writeText = async () => { w.__audit.clip++; }; (c as any).write = async () => { w.__audit.clip++; }; } } catch { /* */ }
    const o = w.open; w.open = (...a: unknown[]) => { w.__audit.open++; return o ? null : null; };
  });
}

/** What the page looks like to a person: its text, its elements and the open / pressed / expanded state of its controls. */
const fingerprint = (page: Page) => page.evaluate(() => {
  const st = [...document.querySelectorAll('[aria-expanded],[aria-pressed],[aria-selected],[aria-checked],[open],[hidden],[data-state],[aria-busy],input,select,textarea')]
    .map((e) => [e.getAttribute('aria-expanded'), e.getAttribute('aria-pressed'), e.getAttribute('aria-selected'), e.getAttribute('aria-checked'), e.hasAttribute('open'), e.hasAttribute('hidden'), e.getAttribute('data-state'), (e as HTMLInputElement).value ?? ''].join(',')).join('|');
  const playing = `${document.querySelectorAll('[data-skating],[data-playing],[data-animating]').length}/${[...document.querySelectorAll<HTMLElement>('[data-skate-run]')].map((e) => e.dataset.skateRun).join(',')}`;
  const text = document.body.innerText;
  const th = text.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
  return `${playing}:${th}:${document.querySelectorAll('[data-jumped]').length}:${Math.round(scrollY)}:${text.length}:${document.getElementsByTagName('*').length}:${st.length}:${st.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)}`;
});
const markTime = (page: Page) => page.evaluate(() => Number(document.timeline.currentTime ?? 0));
/** Animations that started after t (a replay, a celebration, a tick) */
const startedSince = (page: Page, t: number) => page.evaluate((t0) => document.getAnimations().filter((a) => a.startTime !== null && Number(a.startTime) >= t0 - 1).length, t);

const norm = (u: string) => { const x = new URL(u, BASE); return (x.pathname.replace(/\/+$/, '') || '/') + x.search; };

async function audit(page: Page, ctx: BrowserContext, name: string, url: string, opts: { reloadEach?: boolean } = {}) {
  const rows: Row[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await settle(page);
  const start = norm(page.url());
  const list = await collect(page);
  const seen = new Set<string>();
  let fresh = true;
  for (const c of list) {
    const key = sig(c);
    if (seen.has(key)) continue; // the same control twice (desktop + phone nav copies): audit once
    seen.add(key);
    const row: Row = { page: name, hpId: c.hpId, label: c.label || `(${c.tag} without a label)`, kind: c.tag === 'a' ? 'link' : 'button', expected: '', actual: '', status: 'ok' };
    rows.push(row);
    if (c.disabled) { row.expected = 'disabled until its form is ready'; row.actual = 'disabled'; row.status = 'skipped'; continue; }
    if (SKIP.test(c.label)) { row.expected = 'signs out (own test)'; row.actual = 'see sign-out test'; row.status = 'skipped'; continue; }

    // links that need no click
    if (c.tag === 'a') {
      const href = c.href;
      if (/^(mailto|tel|sms):/.test(href)) { row.expected = href.split(':')[0]!; row.actual = href.replace(/[^:]+:([^?]{0,3}).*/, '$1…'); continue; }
      if (href.startsWith('#')) {
        const ok = href === '#' ? false : await page.locator(href).count().catch(() => 0) > 0;
        row.expected = `target ${href} on the page`; row.actual = ok ? 'target present' : 'no target'; row.status = ok ? 'ok' : 'dead'; continue;
      }
      const abs = new URL(href, page.url());
      if (abs.origin !== new URL(BASE).origin) {
        row.expected = `external ${abs.host}`;
        const r = await page.request.get(abs.toString(), { maxRedirects: 5, timeout: 15_000, failOnStatusCode: false }).catch((e) => ({ status: () => 0, e }));
        const st = r.status();
        row.actual = st ? `HTTP ${st}` : 'unreachable from the test machine';
        row.status = st && st < 400 ? 'ok' : st === 0 ? 'skipped' : (st === 403 || st === 429 || st === 999) ? 'skipped' : 'dead';
        continue;
      }
      const target = REDIRECTS[norm(abs.toString())] ?? norm(abs.toString());
      row.expected = EXPECT[c.hpId] ?? target;
      const http = await page.request.get(abs.toString(), { failOnStatusCode: false });
      if (http.status() >= 400) { row.actual = `HTTP ${http.status()}`; row.status = '404'; continue; }
      if (abs.pathname.startsWith('/app') || abs.pathname === '/' || pageFor(abs.pathname)) { /* SPA page: click it */ } else { row.actual = `HTTP ${http.status()} (file)`; continue; }
    } else if (c.on) {
      // a choice that is already selected (Google Wallet when Google shows, the current tab): pressing it changes nothing
      row.expected = 'already selected: stays as it is'; row.actual = 'selected'; continue;
    } else {
      row.expected = EXPECT[c.hpId] ?? (DESTRUCTIVE.test(c.label) ? 'asks first (confirm)' : 'a visible effect');
    }

    if (!fresh || opts.reloadEach) { await page.goto(url); await settle(page); await collect(page); }
    fresh = false;
    // find the control again by its signature (indexes can move after a reload)
    const again = await page.evaluate((k) => {
      const els = [...document.querySelectorAll<HTMLElement>('[data-audit-i]')];
      const f = els.find((e) => {
        const label = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || (e as HTMLInputElement).value || '').replace(/\s+/g, ' ').trim().slice(0, 70);
        return `${e.tagName.toLowerCase()}|${e.getAttribute('data-hp-id') ?? ''}|${label}|${e.getAttribute('href') ?? ''}` === k;
      });
      return f ? f.getAttribute('data-audit-i') : null;
    }, key);
    if (again === null) { row.actual = 'not found after reload'; row.status = 'skipped'; fresh = true; continue; }
    const el = page.locator(`[data-audit-i="${again}"]`).first();
    await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(150);
    const before = { url: norm(page.url()), dialogs: await page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').count() };
    const fp0 = await fingerprint(page);
    await page.waitForTimeout(300);
    const fpIdle = await fingerprint(page);
    const idleChanges = fp0 !== fpIdle; // the page changes on its own (a ticking clock, a polling list)
    const base1 = await page.evaluate(() => (window as any).__audit.mut as number);
    const t0 = await markTime(page);
    const reqs: string[] = [];
    const onReq = (r: { method(): string; url(): string }) => { const u = new URL(r.url()); if (u.origin === new URL(BASE).origin && u.pathname.startsWith('/api/') && r.method() !== 'GET') reqs.push(`${r.method()} ${u.pathname.replace(/ten_[A-Za-z0-9_-]+/, '<tid>').replace(/\/(mem|crd|cmp|msg)_[A-Za-z0-9_-]+/, '/<id>')}`); };
    page.on('request', onReq);
    let chooser = false, popup = false, download = false;
    const onChooser = () => { chooser = true; }; const onPopup = () => { popup = true; }; const onDl = () => { download = true; };
    page.on('filechooser', onChooser); page.on('popup', onPopup); page.on('download', onDl);
    const errBefore = errors.length;
    try {
      await el.scrollIntoViewIfNeeded({ timeout: 3000 });
      await el.click({ timeout: 4000 });
    } catch (e) {
      row.actual = `could not click: ${(e as Error).message.split('\n')[0]!.slice(0, 90)}`; row.status = 'dead';
      page.off('request', onReq); page.off('filechooser', onChooser); page.off('popup', onPopup); page.off('download', onDl);
      fresh = false; await page.goto(url); await settle(page); await collect(page); continue;
    }
    await page.waitForTimeout(900);
    const after = await page.evaluate(() => ({ ...(window as any).__audit }));
    page.off('request', onReq); page.off('filechooser', onChooser); page.off('popup', onPopup); page.off('download', onDl);
    const nowUrl = norm(page.url());
    const dialogs = await page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').count();
    const notFound = await page.locator('[data-hp-section="not-found"]').count();
    const effects: string[] = [];
    if (nowUrl !== before.url) effects.push(`→ ${nowUrl}`);
    if (dialogs > before.dialogs) effects.push('opens a dialog');
    if (reqs.length) effects.push(reqs.slice(0, 2).join(', '));
    if (chooser) effects.push('opens a file picker');
    if (popup || after.open) effects.push('opens a new tab');
    if (download) effects.push('downloads a file');
    if (after.print) effects.push('prints');
    if (after.share) effects.push('opens the share sheet');
    if (after.clip) effects.push('copies');
    const mut = after.mut - base1;
    const fp1 = await fingerprint(page);
    if (!effects.length && fp1 !== fpIdle && !idleChanges) effects.push('changes the page');
    if (!effects.length && fp1 !== fpIdle && idleChanges && mut > 0) effects.push('changes the page (page also updates by itself)');
    if (!effects.length && (await startedSince(page, t0)) > 0) effects.push('plays an animation');
    // a submit button on an empty form: the browser shows its own "fill in this field" message (not in the DOM)
    if (!effects.length && c.invalidForm) effects.push('the browser asks for the required fields');
    row.actual = effects.join('; ') || 'nothing happened';
    if (errors.length > errBefore) { row.status = 'error'; row.actual += ` (page error: ${errors[errors.length - 1]!.slice(0, 80)})`; }
    else if (notFound) row.status = '404';
    else if (c.tag === 'a' || EXPECT[c.hpId]) {
      const want = row.expected;
      row.status = nowUrl === want || nowUrl.split('?')[0] === want ? 'ok' : (nowUrl === before.url && !effects.length ? 'dead' : 'wrong');
      if (c.target === '_blank' && (popup || after.open)) row.status = 'ok';
    } else if (row.expected === 'asks first (confirm)') {
      row.status = dialogs > before.dialogs || /confirm|sure/i.test(await page.locator('body').innerText().catch(() => '')) ? 'ok' : effects.length ? 'wrong' : 'dead';
    } else row.status = effects.length ? 'ok' : 'dead';
    // cancel anything it opened, then start the next control from a clean page when this one changed it
    if (dialogs > before.dialogs) { await page.keyboard.press('Escape').catch(() => {}); }
    fresh = nowUrl === before.url && dialogs === 0 && effects.length === 0;
    if (!fresh) { await page.goto(url); await settle(page); await collect(page); fresh = true; }
  }
  mkdirSync(OUT, { recursive: true });
  const proj = test.info().project.name;
  writeFileSync(`${OUT}/${proj}-${name.replace(/[^a-z0-9]+/gi, '-')}.json`, JSON.stringify({ page: name, url: start, rows }, null, 1));
  return rows;
}

function report(rows: Row[]) {
  const bad = rows.filter((r) => r.status !== 'ok' && r.status !== 'skipped');
  return bad.map((r) => `${r.page} | ${r.hpId || '-'} | ${r.label} | expected ${r.expected} | got ${r.actual} | ${r.status}`).join('\n');
}

const OWNER_PAGES: [string, string | ((s: Awaited<ReturnType<typeof seedShop>>) => string)][] = [
  ['Today', '/app'],
  ['Counter', '/app/stamp'],
  ['Customers', '/app/customers'],
  ['Customer detail', (s) => `/app/customers/${s.members[0]!.id}`],
  ['Messages', '/app/messages'],
  ['Message history', '/app/messages/history'],
  ['Card hub', '/app/card'],
  ['Designer', '/app/card/design'],
  ['Designer part (stamps)', '/app/card/design/stamps'],
  ['Kind picker', '/app/card/design/kind'],
  ['Setup step 1 (visit pack)', '/app/card/setup/visit_pack'],
  ['Setup step 2 (visit pack)', '/app/card/setup/visit_pack/2'],
  ['Setup review (visit pack)', '/app/card/setup/visit_pack/review'],
  ['Setup step 1 (challenge)', '/app/card/setup/challenge'],
  ['What they earn', '/app/programs'],
  ['Reward', '/app/reward'],
  ['Join page settings', '/app/join-page'],
  ['Posters', '/app/poster'],
  ['Numbers', '/app/numbers'],
  ['Shop', '/app/shop'],
  ['Settings', '/app/settings'],
  ['Settings: counter', '/app/settings/counter'],
  ['Settings: close', '/app/settings/close'],
  ['Reviews', '/app/feedback'],
  ['Counter tablet', '/app/station'],
  ['Bring a friend', '/app/friends'],
  ['Team', '/app/team'],
  ['Locations', '/app/locations'],
  ['Account', '/app/account'],
  ['Plan', '/app/billing'],
];

for (const [name, url] of OWNER_PAGES) {
  test(`audit: ${name}`, async ({ page, context }) => {
    test.setTimeout(420_000);
    await instrument(context);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const s = await seedShop({ customers: [{ name: 'ram prasad tws', visits: 3 }, { name: 'Audit Ana', visits: 1 }] });
    await signIn(context, s.api);
    const rows = await audit(page, context, name, typeof url === 'string' ? url : url(s));
    expect(rows.length, 'controls found').toBeGreaterThan(0);
    expect(report(rows), 'every control works').toBe('');
  });
}

test('audit: Wizard (signed out)', async ({ page, context }) => {
  test.setTimeout(300_000);
  await instrument(context);
  await page.goto('/create/name');
  await page.evaluate(() => localStorage.removeItem('huhperks.wizard.v2'));
  const rows = await audit(page, context, 'Wizard: name', '/create/name');
  expect(report(rows)).toBe('');
});

test('audit: public join page and the customer card page', async ({ page, context }) => {
  test.setTimeout(300_000);
  await instrument(context);
  const s = await seedShop({ customers: [{ name: 'Card Cian', visits: 2 }] });
  const rows = await audit(page, context, 'Join page (public)', `/j/${s.joinCode}`);
  // the customer's own card: this device holds the card link (as after joining)
  const m = s.members[0]!;
  await page.goto('/');
  await page.evaluate(([code, tok]) => localStorage.setItem('huhperks.cards.v1', JSON.stringify({ [code!]: tok })), [s.joinCode, m.token]);
  rows.push(...(await audit(page, context, 'Customer card', `/card`)));
  expect(report(rows)).toBe('');
});

test('Done on every setup step lands on the card hub (stepper, designer, wizard)', async ({ page, context }) => {
  test.setTimeout(180_000);
  const s = await seedShop();
  await signIn(context, s.api);
  // stepper, first setup of another kind
  await page.goto('/app/card/setup/coupon');
  await page.locator('[data-hp-id="card.setup.done"]').click();
  await expect(page).toHaveURL(/\/app\/card$/, { timeout: 15_000 });
  // stepper, a later step of the same kind
  await page.goto('/app/card/setup/coupon/2');
  await page.locator('[data-hp-id="card.setup.done"]').click();
  await expect(page).toHaveURL(/\/app\/card$/, { timeout: 15_000 });
  // designer: back to Stamps from another kind is a first setup too, and still goes to the hub (never the reward moment)
  // (the shop is a coupon card now: pick Stamps in the kind picker, which opens the designer on the stamp card)
  await page.goto('/app/card/design/kind');
  await page.locator('[data-studio-kind-dot="0"]').click();
  await page.locator('[data-studio-kind-action]').click();
  await expect(page).toHaveURL(/\/app\/card\/design\/[a-z]+$/, { timeout: 15_000 });
  const done = page.locator('[data-hp-id="card.designer.done"]').first();
  await done.click();
  await expect(page).toHaveURL(/\/app\/card$/, { timeout: 15_000 });
  const p = await s.api.call('GET', `/api/t/${s.tid}/program`);
  expect((p.program?.revision ?? p.revision).kind).toBe('stamps');
});

test('rail items and sign out', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card');
  // the rail shows on desktop only; on a phone its copy stays in the page, hidden (phone nav is audited on each page)
  await page.locator('main#main').waitFor();
  const items = page.locator('[data-hp-id^="nav.rail."]:not([data-hp-id="nav.rail.toggle"]):not([data-hp-id="nav.rail.sign-out"])').filter({ visible: true });
  const n = await items.count();
  test.skip(n === 0, 'no rail on this screen size (phone nav is audited on each page)');
  const hrefs: string[] = [];
  for (let i = 0; i < n; i++) hrefs.push((await items.nth(i).getAttribute('href'))!);
  for (const h of hrefs) {
    await page.goto('/app/card');
    await page.locator(`[data-hp-id^="nav.rail."][href="${h}"]`).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`${h.replace(/\//g, '\\/')}$`));
    await expect(page.locator('[data-hp-section="not-found"]')).toHaveCount(0);
  }
  await page.goto('/app/card');
  await page.locator('[data-hp-id="nav.rail.sign-out"]').click();
  await expect(page).not.toHaveURL(/\/app/, { timeout: 10_000 });
  const me = await (await page.request.get('/api/auth/me')).json();
  expect(me.user ?? null).toBeNull();
  void Api;
});
