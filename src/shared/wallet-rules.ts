import { NEW_SHOP_CURRENCY } from './locale-defaults';
/**
 * Google Wallet loyalty pass rules from Google's own guidance, shared by the Worker (class/object builders, message
 * sending) and the web app (Messages composer counter). Sources:
 *   https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines  (Pass creation guidelines)
 *   https://developers.google.com/wallet/retail/loyalty-cards/resources/template          (templates, field references)
 * Every limit is "less than" as Google writes it, so the maximum allowed length is limit - 1.
 */

export const WALLET_LIMITS = {
  /** Title label (programName) < 47 characters */
  title: 47,
  /** Field/title label (e.g. "Stamps") < 20 characters */
  label: 20,
  /** Field data (e.g. "2/8", a first name) < 15 characters */
  value: 15,
  /** Notification title < 29 characters */
  notifyTitle: 29,
  /** Notification body: < 40 collapsed, < 80 expanded */
  notifyCollapsed: 40,
  notifyExpanded: 80,
  /** Modules per pass (class + object together) */
  textModules: 2,
  infoModules: 2,
  linkUris: 4,
  imageModules: 1,
  /** Google: at most 3 notifying (TEXT_AND_NOTIFY) messages per pass in 24 h; later ones are added as TEXT */
  notifyPerDay: 3,
} as const;

/** Clamp to the "< limit" rule, adding an ellipsis when cut. */
export function fit(s: string, limit: number): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length < limit ? t : `${t.slice(0, limit - 2).trimEnd()}…`;
}

/** Google: "Write headings, labels, and names in title case, so that each word starts with a capital letter." */
export function isTitleCase(s: string): boolean {
  return s.split(/\s+/).filter(Boolean).every((w) => /^[A-Z0-9€£$]/.test(w));
}

/** Link schemes that get Google's link / map / phone / mail icon. */
export const LINK_SCHEME = /^(https?:|tel:|mailto:)/i;

/** Google's recommended pass background colours. */
export const GOOGLE_PALETTE = [
  '#1a1a1a', '#677088', '#e8eaed', '#f8f9fa', '#ffffff', '#d6322d', '#f78f48', '#f9bb2d',
  '#1e7e3b', '#216acf', '#9147df', '#fce8e6', '#e6fffa', '#e8f0fe',
] as const;

const rgb = (hex: string) => hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16));

export function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/**
 * Google's "vibrant zone": high-saturation mid-lightness colours such as neon green #00FF00 or electric cyan #00FFFF,
 * which strain the eye and make text vanish. Our threshold: saturation >= 0.85 with lightness 0.40..0.75, except the
 * colours Google itself recommends (its yellow and orange sit inside that band).
 */
export function isVibrant(hex: string): boolean {
  if ((GOOGLE_PALETTE as readonly string[]).includes(hex.toLowerCase())) return false; // Google's own picks are fine
  const { s, l } = hsl(hex);
  return s >= 0.85 && l >= 0.4 && l <= 0.75;
}

/** Nearest colour from Google's recommended palette (weighted RGB distance). */
export function nearestPalette(hex: string): string {
  const [r, g, b] = rgb(hex) as [number, number, number];
  let best: string = GOOGLE_PALETTE[0], bestD = Infinity;
  for (const p of GOOGLE_PALETTE) {
    const [pr, pg, pb] = rgb(p) as [number, number, number];
    const rm = (r + pr) / 2;
    const d = (2 + rm / 256) * (r - pr) ** 2 + 4 * (g - pg) ** 2 + (2 + (255 - rm) / 256) * (b - pb) ** 2;
    if (d < bestD) (bestD = d), (best = p);
  }
  return best;
}

/** hexBackgroundColor for a shop colour: kept when readable, snapped to Google's palette when it is in the vibrant zone. */
export function walletBackground(hex: string): string {
  const h = hex.toLowerCase();
  return isVibrant(h) ? nearestPalette(h) : h;
}

function moneyWhole(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${n} ${currency}`;
  }
}

export interface OfferLike { kind: 'percent_off' | 'amount_off' | 'free_item' | 'bonus_stamps'; value: number; onWhat?: string; lastDay: string }

/** Short offer line used in the notification body, e.g. "20% off, until 31 Dec". */
export function offerShort(o: OfferLike | null, currency: string = NEW_SHOP_CURRENCY): string {
  if (!o) return '';
  const on = o.onWhat ? ` ${o.onWhat}` : '';
  const what = o.kind === 'percent_off' ? `${o.value}% off${on || ' your visit'}` : o.kind === 'amount_off' ? `${moneyWhole(o.value, currency)} off${on || ' your visit'}` : o.kind === 'free_item' ? `Free${on || ' treat'}` : `${o.value} bonus stamp${o.value === 1 ? '' : 's'}`;
  const [y, mo, d] = o.lastDay.split('-').map(Number);
  const until = new Date(Date.UTC(y!, mo! - 1, d!)).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${what}, until ${until}`;
}

/** The notification body exactly as it is sent: the message, then the offer line. Must stay < 80 characters. */
export function notificationBody(message: string, offer: OfferLike | null, currency?: string): string {
  const m = message.trim().replace(/\s+/g, ' ');
  const o = offerShort(offer, currency);
  if (!o) return m;
  if (!m) return o;
  return /[.!?…]$/.test(m) ? `${m} ${o}` : `${m}. ${o}`;
}

