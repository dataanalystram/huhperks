import { genFile, genVersion, parseGenFile, type GenSpec, type GenVersion } from '../../shared/card-scene';
import { BACKGROUNDS, PHOTOS, PATTERNS, cardDesign } from '../../shared/schemas/design';
import { normaliseStampEdge } from '../../shared/stamp-edge';
import { challengeProgress, protoDesign, renderStampArt } from '../../shared/proto-card';
import type { WalletExtras } from './provider';

export const GOOGLE_ART_ROOT = '/brand/wallet/gen/google-v1/';
const KINDS = ['challenge', 'stamps', 'spin'] as const;
const STATES = ['check', 'counted', 'pending', 'closed', 'ready', 'redeemed', 'broken'] as const;
type Kind = (typeof KINDS)[number];
export type GoogleArtStatus = (typeof STATES)[number];

export function googleArtworkUrl(origin: string, kind: Kind, spec: GenSpec, art?: WalletExtras['googleArt'], status: GoogleArtStatus = 'check', giftAt?: number) {
  const pattern = art?.pattern ?? BACKGROUNDS.patterns.find(p => p.generator === spec.pattern)?.id ?? 'rings';
  const base = (art?.base ?? '#' + spec.card).slice(1).toLowerCase();
  const photo = art?.photo ? art.photo.id + '~' + art.photo.shade + '~' + art.photo.crop : '-';
  const path = [kind, status, pattern, base, normaliseStampEdge(art?.edge), photo, genVersion(spec), genFile(spec), ...(giftAt ? ['gift-' + giftAt] : [])].join('/');
  return origin + GOOGLE_ART_ROOT + path;
}

/** Nothing identifying a customer is in this cache key. Reject arbitrary URLs, SVG, oversized layouts and asset paths. */
export function googleArtRequest(path: string) {
  if (!path.startsWith(GOOGLE_ART_ROOT) || path.length > 255) return null;
  const [kind, status, pattern, base, edge, photo, version, file, gift, ...rest] = path.slice(GOOGLE_ART_ROOT.length).split('/');
  if (rest.length || !KINDS.includes(kind as Kind) || !STATES.includes(status as GoogleArtStatus)
    || !PATTERNS.includes(pattern!) || !/^[0-9a-f]{6}$/.test(base ?? '') || edge !== normaliseStampEdge(edge)
    || !['v1', 'v2', 'v3', 'v4'].includes(version!) || !file) return null;
  const spec = parseGenFile(file, version as GenVersion);
  if (!spec || (kind === 'challenge' ? spec.mode !== 'c' : spec.mode !== 's' || status !== 'check')) return null;
  const giftAt = gift && /^gift-(?:[2-9]|10|11)$/.test(gift) ? Number(gift.slice(5)) : undefined;
  if (gift && (!giftAt || spec.mode !== 's' || giftAt >= spec.total)) return null;
  const [photoId, shade, crop, ...extra] = (photo ?? '').split('~');
  if (photo !== '-' && (!PHOTOS.includes(photoId!) || !/^\d{1,3}$/.test(shade ?? '') || !/^\d{1,3}$/.test(crop ?? '') || extra.length)) return null;
  const validated = cardDesign.safeParse({
    cardColor: '#' + base, stampColor: '#' + spec.stamp, lineSame: !spec.line, lineColor: spec.line ? '#' + spec.line : undefined,
    lineOpacity: spec.op, pattern, symbol: spec.symbol, stampStyle: spec.face, watermark: spec.wm, stampEdge: edge,
    ...(photo === '-' ? {} : { background: 'photo', photo: photoId, photoShade: Number(shade), photoCrop: Number(crop) }),
  });
  if (!validated.success) return null;
  return { kind: kind as Kind, status: status as GoogleArtStatus, design: validated.data, spec, giftAt };
}

export function googleArtSvg(req: NonNullable<ReturnType<typeof googleArtRequest>>, logo?: string): string {
  const { kind, status, design, spec, giftAt } = req;
  const name = spec.face === 'seal' ? [...(spec.mark ?? '')].join(' ') : '';
  if (kind !== 'challenge') return renderStampArt({ design, count: spec.total, n: spec.filled, shopName: name, logoUrl: logo, endMark: kind === 'spin' ? 'wheel' : 'gift', ...(giftAt ? { previewGift: { at: giftAt, text: 'Halfway gift' } } : {}) });
  const start = spec.wd ?? 0;
  const closed = Array.from({ length: 7 }, (_, i) => !!((spec.closed ?? 0) & (1 << ((i + start) % 7))));
  const today = { check: 'Check in today', counted: 'Today counted', pending: 'Check-in pending', closed: 'Closed today', ready: 'Reward ready', redeemed: 'Reward collected', broken: 'Streak ended' }[status];
  // Show the real calendar/progress, not the editor's sample scan time or a customer-specific value in the URL.
  const day = status === 'broken' ? 0 : spec.filled;
  return challengeProgress(spec.layout!, spec.total, day, {
    base: design.cardColor, accent: design.stampColor, design: protoDesign(design), mark: design.symbol,
    name, branding: logo, stampEdge: design.stampEdge, startWeekday: start, statusLine: today, pendingCheckIn: status === 'pending',
  }, closed).replace(/<text x="0" y="4"[^>]*>✧<\/text>/g,
    '<path d="M0 -5 1.8 -1.8 5 0 1.8 1.8 0 5 -1.8 1.8 -5 0 -1.8 -1.8Z" fill="none" stroke="' + design.stampColor + '" stroke-width="1.4"/>');
}
