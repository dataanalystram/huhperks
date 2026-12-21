/**
 * A Challenge card at the counter. Shows the customer's actual day in the compact artwork used by the designer,
 * today's state (counts at…, closed, rest days left, streak ended), and the two actions:
 * check in for today, and give the reward once the last day counts. Lazy-loaded from the counter page.
 */
import { humanDay } from '../../../shared/report';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from '../../lib/api';
import { useShop } from '../shell';
import { Icon, plural } from '../ui';
import { Pass } from '../pass';
import { challengeProgress, protoDesign } from '../../../shared/proto-card';
import type { KindConfig } from '../../../shared/schemas/programs';
import { UI } from '../../../shared/ui-ids';

export interface ChallengeState {
  status: 'none' | 'active' | 'pending' | 'ready' | 'broken' | 'redeemed' | 'closed';
  day: number; done: number; days: number; toGo: number; todayDone: boolean; countsAt: number | null; countsAtText: string | null; restLeft: number; endsTonight: boolean;
  lastDay: string | null; layout: KindConfig['challenge']['layout']; reward: string; closedWeekdays: number[]; startWeekday: number | null;
}

/** One line for the state, in the counter's words. */
export function challengeLine(s: ChallengeState): string {
  switch (s.status) {
    case 'none': return 'No challenge yet. Today’s check-in starts one.';
    case 'pending': return `Checked in today. It counts at ${s.countsAtText}.`;
    case 'ready': return `All ${s.days} days done. ${s.reward} is ready to hand over.`;
    case 'redeemed': return 'Reward given. The next check-in starts a new challenge.';
    case 'broken': return 'The streak ended. The next check-in starts a new challenge.';
    case 'closed': return 'You are closed today, so no check-in is needed.';
    default: return s.todayDone ? 'Today counts.' : s.endsTonight ? 'Not in yet today, and no rest days left: the streak ends tonight without a check-in.' : `Not in yet today. ${plural(s.restLeft, 'rest day')} left.`;
  }
}

const OUTCOME: Record<string, string> = {
  started: 'Day 1. The challenge has started.',
  counted: 'Checked in. Today counts.',
  pending: 'Checked in.',
  already: 'Already checked in today.',
  closed: 'You are closed today. No check-in needed.',
  ready: 'All days are done. Give the reward.',
};

