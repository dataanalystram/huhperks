import { describe, expect, it } from 'vitest';
import { PROGRAM_KINDS, defaultKindConfig, parseKindConfig, prizeChances, stampsRequiredFor } from '../../src/shared/schemas/programs';
import { contrast } from '../../src/shared/logoColours';
import { inkOn, parseDesign } from '../../src/shared/schemas/design';
import { campaignDraft, defaultSettings, joinDetails, linkInput, menuItem, parseModule, parseSection } from '../../src/shared/schemas/settings';

describe('program kind configs', () => {
  it('every kind has valid defaults', () => {
    for (const k of PROGRAM_KINDS) expect(parseKindConfig(k, {}).ok).toBe(true);
  });
  it('stamps: 4..12, gift defaults to the middle and must sit before the last stamp', () => {
    expect(parseKindConfig('stamps', { stamps: 3 }).ok).toBe(false);
    expect(parseKindConfig('stamps', { stamps: 13 }).ok).toBe(false);
    const g = parseKindConfig('stamps', { stamps: 8, gift: { on: true, text: 'A cookie' } });
    expect(g.ok && g.value.gift.atStamp).toBe(4);
    expect(parseKindConfig('stamps', { stamps: 8, gift: { on: true, text: 'A cookie', atStamp: 8 } }).ok).toBe(false);
  });
  it('earn rules: double days and cooldown are bounded', () => {
    expect(parseKindConfig('stamps', { earn: { doubleDays: [2], cooldownHours: 4 } }).ok).toBe(true);
    expect(parseKindConfig('stamps', { earn: { doubleDays: [7] } }).ok).toBe(false);
    expect(parseKindConfig('stamps', { earn: { cooldownHours: 100 } }).ok).toBe(false);
  });
  it('spin: 2..6 prizes and displayed chances reflect the exact draw weights', () => {
    expect(parseKindConfig('spin', { prizes: [{ title: 'One' }] }).ok).toBe(false);
    const c = defaultKindConfig('spin');
    const p = prizeChances(c.prizes);
    expect(p).toEqual([72.7, 18.2, 9.1]);
    expect(prizeChances(Array.from({ length: 6 }, (_, index) => ({ title: String(index), odds: 'sometimes' })))).toEqual(Array(6).fill(16.7));
  });
  it('levels must climb; first level starts at 0', () => {
    expect(parseKindConfig('levels', { levels: [{ name: 'A', after: 0 }, { name: 'B', after: 0 }] }).ok).toBe(false);
    expect(parseKindConfig('levels', { levels: [{ name: 'A', after: 1 }, { name: 'B', after: 5 }] }).ok).toBe(false);
  });
  it('money is integer cents', () => {
    expect(parseKindConfig('visit_pack', { priceCents: 12.5 }).ok).toBe(false);
    expect(parseKindConfig('prepaid', { bonusPercent: 12 }).ok).toBe(false);
  });
  it('rejects markup in text', () => {
    expect(parseKindConfig('coupon', { offer: '<b>x</b>' }).ok).toBe(false);
  });
  it('stamps_required projection stays inside the v1 ledger range', () => {
    for (const k of PROGRAM_KINDS) {
      const n = stampsRequiredFor(k, defaultKindConfig(k));
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(20);
    }
  });
});

describe('design', () => {
  it('normalises colours and rejects bad ones', () => {
    const d = parseDesign({ cardColor: '#1b2a41' });
    expect(d.ok && d.value.cardColor).toBe('#1B2A41');
    expect(parseDesign({ cardColor: 'red' }).ok).toBe(false);
    expect(parseDesign({ pattern: 'checkers' }).ok).toBe(false);
  });
  it('picks readable ink', () => {
    expect(inkOn('#111111')).toBe('#FFFFFF');
    expect(inkOn('#F6F4EE')).toBe('#111111');
    expect(inkOn('#777777')).toBe('#000000');
    for (let channel = 0; channel < 256; channel++) {
      const pair = channel.toString(16).padStart(2, '0');
      const background = `#${pair.repeat(3)}`;
      expect(contrast(background, inkOn(background)), background).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('settings, campaigns, modules, menus, customers', () => {
  it('defaults parse', () => {
    const s = defaultSettings();
    expect(s.money.avgSpendCents).toBe(1200);
    expect(s.join_page.askEmail).toBe(false);
  });
  it('review link must be https', () => {
    expect(parseSection('reviews', { googleLink: 'http://x.test' }).ok).toBe(false);
    expect(parseSection('reviews', { googleLink: 'https://g.page/r/abc' }).ok).toBe(true);
  });
  it('campaign draft: message required, repeat rule grammar', () => {
    expect(campaignDraft.safeParse({ message: '' }).success).toBe(false);
    expect(campaignDraft.safeParse({ message: 'Hi', repeatRule: 'weekly:MO,FR@10:00' }).success).toBe(true);
    expect(campaignDraft.safeParse({ message: 'Hi', repeatRule: 'daily' }).success).toBe(false);
  });
  it('wifi module needs an SSID; links need https', () => {
    expect(parseModule('wifi', {}).ok).toBe(false);
    expect(parseModule('wifi', { ssid: 'Cafe Guest', password: 'pw' }).ok).toBe(true);
    expect(linkInput.safeParse({ kind: 'booking', label: 'Book', url: 'javascript:alert(1)' }).success).toBe(false);
  });
  it('menu item allergens come from the 14 EU allergens', () => {
    expect(menuItem.safeParse({ name: 'Scone', priceCents: 350, allergens: ['gluten', 'milk', 'eggs'] }).success).toBe(true);
    expect(menuItem.safeParse({ name: 'Scone', allergens: ['kiwi'] }).success).toBe(false);
  });
  it('join details need consent before keeping a name or birthday', () => {
    expect(joinDetails.safeParse({ firstName: 'Lena' }).success).toBe(false);
    expect(joinDetails.safeParse({ firstName: 'Lena', consent: true }).success).toBe(true);
    expect(joinDetails.safeParse({}).success).toBe(true);
    expect(joinDetails.safeParse({ consent: true, birthdayMonth: 2, birthdayDay: 30 }).success).toBe(false);
    expect(joinDetails.safeParse({ consent: true, birthdayMonth: 2 }).success).toBe(false);
  });
});
