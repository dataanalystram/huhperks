// v3.2: no hardcoded place, currency or palette; the wallet theme table is data.
import { describe, expect, it } from 'vitest';
import { dayStartIn, isTimeZone, zoneParts, isCurrency } from '../../src/shared/tz';
import { celebrationColours, mixHex, rotateHue, PRESETS } from '../../src/shared/schemas/design';
import { moneySection } from '../../src/shared/schemas/settings';
import table from '../../src/themes/wallet-themes.json';
import { THEMES } from '../../src/worker/wallet/themes.generated';

describe('shop time zone', () => {
  it('validates IANA zones and finds the local day start per zone', () => {
    expect(isTimeZone('Europe/Dublin')).toBe(true);
    expect(isTimeZone('America/New_York')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    const now = Date.UTC(2026, 11, 12, 3, 30); // 03:30 UTC
    expect(new Date(dayStartIn('UTC', now)).toISOString()).toBe('2026-12-12T00:00:00.000Z');
    expect(new Date(dayStartIn('America/New_York', now)).toISOString()).toBe('2026-12-11T05:00:00.000Z');
    expect(zoneParts('Asia/Kolkata', now)).toMatchObject({ hour: 9, minute: 0, weekday: 6 });
  });
  it('money settings default to the shop\'s own values and refuse junk', () => {
    expect(moneySection.parse({})).toMatchObject({ timezone: '', currency: '' });
    expect(moneySection.safeParse({ timezone: 'Nowhere/City' }).success).toBe(false);
    expect(moneySection.safeParse({ currency: 'euro' }).success).toBe(false);
    expect(moneySection.parse({ timezone: 'Asia/Kolkata', currency: 'INR' })).toMatchObject({ timezone: 'Asia/Kolkata', currency: 'INR' });
    expect(isCurrency('GBP')).toBe(true);
  });
});

describe('celebration colours come from the card', () => {
  it('every colour is derived from the two card colours', () => {
    for (const p of PRESETS) {
      const pal = celebrationColours(p.card, p.stamp);
      expect(pal[0]).toBe(p.stamp);
      expect(pal).toHaveLength(6);
      for (const c of pal) expect(c).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(celebrationColours('#111111', '#B8F000')).not.toEqual(celebrationColours('#1B2A41', '#E9B44C'));
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(rotateHue('#FF0000', 120)).toBe('#00FF00');
  });
});

describe('wallet theme table', () => {
  it('the generated manifest matches the data table row for row', () => {
    expect(THEMES.map((t) => t.id)).toEqual(table.themes.map((t) => t.id));
    for (const row of table.themes) {
      const t = THEMES.find((x) => x.id === row.id)!;
      expect(t.match).toEqual(row.match);
      expect(t.unit).toBe(row.unit);
      expect(Boolean(t.motion)).toBe(row.motionTest);
    }
  });
});
