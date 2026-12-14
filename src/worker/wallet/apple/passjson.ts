/**
 * Apple Wallet `storeCard` pass.json builder (v5). Pure function of the SAME design model the Google builder uses
 * (ProgramSnapshot + WalletExtras + MemberSnapshot), so one card design renders in both wallets.
 * Field-by-field mapping and the Apple/Google differences: docs/APPLE-WALLET.md §3.
 *
 * Apple rules applied here (developer.apple.com/documentation/walletpasses/pass, read 14 Dec 2026):
 *  - required keys: description, formatVersion (1), organizationName, passTypeIdentifier, serialNumber, teamIdentifier
 *  - colours are CSS rgb() triples; barcodes[] (the deprecated `barcode` key is not used)
 *  - storeCard front: headerFields, primaryFields, secondaryFields, auxiliaryFields; backFields on the back.
 *    Store cards show a strip image behind the primary field (375 x 144 pt), not Google's hero.
 *  - `changeMessage` with %@ only on the balance (HIG: change messages only for time-critical updates, never marketing)
 *  - locations: up to 10; relevantText for the lock screen
 *  - webServiceURL + authenticationToken (>= 16 chars; ours is 43) enable the update web service
 *  - no NFC (needs an Apple-issued entitlement), no animation (PNG only), no GIF
 */
import type { MemberSnapshot, ProgramSnapshot } from '../provider';
import { programTitle } from '../../../shared/wallet-rules';
import { inkOn } from '../../../shared/schemas/design';

export const APPLE_LIMITS = {
  /** Apple: up to 10 relevant locations. */
  locations: 10,
  /** Fields that reliably fit on a store card front (Apple lays out; extra fields are dropped by Wallet). */
  headerFields: 1,
  primaryFields: 1,
  secondaryFields: 2,
  auxiliaryFields: 2,
  /** Our own cap for back-of-pass text values. */
  backValue: 500,
  /** NFC payload, if ever entitled (Apple: <= 64 bytes). */
  nfcMessageBytes: 64,
  /** authenticationToken: Apple requires >= 16 characters. */
  authTokenMin: 16,
} as const;

export interface AppleConfig {
  passTypeIdentifier: string;
  teamIdentifier: string;
  /** https origin of the PassKit web service, e.g. https://perks.huhbyteai.com/apple (Apple appends /v1/...). */
  webServiceURL: string;
}

export interface AppleField {
  key: string;
  label?: string;
  value: string | number;
  changeMessage?: string;
  textAlignment?: 'PKTextAlignmentLeft' | 'PKTextAlignmentCenter' | 'PKTextAlignmentRight' | 'PKTextAlignmentNatural';
  attributedValue?: string;
  dataDetectorTypes?: string[];
}

export interface PassJson {
  formatVersion: 1;
  passTypeIdentifier: string;
  serialNumber: string;
  teamIdentifier: string;
  organizationName: string;
  description: string;
  logoText?: string;
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  webServiceURL: string;
  authenticationToken: string;
  sharingProhibited: boolean;
  suppressStripShine: boolean;
  voided?: boolean;
  barcodes: { format: 'PKBarcodeFormatQR'; message: string; messageEncoding: 'iso-8859-1'; altText?: string }[];
  locations?: { latitude: number; longitude: number; relevantText?: string }[];
  storeCard: { headerFields: AppleField[]; primaryFields: AppleField[]; secondaryFields: AppleField[]; auxiliaryFields: AppleField[]; backFields: AppleField[] };
}

/** '#1b2a41' -> 'rgb(27, 42, 65)' */
export function rgb(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) throw new RangeError(`not a #rrggbb colour: ${hex}`);
  return `rgb(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)})`;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Image files a pass carries and their pixel sizes at @1x (Apple HIG, store card). @2x/@3x multiply these. */
export const APPLE_IMAGES = {
  'icon.png': { w: 38, h: 38, required: true },
  'logo.png': { w: 160, h: 50, required: false },
  'strip.png': { w: 375, h: 144, required: false },
} as const;

