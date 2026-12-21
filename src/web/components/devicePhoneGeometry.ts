/**
 * DevicePhone geometry (card spec §1.2–1.3): the numbers DevicePhone.css draws with, in one place so the CSS, the
 * component and the unit test agree. Pure maths, no DOM.
 *
 * Everything is a ratio of the phone's OUTER width (the CSS reads them as `cqi` of the phone's own container), so the
 * frame scales as one object. The screen keeps the device's real CSS viewport aspect (iPhone 390×844, Pixel 412×915);
 * `fit="device"` content is laid out at that viewport and scaled by `scale` = screen width ÷ viewport width.
 */
export type PhoneDevice = 'iphone' | 'pixel';
export type PreviewPlatform = 'apple' | 'google';

export interface DeviceSpec {
  /** CSS viewport the screen stands for (what fit="device" content is laid out at). */
  viewport: { w: number; h: number };
  /** Bezel (metal band + black glass edge) as a share of the outer width. */
  bezel: number;
  /** Outer corner radius as a share of the outer width. */
  radius: number;
  /** Status bar height in viewport px (Dynamic Island iPhones: 54 pt; Pixel: 41 dp with the punch hole). */
  statusBar: number;
  /** Home indicator / gesture bar: width as a share of the screen, height and bottom gap in viewport px. */
  homeBar: { w: number; h: number; bottom: number };
  /** Largest outer width on a roomy screen (spec: 320 px). */
  maxWidth: number;
}

export const DEVICES: Record<PhoneDevice, DeviceSpec> = {
  iphone: { viewport: { w: 390, h: 844 }, bezel: 0.034, radius: 0.172, statusBar: 54, homeBar: { w: 0.34, h: 5, bottom: 8 }, maxWidth: 320 },
  pixel: { viewport: { w: 412, h: 915 }, bezel: 0.028, radius: 0.1375, statusBar: 41, homeBar: { w: 0.28, h: 4, bottom: 6 }, maxWidth: 320 },
};

export interface PhoneGeometry {
  outerW: number;
  outerH: number;
  bezel: number;
  screenW: number;
  screenH: number;
  radius: number;
  screenRadius: number;
  /** screen px per viewport px (the fit="device" transform and every chrome size). */
  scale: number;
  /** Status bar height in screen px. */
  statusBar: number;
}

/** The frame drawn at an outer width (CSS px). */
export function phoneGeometry(device: PhoneDevice, outerW: number): PhoneGeometry {
  const d = DEVICES[device];
  const bezel = outerW * d.bezel;
  const screenW = outerW - 2 * bezel;
  const scale = screenW / d.viewport.w;
  const screenH = d.viewport.h * scale;
  const radius = outerW * d.radius;
  return { outerW, outerH: screenH + 2 * bezel, bezel, screenW, screenH, radius, screenRadius: Math.max(0, radius - bezel), scale, statusBar: d.statusBar * scale };
}

/** Outer height ÷ outer width: the frame's aspect ratio (iPhone ≈ 2.09, Pixel ≈ 2.16). */
export function outerAspect(device: PhoneDevice): number {
  const g = phoneGeometry(device, 1000);
  return g.outerH / g.outerW;
}

/**
 * The outer width the phone takes (spec §1.2): as wide as its column up to 320 px and, on a desktop layout, no taller
 * than the window minus `reserve` px of chrome (header, footer controls), so the whole phone stays in view.
 */
export function phoneWidth(device: PhoneDevice, columnW: number, viewportH: number | null = null, reserve = 168): number {
  const max = DEVICES[device].maxWidth;
  const byHeight = viewportH == null ? Infinity : Math.max(0, viewportH - reserve) / outerAspect(device);
  return Math.max(0, Math.min(columnW, max, byHeight));
}

/** Scale for fit="device" content from the measured screen width (one setProperty per resize). */
export const screenScale = (device: PhoneDevice, screenW: number) => (screenW > 0 ? screenW / DEVICES[device].viewport.w : 0);

/** The device a Wallet preview shows on: Google Wallet on a Pixel, Apple Wallet on an iPhone. */
export const deviceFor = (platform: PreviewPlatform): PhoneDevice => (platform === 'apple' ? 'iphone' : 'pixel');
export const platformFor = (device: PhoneDevice): PreviewPlatform => (device === 'iphone' ? 'apple' : 'google');

/** Status-bar ink for a screen whose top is `hex` (#RRGGBB): light ink on dark tops. Falls back to dark ink. */
export function statusInk(hex: string | null | undefined): 'light' | 'dark' {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return 'dark';
  const [r, g, b] = m[1]!.match(/../g)!.map((x) => parseInt(x, 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // white text wins when it out-contrasts black on this colour
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? 'light' : 'dark';
}

/** The clock the status bar shows: Apple's and Google's marketing times, static so screenshots stay stable. */
export const STATUS_TIME: Record<PhoneDevice, string> = { iphone: '9:41', pixel: '12:30' };
