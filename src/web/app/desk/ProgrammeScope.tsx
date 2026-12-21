/**
 * The page structure desk/proto.css expects around a programme phone (chatgpt/dist program-studio.js):
 *   setup     #dashboard/program/<kind>/setup  .programme-workspace.programme-onboarding[data-programme] >
 *             aside.programme-preview.studio-workspace.studio-shared-preview > .programme-wallet.studio-frame[data-setup-preview]
 *   dashboard #dashboard/program/<kind>        .programme-workspace.studio-bento-layout.studio-workspace.studio-shared-layout
 *             [data-programme-editor][data-programme] > aside.programme-preview.desk-panel.desk-mobile-studio.studio-shared-preview >
 *             .programme-wallet.studio-frame[data-programme-wallet]
 * The setup stepper is not a desk page, so its scope also opens the desk chain (.hp-desk > .desk-shell … > .desk-content).
 * programme.css turns every one of these wrappers into display:contents, so they only carry the cascade (the
 * prototype's selectors and inherited text styles) and never lay anything out on our pages.
 */
import type { ReactNode } from 'react';
import { UI } from '../../../shared/ui-ids';
import { programmeId, PROGRAMME_CATALOG, type ProgrammeKind } from './protoProgramme';
// proto.css first: programme.css's wrapper rules tie desk/proto.css on specificity and must come after it in the
// bundle, whichever page pulls this module in first (the customer pages import it before proto.css)
import './proto.css';
import './programme.css';

export function ProgrammeScope({ kind, variant, children }: { kind: ProgrammeKind; variant: 'setup' | 'dashboard' | 'hub'; children: ReactNode }) {
  const id = programmeId(kind);
  const tone = { ['--programme-tone' as string]: PROGRAMME_CATALOG[kind].color };
  const inner = variant === 'dashboard' ? (
    <div className="programme-workspace studio-bento-layout studio-workspace studio-shared-layout hp-programme-scope" data-programme-editor="" data-programme={id} data-programme-scope={variant} style={tone} data-hp-id={UI.card.programme.scope}>
      <aside className="programme-preview desk-panel desk-mobile-studio studio-shared-preview" data-hp-id={UI.card.programme.preview}>
        <div className="programme-wallet studio-frame" data-programme-wallet="" data-hp-id={UI.card.programme.wallet}>{children}</div>
      </aside>
    </div>
  ) : (
    <div className="programme-workspace programme-onboarding hp-programme-scope" data-programme={id} data-programme-scope={variant} style={tone} data-hp-id={UI.card.programme.scope}>
      <aside className="programme-preview studio-workspace studio-shared-preview" data-hp-id={UI.card.programme.preview}>
        <div className="programme-wallet studio-frame" {...(variant === 'setup' ? { 'data-setup-preview': '' } : { 'data-hub-preview': '' })} data-hp-id={UI.card.programme.wallet}>{children}</div>
      </aside>
    </div>
  );
  if (variant !== 'setup') return inner;
  return (
    <div className="hp-desk hp-programme-chain">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="program"><div className="desk-content">{inner}</div></div></div></div>
    </div>
  );
}
