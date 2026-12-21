// DevicePhone (card spec §1.2–1.3): the frame geometry and the fit="device" scale the component and its CSS draw with.
import { describe, expect, it } from 'vitest';
import { DEVICES, deviceFor, outerAspect, phoneGeometry, phoneWidth, platformFor, screenScale, statusInk } from '../../src/web/components/devicePhoneGeometry';

describe('DevicePhone geometry', () => {
  it('iPhone at 320 px: ~11 px bezel, ~55 px corners, a 390×844 screen scaled to fit', () => {
    const g = phoneGeometry('iphone', 320);
    expect(g.bezel).toBeCloseTo(10.88, 2);
    expect(g.radius).toBeCloseTo(55.04, 2);
    expect(g.screenRadius).toBeCloseTo(g.radius - g.bezel, 6);
    expect(g.screenW).toBeCloseTo(298.24, 2);
    expect(g.scale).toBeCloseTo(298.24 / 390, 6);
    // the screen keeps the device viewport's aspect exactly
    expect(g.screenH / g.screenW).toBeCloseTo(844 / 390, 9);
    expect(g.outerH).toBeCloseTo(g.screenH + 2 * g.bezel, 9);
    // status bar 54 pt at 390 -> ~41 px on this screen (spec: ≈ 41 px at 300)
    expect(g.statusBar).toBeCloseTo(41.3, 1);
  });

  it('Pixel at 320 px: ~9 px bezel, ~44 px corners, a 412×915 screen', () => {
    const g = phoneGeometry('pixel', 320);
    expect(g.bezel).toBeCloseTo(8.96, 2);
    expect(g.radius).toBeCloseTo(44, 2);
    expect(g.scale).toBeCloseTo(g.screenW / 412, 9);
    expect(g.screenH / g.screenW).toBeCloseTo(915 / 412, 9);
  });

  it('the CSS height caps match the frame aspect (DevicePhone.css .4796 / .4646)', () => {
    expect(1 / outerAspect('iphone')).toBeCloseTo(0.4796, 3);
    expect(1 / outerAspect('pixel')).toBeCloseTo(0.4646, 3);
  });

  it('scales linearly with the outer width', () => {
    for (const d of ['iphone', 'pixel'] as const) {
      const a = phoneGeometry(d, 300), b = phoneGeometry(d, 150);
      expect(b.scale * 2).toBeCloseTo(a.scale, 9);
      expect(b.outerH * 2).toBeCloseTo(a.outerH, 9);
    }
  });

  it('width: the column, at most 320, and on a short window no taller than the window less its chrome', () => {
    expect(phoneWidth('iphone', 360)).toBe(320);
    expect(phoneWidth('iphone', 280)).toBe(280);
    const w = phoneWidth('iphone', 400, 700);
    expect(w).toBeLessThan(320);
    expect(phoneGeometry('iphone', w).outerH).toBeCloseTo(700 - 168, 6);
    expect(phoneWidth('pixel', 400, 2000)).toBe(DEVICES.pixel.maxWidth);
  });

  it('screenScale is screen ÷ viewport width (0 before layout)', () => {
    expect(screenScale('iphone', 390)).toBe(1);
    expect(screenScale('pixel', 206)).toBe(0.5);
    expect(screenScale('iphone', 0)).toBe(0);
  });

  it('Google previews on a Pixel, Apple on an iPhone; status ink follows the top colour', () => {
    expect(deviceFor('google')).toBe('pixel');
    expect(deviceFor('apple')).toBe('iphone');
    expect(platformFor(deviceFor('apple'))).toBe('apple');
    expect(statusInk('#14141A')).toBe('light');
    expect(statusInk('#192a42')).toBe('light');
    expect(statusInk('#EDF0EF')).toBe('dark');
    expect(statusInk('#D5FF39')).toBe('dark');
    expect(statusInk('not a colour')).toBe('dark');
  });
});
