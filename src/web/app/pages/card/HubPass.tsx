/**
 * The hub's card (/app/card, Card.tsx CardPreviewPanel on Apple) drawn offscreen inside the hub's own class chain,
 * so the hub's CSS draws it exactly as the hub does. The "Your card" website widget snapshots it (widgetSnapshot.ts)
 * into self-contained HTML: the website shows the same pass the owner sees on Your card.
 * Same inputs as the hub: StudioFrame for Stamps, the ported programme pass (ProgrammeFrame, mode "setup") for every
 * other kind. The member reads "You" (never a sample person's name on a public website) and the sample QR is left out.
 */
import { useLayoutEffect, useRef } from 'react';
import type { CardDesign } from '../../../../shared/schemas/design';
import type { ProgramKind } from '../../../../shared/schemas/programs';
import { earnSummary } from '../../../../shared/card-model';
import { sampleFilled } from '../../../../shared/card-scene';
import { previewStampGift, protoPassTitle } from '../../../../shared/proto-card';
import { StudioFrame } from '../../desk/studio';
import { ProgrammeFrame } from '../../desk/ProgrammeFrame';
import { ProgrammeScope } from '../../desk/ProgrammeScope';
import { isProgrammeKind } from '../../desk/protoProgramme';
import { CARD_SAMPLE_CODE } from '../../desk/protoKinds';
import { snapshotCard } from './widgetSnapshot';
import '../../desk/proto.css';
import '../../desk/studio.css';
import '../hub-platform.css';

export interface HubPassInput { kind: ProgramKind; config: unknown; design: CardDesign; cardName: string; shopName: string; logoUrl?: string | null; rewardText: string }

export const WIDGET_MEMBER = 'You';
const OFFSCREEN = { position: 'fixed', left: -20000, top: 0, width: 1200, height: 0, overflow: 'hidden', pointerEvents: 'none' } as const;

export function HubPass(p: HubPassInput & { member: string; /** stamps on the card (Stamps); the hub's sample when unset */ n?: number }) {
  const cfg = p.config as { reward?: string; line?: string; stamps?: number; gift?: Parameters<typeof previewStampGift>[0] };
  const stampKind = p.kind === 'stamps' || p.kind === 'spin';
  const total = stampKind ? Number(cfg.stamps) || 8 : 1;
  if (p.kind === 'stamps' || !isProgrammeKind(p.kind)) {
    return (
      <StudioFrame platform="apple" kind={p.kind} design={p.design} shopName={p.cardName} title={protoPassTitle(p.shopName, p.kind, p.cardName)}
        inStudio={false} reward={cfg.reward ?? cfg.line ?? p.rewardText} rule={earnSummary(p.kind, p.config as never).line} logoUrl={p.logoUrl}
        n={p.n ?? (stampKind ? sampleFilled(total) : 0)} count={total} previewGift={previewStampGift(cfg.gift, total)} member={p.member} code={CARD_SAMPLE_CODE} />
    );
  }
  return (
    <ProgrammeScope kind={p.kind} variant="hub">
      <ProgrammeFrame kind={p.kind} config={p.config as never} design={p.design} shopName={p.cardName} logoUrl={p.logoUrl} member={p.member} platform="apple" mode="setup" />
    </ProgrammeScope>
  );
}

/** Draws the hub pass offscreen and reports its self-contained HTML whenever the card changes. */
export function WidgetCardSource(p: HubPassInput & { origin: string; onHtml: (html: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([p.kind, p.config, p.design, p.cardName, p.shopName, p.logoUrl, p.rewardText, p.origin]);
  const onHtml = useRef(p.onHtml);
  onHtml.current = p.onHtml;
  useLayoutEffect(() => {
    const pass = host.current?.querySelector('.studio-phone');
    if (!pass) return;
    try {
      onHtml.current(snapshotCard(pass, { origin: p.origin, idPrefix: 'hpw', skip: (el) => el.classList?.contains('studio-scan') || el.classList?.contains('hp-pass-updates') }));
    } catch { onHtml.current(''); }
  }, [key, p.origin]);
  return (
    // the hub's own class chain (Card.tsx CardHubPage), so the same CSS rules draw the pass; offscreen, never focusable
    <div ref={host} className="hp-desk hp-studio-page jp-widget-source" aria-hidden="true" inert style={OFFSCREEN}>
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <section className="card-hub" data-hub-wallet="apple" data-hub-platform="apple">
          <div className="card-hub-preview studio-workspace">
            <HubPass {...p} member={WIDGET_MEMBER} />
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}

/**
 * The hub's Stamps pass for the public pages (the join page's card peek and the editor's phone preview of it): the
 * same drawing as /app/card, in the hub's CSS scope, with the customer's starting stamps instead of the sample.
 */
export function HubStampFace(p: HubPassInput & { member: string; n: number }) {
  return (
    <div className="hp-desk hp-hub-face">
      <div className="card-hub" data-hub-wallet="apple" data-hub-platform="apple">
        <div className="card-hub-preview studio-workspace"><HubPass {...p} /></div>
      </div>
    </div>
  );
}
