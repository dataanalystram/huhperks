/**
 * The ported programme phone (protoProgramme.ts programmeWallet) as a React element: the `.studio-phone` itself, no
 * wrapper, so the prototype's selectors hold. `mode="setup"` is the setup stepper's sample customer (and its practice
 * run); `mode="start"` is the dashboard face the designer shows (the prototype's start state).
 */
import type { CSSProperties } from 'react';
import type { CardDesign } from '../../../shared/schemas/design';
import { UI } from '../../../shared/ui-ids';
import { programmePhone, type ProgrammeKind } from './protoProgramme';
import './programme.css';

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
  /** The stepper's practice run (days covered for Challenge, the kind's count otherwise); null = the sample customer. */
  practice?: number | null;
}

export function ProgrammeFrame(p: ProgrammeFrameProps) {
  const f = programmePhone(p);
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