/** Notification title: the shop name, fitted to < 29 characters. */
export const notificationTitle = (shopName: string) => fit(shopName || 'Your card', WALLET_LIMITS.notifyTitle);

/**
 * Short program title for the pass headline (programName): the owner's card name when it is not just the shop name
 * again (Google: no repetition of the issuer name), else "Free cut after 8" from the reward. Shared by the Worker's
 * class body and the web previews, so the preview headline is the pass headline.
 */
export function programTitle(p: { rewardText: string; stampsRequired: number; shopName?: string; wallet?: { cardName?: string | null; kind?: string; challenge?: { days: number } } | null }): string {
  const own = p.wallet?.cardName?.trim();
  const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, ' ') === b.toLowerCase().replace(/\s+/g, ' ');
  if (own && !(p.shopName && same(own, p.shopName.trim()))) return fit(own, WALLET_LIMITS.title);
  // design-2: each kind has its own title rule. Only stamp-like kinds and Challenge count something ("after N");
  // a count that is missing, zero or not a number never reaches the title ("after 0" was leaking into other kinds).
  const kind = p.wallet?.kind ?? 'stamps';
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const r = (p.rewardText ?? '').trim().replace(/^(a|an|one)\s+/i, '').replace(/[.!]+$/, '');
  const name = r ? `${r.charAt(0).toUpperCase()}${r.slice(1)}` : (p.shopName ?? '').trim() || 'Loyalty card';
  if (kind === 'spin') { const k = n(p.stampsRequired); return fit(k ? `Spin to win after ${k}` : 'Spin to win', WALLET_LIMITS.title); }
  if (kind === 'challenge') { const d = n(p.wallet?.challenge?.days ?? p.stampsRequired); return fit(r && d ? `${name} after ${d} days` : name, WALLET_LIMITS.title); }
  if (kind === 'stamps') { const k = n(p.stampsRequired); return fit(r && k ? `${name} after ${k}` : name, WALLET_LIMITS.title); }
  return fit(name, WALLET_LIMITS.title);
}

/**
 * Name for the pass (accountName): first name plus last initial when the customer gave more than one word
 * ("Ram Somaraju" -> "Ram S."), else the first name; < 15 characters (Google's field-data limit); null hides the field.
 * Punctuation typed with the name is dropped (N12: "ra," showed with its trailing comma).
 */
export function passFirstName(raw: string | null | undefined): string | null {
  const words = (raw ?? '')
    .normalize('NFC')
    .split(/[\s,;]+/)
    .map((w) => w.replace(/[^\p{L}\p{M}\p{N}'’-]/gu, '').replace(/^['’-]+|['’-]+$/g, ''))
    .filter(Boolean);
  const first = words[0];
  if (!first) return null;
  const cap = (w: string) => w.charAt(0).toLocaleUpperCase() + w.slice(1);
  const max = WALLET_LIMITS.value - 1;
  const initial = words.length > 1 ? words[words.length - 1]!.charAt(0).toLocaleUpperCase() : '';
  const full = initial ? `${cap(first)} ${initial}.` : cap(first);
  return full.length <= max ? full : cap(first).slice(0, max);
}

export type EarnModel = 'per_visit' | 'per_item' | 'per_amount';

/**
 * The Reward line on the pass and in previews (N12): says how stamps are earned instead of always "paid visits".
 * per_visit "A free coffee after 8 visits"; per_item "... after 8 stamps. One stamp per item bought.";
 * per_amount "... after 8 stamps. One stamp for every €10 spent."; Challenge "... after 30 days in a row".
 */
export function rewardLine(p: {
  kind?: string | null;
  rewardText: string;
  stampsRequired: number;
  earn?: { model: EarnModel; amountPerStampCents: number } | null;
  currency?: string | null;
  challengeDays?: number | null;
}): string {
  const reward = (p.rewardText ?? '').trim();
  if (p.kind === 'challenge' && p.challengeDays) return `${reward} after ${p.challengeDays} days in a row`;
  if (p.kind && p.kind !== 'stamps' && p.kind !== 'spin') return reward;
  const n = p.stampsRequired;
  const model = p.earn?.model ?? 'per_visit';
  if (model === 'per_item') return `${reward} after ${n} stamps. One stamp per item bought.`;
  if (model === 'per_amount') {
    const amount = Math.max(0, p.earn?.amountPerStampCents ?? 0) / 100;
    let money: string;
    try {
      money = new Intl.NumberFormat('en-IE', { style: 'currency', currency: p.currency || NEW_SHOP_CURRENCY, currencyDisplay: 'narrowSymbol', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
    } catch {
      money = `${amount} ${p.currency || NEW_SHOP_CURRENCY}`;
    }
    return `${reward} after ${n} stamps. One stamp for every ${money} spent.`;
  }
  return `${reward} after ${n} visit${n === 1 ? '' : 's'}`;
}

/**
 * Animated hero: Google's docs prefer PNG and say nothing about animation. HuhPerks only plays the motion GIF in a web
 * preview once it has been SEEN animating on a real Android device (set true after Ram's device test confirms it;
 * docs/GOOGLE-WALLET-SETUP.md section 9). Until then every preview shows the static PNG state change only.
 */
export const HERO_MOTION_CONFIRMED_ON_DEVICE = false;
