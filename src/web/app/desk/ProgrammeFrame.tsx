/**
 * The ported programme phone (protoProgramme.ts programmeWallet) as a React element: the `.studio-phone` itself, no
 * wrapper, so the prototype's selectors hold. `mode="setup"` is the setup stepper's sample customer (and its practice
 * run); `mode="start"` is the dashboard face the designer shows (the prototype's start state).
 */
import type { MembershipPracticeState } from '../../../shared/membership-preview';
import type { CSSProperties } from 'react';
import type { CardDesign } from '../../../shared/schemas/design';
import { UI } from '../../../shared/ui-ids';
import { previewStampGift, renderStampArt } from '../../../shared/proto-card';
import type { ProgramKind } from '../../../shared/schemas/programs';
import { customerProgrammePhone, programmePhone, type CustomerCardProgress, type ProgrammeKind } from './protoProgramme';
import { ProgrammeScope } from './ProgrammeScope';
import { useCurrency, useShopZone } from '../shell';
import { sampleCouponIssueDay } from '../../../shared/coupon-calendar';
import { useQr } from '../../components/cards';
// proto.css first: programme.css's wrapper rules tie desk/proto.css on specificity and must come after it in the
// bundle, whichever page pulls this module in first (the customer pages import it before proto.css)
import './proto.css';
import './programme.css';
import './preview-artwork.css';
import { previewVector } from './preview-artwork';

export interface ProgrammeFrameProps {
  kind: ProgrammeKind;
  config: unknown;
  design: CardDesign;
  shopName: string;
  logoUrl?: string | null;
  member: string;
  platform: 'apple' | 'google';
  mode: 'setup' | 'start';
  /** The studio's Google face (title + scrolling viewport). The hub's Apple card has no editor chrome either way. */
  editor?: boolean;
  /** Card hub's Google Challenge pass uses the actual public PNG and the native fields. */
  googleChallenge?: { issuerName: string };
  /** The stepper's practice run (days covered for Challenge, the kind's count otherwise); null = the sample customer. */
  practice?: number | null;
  practiceDay?: number;
  membershipPractice?: MembershipPracticeState | null;
  showStampMark?: boolean;
}

export function ProgrammeFrame(p: ProgrammeFrameProps) {
  const { code: currency } = useCurrency();
  const zone = useShopZone();
  const f = programmePhone({ ...p, currency, couponIssueDay: p.kind === 'coupon' || p.kind === 'visit_pack' || p.kind === 'membership' ? sampleCouponIssueDay(zone) : undefined });
  return (
    <div
      className={f.cls}
      data-device={f.device}
      data-hp-id={UI.card.programme.phone}
      style={f.style as CSSProperties}
      // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: programmeWallet() escapes every shop value (esc), passes the logo through safeImageUrl, takes only checked #rrggbb colours and builds the rest from constants; proven by tests/unit/proto-markup-xss.test.ts
      dangerouslySetInnerHTML={{ __html: f.inner }}
    />
  );
}

/** Render the Wallet card’s own artwork at editor scale, without the device, QR or controls. */
export function LiveCardArtwork(p: Omit<ProgrammeFrameProps, 'kind' | 'member'> & { kind: ProgramKind; stampCount: number; stampBalance: number }) {
  const { code: currency } = useCurrency();
  const zone = useShopZone();
  const f = p.kind === 'stamps' ? null : programmePhone({ ...p, kind: p.kind, member: '', currency, couponIssueDay: p.kind === 'coupon' || p.kind === 'visit_pack' || p.kind === 'membership' ? sampleCouponIssueDay(zone) : undefined });
  const html = f?.artwork ?? previewVector(renderStampArt({ design: p.design, n: p.stampBalance, count: p.stampCount, shopName: p.shopName, logoUrl: p.logoUrl, previewGift: previewStampGift((p.config as { gift?: Parameters<typeof previewStampGift>[0] } | null)?.gift, p.stampCount) }));
  return (
    <div className="k-field hp-live-artwork" data-testid="live-strip">
      <span>{p.kind === 'challenge' ? 'Live challenge artwork' : p.kind === 'stamps' || p.kind === 'spin' ? 'Live stamp strip' : 'Live card artwork'}</span>
      <div className="hp-desk hp-live-artwork-visual" style={f?.style as CSSProperties | undefined}
        // nosemgrep: react-dangerouslysetinnerhtml -- The same escaped markup and sanitized URLs already used in the Wallet preview.
        dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/**
 * The customer's own card page (/card#…): the prototype's Apple Wallet pass for this kind (protoProgramme.ts
 * customerProgrammePhone), in the customer's REAL state, with the card's real QR and code. Drawn inside the dashboard
 * scope (the prototype's start-state face, #dashboard/program/<id>) at the hub card's 324 px and the .hp-desk root that desk/proto.css is scoped under.
 */
export function CustomerProgrammeCard(p: { kind: ProgrammeKind; config: unknown; design: CardDesign; shopName: string; logoUrl?: string | null; member: string; code: string; progress: CustomerCardProgress; currency?: string }) {
  const { code } = useCurrency();
  const svg = useQr(p.code, 200);
  // until the QR is drawn, an empty square of the same size (never the prototype's sample QR on a real card)
  const f = customerProgrammePhone({ ...p, currency: p.currency ?? code, qr: (p.kind === 'membership' || p.kind === 'visit_pack' || p.kind === 'coupon') ? null : { svg: svg ?? '<svg viewBox="0 0 29 29" width="200" height="200" aria-hidden="true"></svg>', code: p.code } });
  return (
    <div className="hp-desk hp-card-face" data-hp-id={UI.customerCard.plan.face} data-kind={p.kind}>
      {/* the prototype draws this face on its editorial dashboard page: that ancestor carries the QR spacing rules */}
      <div className="studio-editorial-page hp-card-face-page">
      <ProgrammeScope kind={p.kind} variant="dashboard">
        <div
          className={f.cls}
          data-device={f.device}
          data-hp-id={UI.customerCard.plan.phone}
          style={f.style as CSSProperties}
          // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: programmeWallet() escapes every shop and customer value (esc), takes the logo through safeImageUrl and only checked #rrggbb colours; the QR is the qrcode library's SVG of the card code (checked to be a bare <svg>); proven by tests/unit/proto-markup-xss.test.ts
          dangerouslySetInnerHTML={{ __html: f.inner }}
        />
      </ProgrammeScope>
      </div>
    </div>
  );
}