export function buildPassJson(cfg: AppleConfig, p: ProgramSnapshot, m: MemberSnapshot, a: { serialNumber: string; authenticationToken: string; voided?: boolean }): PassJson {
  if (a.authenticationToken.length < APPLE_LIMITS.authTokenMin) throw new RangeError('authenticationToken must be at least 16 characters');
  if (!/^[A-Za-z0-9]+$/.test(a.serialNumber)) throw new RangeError('serialNumber must be alphanumeric');
  const x = p.wallet;
  const bg = x?.cardColor ?? p.accent;
  const fg = inkOn(bg);
  const title = programTitle({ rewardText: p.rewardText, stampsRequired: p.stampsRequired, shopName: p.shopName, wallet: x ? { cardName: x.cardName, kind: x.kind } : null });
  const ready = m.view.rewardsReady > 0;
  const back: AppleField[] = [
    { key: 'reward', label: 'Reward', value: clip(p.rewardText, APPLE_LIMITS.backValue) },
    { key: 'terms', label: 'Terms', value: clip(p.rewardTerms || 'No other terms.', APPLE_LIMITS.backValue) },
  ];
  if (p.bookingUrl) back.push({ key: 'booking', label: 'Book a visit', value: p.bookingUrl, attributedValue: `<a href="${p.bookingUrl}">Book a visit</a>` });
  if (x?.website) back.push({ key: 'website', label: 'Website', value: x.website, dataDetectorTypes: ['PKDataDetectorTypeLink'] });
  if (x?.address) back.push({ key: 'address', label: 'Find us', value: clip(x.address, 160), dataDetectorTypes: ['PKDataDetectorTypeAddress'] });
  if (x?.hours) back.push({ key: 'hours', label: 'Opening hours', value: clip(x.hours, 160) });
  back.push({ key: 'privacy', label: 'Privacy', value: p.privacyUrl, attributedValue: `<a href="${p.privacyUrl}">Privacy notice</a>` });
  back.push({ key: 'card', label: 'Card code', value: m.memberCode });

  const pass: PassJson = {
    formatVersion: 1,
    passTypeIdentifier: cfg.passTypeIdentifier,
    serialNumber: a.serialNumber,
    teamIdentifier: cfg.teamIdentifier,
    organizationName: p.shopName,
    description: `${p.shopName} stamp card`,
    logoText: clip(p.shopName, 20),
    backgroundColor: rgb(bg),
    foregroundColor: rgb(fg),
    labelColor: rgb(fg),
    webServiceURL: cfg.webServiceURL,
    authenticationToken: a.authenticationToken,
    sharingProhibited: true,
    suppressStripShine: true,
    barcodes: [{ format: 'PKBarcodeFormatQR', message: m.memberCode, messageEncoding: 'iso-8859-1', altText: m.memberCode }],
    storeCard: {
      headerFields: [{ key: 'stamps', label: 'Stamps', value: `${m.view.filled}/${m.view.required}`, changeMessage: 'You now have %@ stamps', textAlignment: 'PKTextAlignmentRight' }],
      primaryFields: [{ key: 'title', label: ready ? 'Reward ready' : 'Your card', value: clip(title, 40) }],
      secondaryFields: [
        ...(m.firstName ? [{ key: 'name', label: 'Name', value: clip(m.firstName, 24) }] : []),
        ...(ready ? [{ key: 'rewards', label: 'Rewards', value: m.view.rewardsReady, changeMessage: 'Your reward is ready' }] : []),
      ].slice(0, APPLE_LIMITS.secondaryFields),
      auxiliaryFields: [],
      backFields: back,
    },
  };
  if (a.voided) pass.voided = true;
  const locs = (x?.locations ?? []).slice(0, APPLE_LIMITS.locations);
  if (locs.length) pass.locations = locs.map((l) => ({ latitude: l.latitude, longitude: l.longitude, relevantText: clip(`${p.shopName} is nearby`, 60) }));
  return pass;
}
