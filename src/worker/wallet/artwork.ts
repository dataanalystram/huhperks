/**
 * Stamp artwork for Google Wallet passes. The images are pre-rendered at build time by scripts/wallet-themes.mjs with
 * the shared Card Studio renderer in chatgpt/wallet-layering (one background, stamps layered per balance, flattened to
 * PNG). The Worker never draws anything: it only picks the versioned, public, immutable PNG for a program's design and
 * the card's current balance, keyed by design + balance (never by member), and builds the heroImage for the object.
 */
import { THEMES } from './themes.generated';

export interface WalletTheme {
  id: string;
  label: string;
  /** public path of the versioned folder, e.g. /brand/wallet/themes/coffee-rings-26d02b57 */
  path: string;
  /** what one stamp is called in the image description ("coffee stamps") */
  unit: string;
  match: { kind: string; symbol: string; stamps: number; cardColor: string; stampColor: string };
  /**
   * Animated reward-ready hero (GIF) in the same folder, for the on-device animation TEST only. Google documents PNG as
   * the preferred hero type and says nothing about animation, so it is never used unless the shop is listed in
   * WALLET_HERO_MOTION_TENANTS (staging) — see docs/GOOGLE-WALLET-SETUP.md section 9.
   */
  motion?: string;
}

export interface ArtworkDesign {
  kind: string;
  symbol: string;
  cardColor: string;
  stampColor: string;
}

/** The theme whose artwork exactly fits this program (kind, symbol, stamp count and both colours), or null. */
export function themeFor(design: ArtworkDesign | null | undefined, stamps: number): WalletTheme | null {
  if (!design) return null;
  return (
    THEMES.find(
      (t) =>
        t.match.kind === design.kind &&
        t.match.symbol === design.symbol &&
        t.match.stamps === stamps &&
        t.match.cardColor === design.cardColor.toUpperCase() &&
        t.match.stampColor === design.stampColor.toUpperCase(),
    ) ?? null
  );
}

export const stripFile = (earned: number) => `huhperks-rings-${String(earned).padStart(2, '0')}.png`;

/** The file shown for a balance: the static PNG, or the theme's motion GIF for a full card when `motion` is asked. */
export function heroFile(theme: WalletTheme, earned: number, motion = false): string {
  return motion && theme.motion && earned === theme.match.stamps ? theme.motion : stripFile(earned);
}

export function heroUrl(origin: string, theme: WalletTheme, earned: number, motion = false): string {
  if (!Number.isInteger(earned) || earned < 0 || earned > theme.match.stamps) throw new RangeError(`earned must be 0..${theme.match.stamps}`);
  return `${origin}${theme.path}/${heroFile(theme, earned, motion)}`;
}

export const badgeUrl = (origin: string, theme: WalletTheme) => `${origin}${theme.path}/badge.png`;

/**
 * heroImage for a balance, with the same guard as chatgpt/wallet-layering's artworkPatch(): only the matching public
 * HTTPS PNG (no credentials, query or fragment; the file name must be the strip for exactly this balance).
 */
export function heroImage(imageUrl: string, theme: WalletTheme, earned: number) {
  const u = new URL(imageUrl);
  const okFile = u.pathname.endsWith(`/${stripFile(earned)}`) || (!!theme.motion && earned === theme.match.stamps && u.pathname.endsWith(`/${theme.motion}`));
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !okFile) {
    throw new Error('Expected the matching public HTTPS PNG.');
  }
  return {
    sourceUri: { uri: u.href },
    contentDescription: { defaultValue: { language: 'en', value: `${earned} of ${theme.match.stamps} ${theme.unit}` } },
  };
}

const THEME_ROOT = '/brand/wallet/themes/';
/**
 * Saved passes must never lose their picture on a deploy. Google keeps the hero/logo URL a pass was last PATCHed with,
 * and a re-render moves a theme to a new hash folder. For a path in an OLDER folder of a theme that still exists
 * (`<theme id>-<8 hex>/<file>`), this returns the same file in the theme's current folder, so the old URL keeps
 * answering 200 image/png (the next sync of the pass moves it to the current URL). Only real artwork names are
 * accepted (badge, a strip for 0..N stamps, the theme's motion file); anything else returns null (404).
 */
export function resolveThemeAsset(pathname: string): string | null {
  if (!pathname.startsWith(THEME_ROOT)) return null;
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)-([0-9a-f]{8})\/([a-z0-9-]+\.(?:png|gif))$/.exec(pathname.slice(THEME_ROOT.length));
  if (!m) return null;
  const [, id, , file] = m;
  const theme = THEMES.find((t) => t.id === id);
  if (!theme) return null;
  const strip = /^huhperks-rings-(\d{2})\.png$/.exec(file!);
  const ok = file === 'badge.png' || (!!theme.motion && file === theme.motion) || (!!strip && Number(strip[1]) <= theme.match.stamps);
  return ok ? `${theme.path}/${file}` : null;
}
