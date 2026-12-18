/**
 * Card hub fit regression (hub fix, 16 Dec). Every card kind, on the Apple and the Google preview, at the desktop sizes
 * Ram uses (1440×900, 1280×800, 1767×1300, 1920×1080) and on a 390 px phone:
 *  - the preview card sizes to its content: no empty band under the QR / last field (the Apple card used to stretch to
 *    the full lime tile on a tall screen)
 *  - the hub stays inside the screen width (no sideways scroll on a phone)
 * Each case is screenshotted to test-results/hub-fit/<kind>-<platform>-<w>x<h>.png and its measures are written to
 * test-results/hub-fit/results.json. Run on the desktop project only:
 *   npx playwright test e2e/hub-fit.spec.ts --project=desktop
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { seedShop, signIn } from './v2-seed';
import { PROGRAM_KINDS } from '../src/shared/schemas/programs';

const OUT = 'test-results/hub-fit';
const DESKTOP = [[1440, 900], [1280, 800], [1767, 1300], [1920, 1080]] as const;
const PHONE = [[390, 844]] as const;
/** Largest empty band allowed between the card's last content and its bottom edge (CSS px, after the hub's zoom). */
const MAX_GAP = 40;

type Measure = { kind: string; platform: string; size: string; gap: number; faceH: number; overflowX: number; overflowY: number; zoom: string; ok: boolean; shot: string };

/** The visible face (pass or phone) of the hub preview and the empty band under its last in-flow content. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('.card-hub-preview > :is(.studio-phone, .hp-programme-scope)');
    if (!card) return null;
    const big = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.height > 200 && r.width > 180; };
    const face = card.matches('.hp-programme-scope') ? ([...card.querySelectorAll<HTMLElement>('*')].find((e) => big(e) && getComputedStyle(e).borderTopLeftRadius !== '0px') ?? card) : card;
    const fr = face.getBoundingClientRect();
    const bw = parseFloat(getComputedStyle(face).borderBottomWidth) || 0;
    let bottom = fr.top;
    for (const e of face.querySelectorAll<HTMLElement>('*')) {
      if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const cs = getComputedStyle(e);
      if (cs.position === 'absolute' || cs.position === 'fixed' || e.closest('[aria-hidden="true"] svg')) continue; // patterns, glows
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.height > fr.height * 0.6) continue; // wrappers that fill the face
      if (r.top >= fr.bottom - 1) continue; // scrolled below the phone's edge (the Google phone scrolls at real size)
      const leaf = e.children.length === 0 || /^(img|svg|canvas)$/i.test(e.tagName) || (e.innerText ?? '').trim().length > 0;
      if (leaf) bottom = Math.max(bottom, Math.min(r.bottom, fr.bottom));
    }
    const de = document.documentElement;
    const hub = document.querySelector<HTMLElement>('.card-hub');
    return { gap: Math.round(fr.bottom - bw - bottom), faceH: Math.round(fr.height), overflowX: de.scrollWidth - innerWidth, overflowY: de.scrollHeight - innerHeight, zoom: hub?.style.getPropertyValue('--hub-card-zoom') || '1' };
  });
}

const results: Measure[] = [];
const save = () => {
  mkdirSync(OUT, { recursive: true });
  const f = `${OUT}/results.json`;
  const old: Measure[] = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
  const key = (m: Measure) => `${m.kind}|${m.platform}|${m.size}`;
  const map = new Map(old.map((m) => [key(m), m]));
  for (const m of results) map.set(key(m), m);
  writeFileSync(f, JSON.stringify([...map.values()], null, 1));
};

async function runKind(page: Page, kind: string, sizes: readonly (readonly [number, number])[], phone: boolean) {
  const bad: string[] = [];
  for (const platform of ['apple', 'google'] as const) {
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/app/card');
      const btn = page.locator(`[data-hub-preview="${platform}"]`);
      await btn.waitFor({ timeout: 15_000 });
      if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(900); // the hub's fit pass runs again once images (logo, QR) settle
      const m = await measure(page);
      expect(m, 'preview card on the hub').not.toBeNull();
      const shot = `${OUT}/${kind}-${platform}-${w}x${h}.png`;
      await page.screenshot({ path: shot, fullPage: true });
      const ok = m!.gap <= MAX_GAP && (!phone || m!.overflowX <= 1);
      results.push({ kind, platform, size: `${w}x${h}`, ...m!, ok, shot });
      if (!ok) bad.push(`${kind} ${platform} ${w}x${h}: ${m!.gap}px empty under the content, ${m!.overflowX}px sideways overflow`);
    }
  }
  save();
  return bad;
}

test.describe('card hub fit: desktop sizes', () => {
  for (const kind of PROGRAM_KINDS) {
    test(`${kind}: Apple and Google at 1440, 1280, 1767, 1920`, async ({ page, context }) => {
      test.setTimeout(240_000);
      const s = await seedShop({ kind, customers: [{ name: 'Fit Fionn', visits: 1 }] });
      await signIn(context, s.api);
      expect((await runKind(page, kind, DESKTOP, false)).join('\n')).toBe('');
    });
  }
});

test.describe('card hub fit: 390 phone', () => {
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const kind of PROGRAM_KINDS) {
    test(`${kind}: Apple and Google at 390`, async ({ page, context }) => {
      test.setTimeout(180_000);
      const s = await seedShop({ kind, customers: [{ name: 'Fit Fionn', visits: 1 }] });
      await signIn(context, s.api);
      expect((await runKind(page, kind, PHONE, true)).join('\n')).toBe('');
    });
  }
});
