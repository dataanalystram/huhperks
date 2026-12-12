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

export function heroUrl(origin: string, theme: WalletTheme, earned: number): string {
  if (!Number.isInteger(earned) || earned < 0 || earned > theme.match.stamps) throw new RangeError(`earned must be 0..${theme.match.stamps}`);
  return `${origin}${theme.path}/${stripFile(earned)}`;
}

export const badgeUrl = (origin: string, theme: WalletTheme) => `${origin}${theme.path}/badge.png`;

/**
 * heroImage for a balance, with the same guard as chatgpt/wallet-layering's artworkPatch(): only the matching public
 * HTTPS PNG (no credentials, query or fragment; the file name must be the strip for exactly this balance).
 */
export function heroImage(imageUrl: string, theme: WalletTheme, earned: number) {
  const u = new URL(imageUrl);
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !u.pathname.endsWith(`/${stripFile(earned)}`)) {
    throw new Error('Expected the matching public HTTPS PNG.');
  }
  return {
    sourceUri: { uri: u.href },
    contentDescription: { defaultValue: { language: 'en', value: `${earned} of ${theme.match.stamps} ${theme.unit}` } },
  };
}