export default function ChallengeCounter({ memberId, who, code, wallet, onDone, onKindChanged }: { memberId: string; who: string; code: string; wallet: 'google' | 'apple'; onDone?: () => void; onKindChanged?: () => void }) {
  const { tid, program, shopName } = useShop();
  const rev = program!.revision!;
  const [s, setS] = useState<ChallengeState | null>(null);
  // N8: null from the server = this card is not a Challenge any more (the card changed elsewhere): never spin forever
  const [notChallenge, setNotChallenge] = useState(false);
  const kindChanged = useRef(onKindChanged);
  kindChanged.current = onKindChanged;
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const r = await api<{ customer: { challenge: ChallengeState | null } }>('GET', `/api/t/${tid}/members/${memberId}`, undefined, { signal });
      if (signal.aborted) return;
      setS(r.customer.challenge);
      if (!r.customer.challenge) { setNotChallenge(true); kindChanged.current?.(); }
    } catch (e) {
      if (!signal.aborted) setMsg({ tone: 'err', text: (e as Error).message });
    }
  }, [tid, memberId]);
  useEffect(() => {
    const job = new AbortController();
    setS(null);
    setNotChallenge(false);
    setMsg(null);
    void load(job.signal);
    return () => job.abort();
  }, [load]);
  const pendingUntil = s?.status === 'pending' ? s.countsAt : null;
  useEffect(() => {
    if (pendingUntil == null) return;
    const job = new AbortController();
    const timer = setTimeout(() => {
      setMsg(null);
      void load(job.signal);
    }, Math.max(1000, pendingUntil - Date.now() + 250));
    return () => { clearTimeout(timer); job.abort(); };
  }, [load, pendingUntil]);

  const act = async (path: 'checkin' | 'claim') => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{ outcome?: string; restarted?: boolean; challenge: ChallengeState }>('POST', `/api/t/${tid}/members/${memberId}/${path}`, {});
      setS(r.challenge);
      const base = path === 'claim' ? `${r.challenge.reward} given to ${who}.` : `${r.restarted ? 'The last streak had ended, so a new one starts. ' : ''}${OUTCOME[r.outcome ?? ''] ?? ''}`;
      setMsg({ tone: r.outcome === 'already' || r.outcome === 'closed' ? 'warn' : 'ok', text: r.challenge.status === 'pending' && path === 'checkin' ? `${base} It counts at ${r.challenge.countsAtText}.` : base });
      onDone?.();
    } catch (e) {
      // N8: the card changed kind elsewhere (owner published a stamp card): reload the counter with the current card
      if (e instanceof ApiFailure && e.code === 'NOT_A_CHALLENGE') {
        setS(null);
        setNotChallenge(true);
        kindChanged.current?.();
        return;
      }
      setMsg({ tone: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!s && notChallenge) return <p className="k-banner k-banner--warn" role="status">Your card is no longer a challenge. Reloading the counter with the current card…</p>;
  if (!s && msg) return <p className={`k-banner k-banner--${msg.tone}`} role="alert">{msg.text}</p>;
  if (!s) return <p className="k-help" aria-busy="true">Loading their challenge…</p>;
  const badge = s.status === 'ready' ? 'Reward ready' : s.status === 'pending' ? `Counts at ${s.countsAtText}` : s.status === 'broken' ? 'Streak ended' : s.status === 'closed' ? 'Closed today' : s.todayDone ? 'In today' : `${s.toGo} to go`;
  const design = protoDesign(rev.design);
  const start = s.startWeekday ?? 0;
  // The shared illustration expects closed days in run order, not shop-week order.
  const closed = Array.from({ length: 7 }, (_, i) => s.closedWeekdays.includes((start + i) % 7));
  const artwork = challengeProgress(s.layout, s.days, s.done, {
    base: design.base, accent: design.fill, design, startWeekday: start,
    name: rev.design.cardName || shopName, mark: rev.design.symbol, branding: rev.logoUrl,
    stampEdge: rev.design.stampEdge, pendingCheckIn: s.status === 'pending',
    statusLine: s.layout === 'weeks' && !badge.endsWith(' to go') ? badge : undefined,
  }, closed);
  return (
    <>
      <section className="k-minicard hp-challenge-mini" role="group" aria-label="Their challenge" data-hp-id={UI.counter.challenge.state} data-status={s.status}>
        <span className="k-minicard-top">
          <span><small>Day</small><b>{s.status === 'none' ? `0/${s.days}` : `${s.done}/${s.days}`}</b></span>
          <span className="k-badge k-badge--lime">{badge}</span>
        </span>
        <span className="hp-counter-challenge-art" dangerouslySetInnerHTML={{ __html: artwork }} />
        <span className="k-minicard-foot"><small>Reward</small><b>{s.reward}</b></span>
      </section>
      <p className="k-help" role="status">{challengeLine(s)}{s.lastDay && (s.status === 'active' || s.status === 'pending') ? ` Last day: ${humanDay(s.lastDay)}.` : ''}</p>
      {msg && <p className={`k-banner k-banner--${msg.tone}`} role="status"><span className="k-grow">{msg.text}</span></p>}
      {s.status === 'ready' ? (
        <button type="button" className="k-btn k-btn--dark k-btn--block" disabled={busy} onClick={() => void act('claim')} data-hp-id={UI.counter.challenge.claim}><Icon name="gift" /> Give the reward</button>
      ) : (
        <button type="button" className="k-btn k-btn--lime k-btn--block" disabled={busy || s.status === 'closed' || (s.todayDone && s.status !== 'broken' && s.status !== 'redeemed')} onClick={() => void act('checkin')} data-hp-id={UI.counter.challenge.checkin}>
          {s.todayDone && s.status !== 'broken' && s.status !== 'redeemed' ? 'Checked in today' : 'Check in for today'}
        </button>
      )}
      <span className="hp-counter-phone">
        <Pass scene kind="challenge" config={rev.config} design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} member={who} code={code || undefined} filled={s.done} startWeekday={s.startWeekday ?? undefined} wallet={wallet} />
      </span>
    </>
  );
}
