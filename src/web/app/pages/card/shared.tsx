/**
 * Shared pieces of the card sub-pages (What they earn, When it is full, The page they join on): the "Next" link tile,
 * the What-they-earn hero and summary tile, and the stylesheets every card sub-page draws with (the ported prototype
 * desk CSS, Lottie, studio, join and programs). Split out of CardPages.tsx with no behaviour change.
 */
import { A } from '../../../lib/router';
import { Hero, Icon } from '../../ui';
import { stampEdgePath } from '../../../../shared/stamp-edge';
import '../../desk/proto.css';
import '../../../components/lottie.css';
import '../../desk/studio.css';
import '../../desk/join.css';
import '../programs.css';
import './card-phone.css';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function NextLink({ href, label }: { href: string; label: string }) {
  return (
    <A className="k-nextlink" href={href}>
      <small>Next</small>
      <span>{label} <Icon name="next" size={18} /></span>
    </A>
  );
}

export function ProgramsHero({ subtitle }: { subtitle: string }) {
  return (
    <Hero title="What they earn" sub={subtitle} back={['/app/card', 'Card']} coin={false}>
      <svg className="k-coin hp-programs-seal" viewBox="-100 -100 200 200" aria-hidden="true">
        <path d={stampEdgePath('scalloped', 99)} fill="currentColor" />
        <circle r="79" fill="none" stroke="#111" strokeWidth="4" />
        <path transform="translate(-46 -45) scale(3.8)" fill="#111" stroke="#111" strokeWidth=".7" strokeLinejoin="round" d="M12 20.25 4.7 13a4.6 4.6 0 0 1 6.5-6.5l.8.8.8-.8a4.6 4.6 0 0 1 6.5 6.5z" />
      </svg>
    </Hero>
  );
}

export function ProgramsSummary({ lines, note, title = 'Earning rules', draft = false }: { lines: string[]; note: string; title?: string; draft?: boolean }) {
  return (
    <article className="k-tile k-tile--dark hp-programs-summary" id="program-summary" tabIndex={-1}>
      <h2 className="k-eyebrow">{title}</h2>
      {draft && <span className="hp-programs-draft-tag">Not live yet</span>}
      <ul className="k-bullets">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      <p className="k-help">{note}</p>
    </article>
  );
}
