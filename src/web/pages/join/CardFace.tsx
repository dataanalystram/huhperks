/**
 * The customer's card face, exactly as the card page draws it (one branch, used by the card page, the join page's
 * card peek, the "You're in" screen and the owner's join page preview), so every place shows the same card:
 *   - Stamps: the Wallet pass with the shared stamp strip (renderStampArt, ported from the prototype)
 *   - every other kind: the prototype's own programme face (protoProgramme.ts customerProgrammePhone, ported)
 * Only the data is ours; the faces stay ported (src/shared/proto-card.ts, app/desk/protoProgramme.ts).
 */
import type { ReactNode } from 'react';
import type { PreviewStampGift } from '../../../shared/proto-card';
import type { CardDesign } from '../../../shared/schemas/design';
import type { ProgramKind } from '../../../shared/schemas/programs';
import { Pass } from '../../app/pass';
import { CustomerProgrammeCard } from '../../app/desk/ProgrammeFrame';
import { isProgrammeKind } from '../../app/desk/protoProgramme';
import type { CustomerCardProgress } from '../../app/desk/protoProgramme';

export interface CardFaceProps {
  kind?: ProgramKind | null;
  config: unknown;
  design: CardDesign;
  /** The name on the card (design.cardName, else the shop name). */
  title: string;
  logoUrl?: string | null;
  member: string;
  code: string;
  /** The QR's value (the member code on a real card; a non-scannable sample otherwise). */
  qrValue?: string;
  currency?: string;
  /** stamps on the card (stamp kinds) */
  filled: number;
  visits?: number;
  challenge?: CustomerCardProgress['challenge'];
  gift?: PreviewStampGift;
  /** drawn when the server sent no kind/config (older servers) */
  fallback?: ReactNode;
}

export function CardFace(p: CardFaceProps) {
  const stampKind = !p.kind || p.kind === 'stamps' || p.kind === 'spin';
  if (p.kind && p.kind !== 'stamps' && isProgrammeKind(p.kind) && p.config) {
    return (
      <CustomerProgrammeCard kind={p.kind} config={p.config} design={p.design} shopName={p.title} logoUrl={p.logoUrl} member={p.member} code={p.code} currency={p.currency}
        progress={{ visits: p.visits ?? 0, filled: p.filled, challenge: p.challenge ?? null, gift: p.gift }} />
    );
  }
  if (p.kind && p.config) {
    return (
      <Pass webStampCard={p.kind === 'stamps'} stampGift={p.gift} kind={p.kind} config={p.config as never} design={p.design} shopName={p.title} logoUrl={p.logoUrl}
        member={p.member} code={p.code} qrValue={p.qrValue ?? p.code} filled={stampKind ? p.filled : p.challenge ? p.challenge.done : undefined} startWeekday={p.challenge?.startWeekday ?? undefined} />
    );
  }
  return <>{p.fallback ?? null}</>;
}
