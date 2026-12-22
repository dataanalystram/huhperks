/**
 * Stamp a card: scan or find a customer, give 1/2/3 stamps, cooldown "Stamp again", reward / spin, undo.
 * Camera scanning reuses the v1 counter's BarcodeDetector flow. Every stamp carries a checkout id so a
 * double tap or a retry never stamps twice.
 */
import { OVERRIDE_LABEL, UI } from '../../../shared/ui-ids';
import { cooldownLabel } from '../../../shared/schemas/v5';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { A } from '../../lib/router';
import { api, ApiFailure, newKey } from '../../lib/api';
import { clearPending, keepAfterFailure, peekPending, pendingSlot, takePending } from '../../lib/pendingAction';
import { useCurrency, useShop } from '../shell';
import { Icon, ago, customerName, initials, plural, useApi, useConfirm } from '../ui';
import { Glyph } from '../pass';
import { SetupPrizeWheel } from './SetupPrizeWheel';
import { blocksStampFallback, COUNTER_READY_KINDS, ODDS_WEIGHT, type KindConfig } from '../../../shared/schemas/programs';
import { billCents, stampsForBill } from '../../../shared/stamp-earning';
import { KIND_META } from '../../../shared/card-model';
import { inkOn } from '../../../shared/schemas/design';
import { REGULAR } from '../shared';
import { Burst, buzz, type Effect } from '../../components/celebrate';
import { cameraConstraints, cameraProblem, createDetector, extractCode, hasTorch, preflight, PROBLEM_TEXT, type CamProblem, type QrDetector } from '../../lib/scan';
import { celebrationColours } from '../../../shared/schemas/design';
import { usePreviewPlatform } from '../previewPlatform';

// design-2: Challenge cards check in at the counter (own chunk)
const ChallengeCounter = lazy(() => import('./ChallengeCounter'));

interface MemberRow { id: string; name: string | null; code: string; visits: number; lastVisitAt: number | null; stamps: number; required: number; rewardsReady: number; challenge?: { done: number; days: number; status: string } }
interface CounterGift { id: string; text: string; atStamp: number }
interface Chosen { id: string; name: string | null; code: string; stamps: number; required: number; visits: number; lastVisitAt: number | null }
interface TodayData { counter: { visits: number; newCards: number; rewards: number }; feed: { id: string; kind: string; quantity: number; created_at: number; member_id: string; first_name: string | null; tail: string; reason?: string | null }[] }


const FEED_LABEL: Record<string, [string, string]> = {
  join: ['New card', 'lime'], stamp: ['Stamp', 'dark'], redeem: ['Reward given', 'lime'], prize: ['Won a prize', 'lime'],
  stamp_reversal: ['Stamp undone', ''], redeem_reversal: ['Reward undone', ''],
};

export function StampPage() {
  const { tid, program, role, shopName, reload } = useShop();
  // N8: the card can change in another tab or on another device. Re-read it when the counter comes back into view
  // (at most every 10 s) and whenever the server says this card is a different kind than the counter thinks.
  const lastReload = useRef(0);
  const refreshCard = useCallback((force = false) => {
    if (!force && Date.now() - lastReload.current < 10_000) return;
    lastReload.current = Date.now();
    void reload();
  }, [reload]);
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') refreshCard(); };
    window.addEventListener('focus', onShow);
    document.addEventListener('visibilitychange', onShow);
    return () => { window.removeEventListener('focus', onShow); document.removeEventListener('visibilitychange', onShow); };
  }, [refreshCard]);
  const [walletTab] = usePreviewPlatform();
  const chosenRef = useRef<HTMLElement>(null);
  const rev = program!.revision!;
  const kind = rev.kind;
  const previewOnly = blocksStampFallback(kind);
  const counterReady = COUNTER_READY_KINDS.includes(kind);
  const rules = kind === 'stamps' || kind === 'spin' ? (rev.config as KindConfig['stamps']).earn : null;
  const { code: currency } = useCurrency();
  const [bill, setBill] = useState('');
  const spend = billCents(bill);
  const billStamps = rules?.model === 'per_amount' && spend !== null ? stampsForBill(spend, rules.amountPerStampCents) : 0;
  const [q, setQ] = useState('');
  const list = useApi<{ members: MemberRow[] }>(`/api/t/${tid}/members${q ? `?q=${encodeURIComponent(q)}` : ''}`, [q]);
  const today = useApi<TodayData>(`/api/t/${tid}/today`);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [giftResult, setGiftResult] = useState<{ memberId: string; gift: CounterGift | null } | null>(null);
  const gift = giftResult && giftResult.memberId === chosen?.id ? giftResult.gift : null;
  const giftSeq = useRef(0);
  const selectedMember = useRef<string | null>(null);
  const giftInFlight = useRef(false);
  const [givingGift, setGivingGift] = useState(false);
  const [offers, setOffers] = useState<{ id: string; title: string }[]>([]);
  const chosenId = chosen?.id ?? null;
  const loadGift = useCallback(async (id: string) => {
    const seq = ++giftSeq.current;
    try {
      const r = await api<{ gift: CounterGift | null }>('GET', `/api/t/${tid}/members/${id}/gift`);
      if (giftSeq.current === seq && selectedMember.current === id) setGiftResult({ memberId: id, gift: r.gift });
    } catch { /* a failed read must never show a gift on a different card */ }
  }, [tid]);
  useEffect(() => {
    setOffers([]);
    if (!chosenId) return;
    let live = true;
    void loadGift(chosenId);
    api<{ offers: { id: string; title: string }[] }>('GET', `/api/t/${tid}/members/${chosenId}/offers`).then((r) => live && setOffers(r.offers)).catch(() => undefined);
    return () => { live = false; };
  }, [chosenId, tid, loadGift]);
  const useOfferNow = async (o: { id: string; title: string }) => {
    if (!chosen) return;
    try {
      await api('POST', `/api/t/${tid}/members/${chosen.id}/offers/${o.id}/use`, {});
      setBanner({ tone: 'ok', text: `Offer used: ${o.title}.` });
      setOffers((l) => l.filter((x) => x.id !== o.id));
    } catch (e) {
      setBanner({ tone: 'err', text: (e as Error).message });
    }
  };
  const giveGift = async () => {
    if (!chosen || !gift || giftInFlight.current || selectedMember.current !== chosen.id) return;
    const { id, name, code } = chosen;
    const open = gift;
    giftInFlight.current = true;
    setGivingGift(true);
    giftSeq.current++;
    try {
      const r = await api<{ gift?: CounterGift | null }>('POST', `/api/t/${tid}/members/${id}/gift/use`, { giftId: open.id });
      if (selectedMember.current !== id) return;
      setGiftResult({ memberId: id, gift: r.gift ?? null });
      setBanner({ tone: 'ok', text: `${open.text} given to ${customerName(name, code)}. Stamps unchanged.` });
    } catch (e) {
      if (selectedMember.current !== id) return;
      setBanner({ tone: 'err', text: (e as Error).message });
      await loadGift(id);
    } finally {
      giftInFlight.current = false;
      setGivingGift(false);
    }
  };
  const [banner, setBanner] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string; again?: { qty: 1 | 2 | 3; spendCents?: number } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastVisit, setLastVisit] = useState<{ id: string; at: number } | null>(null);
  const [spin, setSpin] = useState<{ prize: string; who: string } | null>(null);
  const pendingRedemption = useRef<{ key: string; ref: string; memberId: string } | null>(null);
  const redeemBusy = useRef(false);
  // WEB-ONLY staff confirm moment (v3.2): the press that fills a card plays a short burst over the card + a buzz.
  const [fullFx, setFullFx] = useState(0);
  const [newSlots, setNewSlots] = useState<{ from: number; to: number } | null>(null);
  const momentEffect = ((rev.config as { moment?: { effect?: Effect } }).moment?.effect ?? 'confetti') as Effect;
  // One pending press per CUSTOMER: its checkout id + idempotency key are reused only for a retry of the same press on
  // the same card. v3.2 fix: this used to survive a refused press (e.g. the 4-hour wait), so the NEXT customer's
  // stamp went out with the previous customer's key and the server refused it as a reused key — every later stamp
  // failed until the page was reloaded ("counter is not working" with several customers).
  // Hotfix 22 Dec 2026 (counter refresh gap): the unresolved press is kept in sessionStorage per shop + customer
  // (lib/pendingAction.ts), so a press after a page refresh or after re-opening the card is the SAME checkout (same key
  // and checkoutRef). A 503 that arrived after the stamp committed then resolves as a duplicate, never a second stamp.
  const confirm = useConfirm();

  const refreshLists = () => {
    void list.reload();
    void today.reload();
  };
  // N8: when the card changes under an open counter, the selected customer's goal and the lists follow the new card
  const cardShape = `${kind}:${rev.stampsRequired}`;
  const lastShape = useRef(cardShape);
  useEffect(() => {
    if (lastShape.current === cardShape) return;
    lastShape.current = cardShape;
    setChosen((c) => (c ? { ...c, required: rev.stampsRequired } : c));
    refreshLists();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs only when the card's kind or stamp count changes
  }, [cardShape]);

  const choose = useCallback(async (m: { id: string } & Partial<Chosen>) => {
    setBanner(null);
    setBill('');
    setLastVisit(null);
    setFullFx(0);
    setNewSlots(null);
    const unresolved = peekPending(pendingSlot(tid, m.id));
    if (unresolved) setBanner({ tone: 'warn', text: unresolved.expired
      ? `The last stamp for ${customerName(m.name ?? null, m.code ?? '')} did not get an answer and may have been saved. Your next press checks it first: if it was saved, nothing extra is added and you'll be told.`
      : `The last stamp for ${customerName(m.name ?? null, m.code ?? '')} did not get an answer. Press the same stamp again to finish it: it will not add a second stamp.` });
    if (selectedMember.current !== m.id) { giftSeq.current++; setGiftResult(null); }
    selectedMember.current = m.id;
    setChosen({ id: m.id, name: m.name ?? null, code: m.code ?? '', stamps: m.stamps ?? 0, required: m.required ?? rev.stampsRequired, visits: m.visits ?? 0, lastVisitAt: m.lastVisitAt ?? null });
    // phones stack the columns: bring the selected customer up after a pick or a scan
    requestAnimationFrame(() => { if (matchMedia('(max-width: 900px)').matches) chosenRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  }, [rev.stampsRequired, tid]);

  const onCode = useCallback(async (code: string) => {
    try {
      const r = await api<{ member: { id: string; stamps: number; view: { required: number }; firstName: string | null; visitCount: number; memberCode: string; lastVisit: { created_at: number } | null; kind?: string } }>('POST', `/api/t/${tid}/lookup`, { code });
      const m = r.member;
      if (m.kind && m.kind !== kind) refreshCard(true);
      await choose({ id: m.id, name: m.firstName, code: m.memberCode.slice(-6), stamps: m.stamps, required: m.view.required, visits: m.visitCount, lastVisitAt: m.lastVisit?.created_at ?? null });
    } catch (e) {
      setBanner({ tone: 'err', text: (e as Error).message });
    }
  }, [tid, choose]);

  const give = async (qty: 1 | 2 | 3, stampAgain = false, spendCents?: number) => {
    if (!chosen || busy || giftInFlight.current) return;
    setBusy(true);
    // Reuse the same checkout id when retrying the same press (network retry, page refresh, "Stamp again").
    const slot = pendingSlot(tid, chosen.id);
    const p = takePending(slot, { qty, spendCents }, () => ({ key: newKey('visit'), ref: newKey('chk').slice(0, 40) }));
    try {
      const r = await api<{ gift?: CounterGift | null; visit: { id: string; createdAt: number; quantity: number; doubled: boolean }; member: { stamps: number; view: { required: number; rewardsReady: number } }; duplicate: boolean }>(
        'POST', `/api/t/${tid}/visits`, { memberId: chosen.id, checkoutRef: p.ref, quantity: qty, stampAgain, ...(spendCents === undefined ? {} : { spendCents }) }, { idempotencyKey: stampAgain ? newKey('visit') : p.key },
      );
      clearPending(slot);
      const visits = chosen.visits + (r.duplicate ? 0 : 1);
      const who = customerName(chosen.name, chosen.code);
      if (selectedMember.current !== chosen.id) { refreshLists(); return; }
      if (r.gift !== undefined) { giftSeq.current++; setGiftResult({ memberId: chosen.id, gift: r.gift }); }
      setChosen({ ...chosen, stamps: r.member.stamps, required: r.member.view.required, visits, lastVisitAt: r.visit.createdAt });
      setLastVisit({ id: r.visit.id, at: r.visit.createdAt });
      setBill('');
      const ready = r.member.view.rewardsReady > 0;
      const wasReady = Math.floor(chosen.stamps / chosen.required) > 0;
      setNewSlots({ from: chosen.stamps % chosen.required, to: ready ? chosen.required : r.member.stamps % r.member.view.required });
      if (ready && !wasReady) { setFullFx((n) => n + 1); buzz([20, 50, 30]); }
      const got = r.visit.quantity > 1 ? `${r.visit.quantity} stamps${r.visit.doubled ? ' (double stamp day)' : ''}` : 'a stamp';
      setBanner({
        tone: 'ok',
        text: r.duplicate ? `${who}'s earlier stamp was already saved, so nothing extra was added. If this is a new visit, stamp again.` : ready
          ? kind === 'spin' ? `${who} earned a spin! Spin now or on their next visit.` : `${who} filled the card. The reward is ready.`
          : visits === REGULAR ? `${who} is now a regular!` : `${who} got ${got}.`,
      });
      refreshLists();
    } catch (e) {
      const f = e as ApiFailure;
      // Keep the pending press only when the answer was not a decision (network, 5xx, in-progress). Any other answer,
      // COOLDOWN included (the ref dedupe runs first, so that ref never committed), is final: "Stamp again" is a new press.
      if (!keepAfterFailure(f)) clearPending(slot);
      if (f.code === 'COOLDOWN') {
        const at = Number(f.fields?.find((x) => x.field === 'lastStampAt')?.message ?? Date.now());
        const mins = Number(f.fields?.find((x) => x.field === 'cooldownMinutes')?.message ?? Number(f.fields?.find((x) => x.field === 'cooldownHours')?.message ?? 0) * 60);
        const may = f.fields?.find((x) => x.field === 'mayOverride')?.message === 'true';
        // D2: say plainly why, how long the wait is, and who can override (the override is logged in the shop's activity).
        setBanner({ tone: 'warn', text: `${customerName(chosen.name, chosen.code)} was stamped ${ago(at)}. Your shop waits ${cooldownLabel(mins)} between stamps on the same card.${may ? ' Stamp again anyway? It will be noted in your activity log.' : ' Ask the owner or a manager to stamp it again.'} You can change or turn off the wait in Shop details.`, again: may ? { qty, spendCents } : undefined });
      } else if (f.code === 'CARD_KIND_NO_STAMPS' || f.code === 'NOT_A_CHALLENGE' || (f.status === 409 && /design-only/.test(f.message))) {
        refreshCard(true);
        setBanner({ tone: 'warn', text: 'Your card changed since this page opened. The counter now shows the current card. Try again.' });
      } else {
        setBanner({ tone: 'err', text: f.status === 401 ? 'Sign in again to continue.' : f.message });
      }
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!lastVisit || !chosen || giftInFlight.current) return;
    if (!(await confirm.ask('Undo this stamp?', 'The stamp comes off the card and the visit is marked as undone.', 'Undo stamp'))) return;
    try {
      const r = await api<{ gift?: CounterGift | null; member: { stamps: number } }>('POST', `/api/t/${tid}/visits/${lastVisit.id}/reverse`, { reason: 'Undone at the counter' });
      if (selectedMember.current !== chosen.id) { refreshLists(); return; }
      giftSeq.current++;
      setGiftResult({ memberId: chosen.id, gift: r.gift ?? null });
      setChosen({ ...chosen, stamps: r.member.stamps, visits: Math.max(0, chosen.visits - 1) });
      setLastVisit(null);
      setBanner({ tone: 'ok', text: 'Stamp undone.' });
      refreshLists();
    } catch (e) {
      setBanner({ tone: 'err', text: (e as Error).message });
    }
  };

  const redeem = async () => {
    if (!chosen || redeemBusy.current || giftInFlight.current) return;
    redeemBusy.current = true;
    setBusy(true);
    const previous = pendingRedemption.current;
    const action = previous?.memberId === chosen.id ? previous : { memberId: chosen.id, key: newKey('red'), ref: newKey('red') };
    pendingRedemption.current = action;
    try {
      const r = await api<{ member: { stamps: number }; redemption: { rewardText: string; bonusStamps?: number } }>('POST',
        `/api/t/${tid}/redemptions`, { memberId: action.memberId, redemptionRef: action.ref }, { idempotencyKey: action.key });
      pendingRedemption.current = null;
      setChosen(current => current?.id === action.memberId ? { ...current, stamps: r.member.stamps } : current);
      setFullFx(0);
      setNewSlots(null);
      const who = customerName(chosen.name, chosen.code);
      const reward = r.redemption.rewardText;
      const bonus = r.redemption.bonusStamps ? ` ${r.redemption.bonusStamps} thank-you stamp${r.redemption.bonusStamps === 1 ? '' : 's'} added to the new card.` : '';
      if (kind === 'spin') setSpin({ prize: reward, who });
      setBanner({ tone: 'ok', text: `${who} ${kind === 'spin' ? 'won' : 'got'} ${reward}.${bonus}` });
      if (selectedMember.current === action.memberId) void loadGift(action.memberId);
      refreshLists();
    } catch (e) {
      // A lost response must retry the same redemption rather than spend again.
      if (e instanceof ApiFailure && e.status >= 400 && e.status < 500 && e.status !== 429 && !e.retryable) pendingRedemption.current = null;
      if (e instanceof ApiFailure && e.code === 'NO_REWARD_AVAILABLE' && selectedMember.current === action.memberId) {
        // The customer may have used their spin while the till still showed the full card.
        try {
          const { customer } = await api<{ customer: Chosen }>('GET', `/api/t/${tid}/members/${action.memberId}`);
          if (selectedMember.current === action.memberId) {
            setChosen(customer);
            setFullFx(0);
            setNewSlots(null);
            setBanner({ tone: 'warn', text: 'No reward is ready. The card balance has been refreshed.' });
            void loadGift(action.memberId);
          }
        } catch {
          if (selectedMember.current === action.memberId) setBanner({ tone: 'err', text: 'No reward is ready. Reopen this card to check its current balance.' });
        }
        refreshLists();
      } else {
        setBanner({ tone: 'err', text: (e as Error).message });
      }
    } finally {
      redeemBusy.current = false;
      setBusy(false);
    }
  };

  const ready = chosen ? Math.floor(chosen.stamps / chosen.required) : 0;
  const shown = chosen ? (ready > 0 ? chosen.required : chosen.stamps % chosen.required) : 0;
  const style = { ['--pass-bg' as string]: rev.design.cardColor, ['--pass-ink' as string]: inkOn(rev.design.cardColor), ['--pass-stamp' as string]: rev.design.stampColor, ['--pass-stamp-ink' as string]: inkOn(rev.design.stampColor) };

  return (
    <section aria-labelledby="stamp-title">
      <h1 id="stamp-title" className="k-sr">Stamp a card</h1>
      {confirm.node}
      {!counterReady && (
        <p className="k-banner k-banner--warn" style={{ marginBottom: 16 }}>
          {previewOnly ? `${KIND_META[kind].name} is design-only. No checkout actions are available.` : `Preview — counter support for ${KIND_META[kind].name} cards is coming. Visits here are recorded as stamps.`}
        </p>
      )}
      <div className="k-stampgrid hp-counter">
        <div className="k-stamp-left">
          <Scanner compact={Boolean(chosen)} onCode={onCode} />
          {role !== 'staff' && (
            <A className="k-tile hp-counter-tablet" href="/app/station">
              <span className="hp-counter-tablet-icon" aria-hidden="true"><Icon name="scan" /></span>
              <span className="k-grow"><strong>Counter tablet</strong><small>Show a fresh join QR on a tablet by the till</small></span>
              <Icon name="next" />
            </A>
          )}
          <RewardCheck tid={tid} />
          {!chosen && banner && <p className={`k-banner k-banner--${banner.tone}`} role="status">{banner.text}</p>}
          <article className="k-tile k-counter-tile" aria-labelledby="counter-title">
            <span className="hp-counter-today-head">
              <h2 id="counter-title" className="k-tile-label" style={{ fontSize: '1.3rem' }}>Today at the counter</h2>
              {program!.status === 'test' && program!.joinUrl && <a className="k-btn k-btn--sm" href={program!.joinUrl} target="_blank" rel="noopener noreferrer">Rehearse a visit</a>}
            </span>
            <dl className="k-counterstats">
              <div className="k-tile--dark"><dt>Visits</dt><dd>{today.data?.counter.visits ?? '–'}</dd></div>
              <div><dt>New cards</dt><dd>{today.data?.counter.newCards ?? '–'}</dd></div>
              <div><dt>Rewards given</dt><dd>{today.data?.counter.rewards ?? '–'}</dd></div>
            </dl>
            <h3 className="hp-counter-sub">Recent activity</h3>
            <ul className="k-rows" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {(today.data?.feed ?? []).length === 0 && <li className="k-empty">Stamps and new cards show up here.</li>}
              {(today.data?.feed ?? []).slice(0, 8).map((e, i) => {
                const [label, tone] = FEED_LABEL[e.kind] ?? [e.kind, ''];
                return (
                  <li key={e.id} className="k-rowitem" style={{ cursor: 'default' }}>
                    <span className="k-grow"><strong>{customerName(e.first_name, e.tail)}</strong></span>
                    {e.reason === 'override_cooldown' && <span className="k-badge k-badge--warn" data-hp-id={`${UI.activity.override}-${i + 1}`}>{OVERRIDE_LABEL}</span>}
                    <span className={`k-badge${tone ? ` k-badge--${tone}` : ''}`}>{e.kind === 'stamp' && e.quantity > 1 ? `+${e.quantity} stamps` : label}</span>
                    <span className="k-muted">{ago(e.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          </article>
        </div>
        <div className="k-stamp-right">
          <article className="k-tile k-stamp-find" aria-labelledby="find-title">
            <h2 id="find-title" className="k-tile-label" style={{ fontSize: '1.3rem' }}>Find a customer</h2>
            <span role="search" className="k-searchbox">
              <input className="k-input" type="search" aria-label="Search customers" placeholder="Name or card number" value={q} onChange={(e) => setQ(e.target.value)} />
            </span>
            <ul className="k-rows" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {list.data && list.data.members.length === 0 && <li className="k-empty">{q ? 'No one matches that.' : 'No customers yet. Share your code to get the first one.'}</li>}
              {list.data?.members.slice(0, 30).map((m) => (
                <li key={m.id}>
                  <button type="button" className="k-rowitem" aria-current={chosen?.id === m.id ? true : undefined} onClick={() => choose(m)} aria-label={`${customerName(m.name, m.code)}, ${previewOnly ? `${KIND_META[kind].name} preview` : m.challenge ? `day ${m.challenge.done} of ${m.challenge.days}` : `${m.stamps} of ${m.required} stamps`}`}>
                    <span className="k-avatar">{initials(m.name ?? m.code.slice(-2))}</span>
                    <span className="k-grow"><strong>{customerName(m.name, m.code)}</strong><span className="k-muted">{m.lastVisitAt ? `Last visit ${ago(m.lastVisitAt)}` : 'Card saved, no visits yet'}</span></span>
                    {previewOnly ? <span className="k-badge">Preview</span> : m.rewardsReady > 0 ? <span className="k-badge k-badge--lime">{kind === 'spin' ? 'Spin ready' : 'Reward ready'}</span> : <span className="k-badge hp-counter-pill">{m.challenge ? `Day ${m.challenge.done} / ${m.challenge.days}` : `${m.stamps % m.required}/${m.required} stamps`}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </article>
          {chosen && (
            <article ref={chosenRef} className="k-tile hp-counter-selected" aria-labelledby="chosen-name" data-hp-section="counter-selected">
              <header className="k-chosen-head">
                <span className="k-grow">
                  <small className="hp-counter-eyebrow">Selected customer</small>
                  <h2 id="chosen-name" style={{ fontSize: 'var(--k-h2)', fontWeight: 900 }}>{customerName(chosen.name, chosen.code)}</h2>
                  <span className="k-help">
                    {chosen.visits >= REGULAR && <strong style={{ color: 'var(--k-ink)' }}>Regular · </strong>}
                    {plural(chosen.visits, 'visit')}{chosen.lastVisitAt ? ` · last ${ago(chosen.lastVisitAt)}` : ' yet'}
                  </span>
                </span>
                <A className="k-roundbtn" style={{ background: 'var(--k-bg)' }} href={`/app/customers/${chosen.id}`} aria-label={`Open ${customerName(chosen.name, chosen.code)}'s page`} data-hp-id={UI.counter.selected.open}><Icon name="next" /></A>
                <button type="button" className="k-roundbtn" style={{ background: 'var(--k-bg)' }} aria-label="Done with this card" data-hp-id={UI.counter.selected.done} onClick={() => { selectedMember.current = null; giftSeq.current++; setGiftResult(null); setChosen(null); setBanner(null); }}><Icon name="close" /></button>
              </header>
              {previewOnly ? <p className="k-help">No {KIND_META[kind].name} checkout actions are available in this preview.</p> : kind === 'challenge' ? (
                <Suspense fallback={<p className="k-help" aria-busy="true">Loading…</p>}>
                  <ChallengeCounter key={chosen.id} memberId={chosen.id} who={customerName(chosen.name, chosen.code)} code={chosen.code} wallet={walletTab} onDone={refreshLists} onKindChanged={() => refreshCard(true)} />
                </Suspense>
              ) : (
                <>
              <section className="k-minicard" style={style} role="group" aria-label="Their card">
                <span className="k-minicard-top">
                  <span><small>Stamps</small><b>{shown}/{chosen.required}</b></span>
                  <span className="k-badge" style={{ background: 'var(--pass-stamp)', color: 'var(--pass-stamp-ink)' }}>
                    {ready > 0 ? (kind === 'spin' ? `${ready} spin ready` : `${ready} reward ready`) : `${chosen.required - shown} to go`}
                  </span>
                </span>
                <span className="k-slots" style={{ ['--cols' as string]: chosen.required <= 8 ? Math.min(chosen.required, 4) : 6 }}>
                  {Array.from({ length: chosen.required }, (_, i) => (
                    <span key={`${i}-${fullFx}-${shown}`} className="k-slot" data-filled={i < shown} data-last={i === chosen.required - 1} data-new={Boolean(newSlots && i >= newSlots.from && i < newSlots.to && i < shown)}>
                      {i < shown ? <Glyph s={rev.design.symbol} /> : i === chosen.required - 1 ? <Glyph s={kind === 'spin' ? 'wheel' : 'gift'} /> : i + 1}
                    </span>
                  ))}
                </span>
                <span className="k-minicard-foot"><small>{kind === 'spin' ? 'Prizes' : 'Reward'}</small><b>{rev.rewardText}</b></span>
              </section>
              {fullFx > 0 && ready > 0 && (
                <p className="hp-staff-full" role="status" data-testid="staff-full" style={style as React.CSSProperties}>
                  <span className="hp-staff-seal" aria-hidden="true"><Glyph s={kind === 'spin' ? 'wheel' : 'gift'} /></span>
                  <span className="k-grow">Card full. {kind === 'spin' ? 'They have a spin waiting.' : `${rev.rewardText} is ready to hand over.`}</span>
                  <Burst effect={momentEffect} play={fullFx} colours={celebrationColours(rev.design.cardColor, rev.design.stampColor)} />
                </p>
              )}
              {banner && (
                <p className={`k-banner k-banner--${banner.tone}`} role="status">
                  <span className="k-grow">{banner.text}</span>
                  {banner.again && <button type="button" data-hp-id={UI.counter.stamp.again} className="k-btn k-btn--dark k-btn--sm" disabled={busy} onClick={() => banner.again && give(banner.again.qty, true, banner.again.spendCents)}>Stamp again</button>}
                </p>
              )}
              {offers.map((o) => (
                <p key={o.id} className="k-banner" role="status" data-testid="offer-open">
                  <span className="k-grow">Offer on this card: {o.title}</span>
                  <button type="button" className="k-btn k-btn--dark k-btn--sm" disabled={busy} onClick={() => void useOfferNow(o)} data-hp-id={UI.counter.offer.use}>Mark used</button>
                </p>
              ))}
              {gift && (
                <p className="k-banner k-banner--ok" role="status" data-testid="gift-ready">
                  <span className="k-grow">Gift ready: {gift.text}. Hand it over, then mark it collected.</span>
                  <button type="button" className="k-btn k-btn--dark k-btn--sm" disabled={busy || givingGift} onClick={() => void giveGift()} data-hp-id={UI.counter.gift.give}>{givingGift ? 'Marking collected…' : 'Give the gift'}</button>
                </p>
              )}
              {ready > 0 && (
                <button type="button" className="k-btn k-btn--dark k-btn--block" disabled={busy} onClick={() => void redeem()} data-hp-id={UI.counter.reward.redeem}>
                  <Icon name={kind === 'spin' ? 'wheel' : 'gift'} /> {kind === 'spin' ? 'Spin the wheel' : 'Give the reward'}
                </button>
              )}
              {rules?.model === 'per_amount' ? (
                <div className="k-stack-col">
                  <label className="k-field">
                    <span>Bill amount ({currency})</span>
                    <input className="k-input" inputMode="decimal" maxLength={9} value={bill} disabled={busy} data-hp-id={UI.counter.stamp.bill} onChange={(event) => {
                      setBill(event.target.value);
                      if (banner?.again) setBanner(null);
                    }} />
                  </label>
                  <span className="k-help" aria-live="polite">
                    {billStamps > 0 ? `${plural(billStamps, 'stamp')} before any double-day bonus.`
                      : `Enter at least ${currency} ${(rules.amountPerStampCents / 100).toFixed(2)} for one stamp.`}
                  </span>
                  <button type="button" data-hp-id={UI.counter.stamp.give} className="k-btn k-btn--lime k-btn--block"
                    disabled={busy || billStamps < 1} onClick={() => spend !== null && give(1, false, spend)}>Confirm bill and give stamps</button>
                </div>
              ) : (
                <div className="k-stack-col">
                  {rules?.model === 'per_item' && <span className="k-help">Choose how many qualifying items they bought (up to 3).</span>}
                  <span className="k-giverow">
                    <button type="button" data-hp-id={UI.counter.stamp.give} className="k-btn k-btn--lime k-btn--block" disabled={busy} onClick={() => give(1)}>{rules?.model === 'per_item' ? '1 item' : 'Give a stamp'}</button>
                    <button type="button" className="k-btn k-btn--round" disabled={busy} aria-label={rules?.model === 'per_item' ? '2 items' : 'Give 2 stamps'} data-hp-id={UI.counter.stamp.give2} onClick={() => give(2)}>+2</button>
                    <button type="button" className="k-btn k-btn--round" disabled={busy} aria-label={rules?.model === 'per_item' ? '3 items' : 'Give 3 stamps'} data-hp-id={UI.counter.stamp.give3} onClick={() => give(3)}>+3</button>
                  </span>
                </div>
              )}
              {lastVisit && Date.now() - lastVisit.at < 30 * 60_000 && (
                <button type="button" data-hp-id={UI.counter.stamp.undo} className="k-link" onClick={undo} style={{ alignSelf: 'flex-start' }}>Undo the last stamp</button>
              )}
                </>
              )}
            </article>
          )}
          {!chosen && (
            <article ref={chosenRef} className="k-tile hp-counter-selected hp-counter-none" aria-labelledby="chosen-none">
              <small className="hp-counter-eyebrow">Selected customer</small>
              <h2 id="chosen-none">No one yet</h2>
              <p className="k-help">Scan their card or pick them from the list. A scan only finds the card; a stamp goes on when you confirm the paid visit.</p>
            </article>
          )}
        </div>
      </div>
      {spin && kind === 'spin' && (
        <SpinDialog cfg={rev.config as KindConfig['spin']} who={spin.who} prize={spin.prize} onDone={() => setSpin(null)} />
      )}
    </section>
  );
}

export function Progress({ n, of }: { n: number; of: number }) {
  const bars = Math.min(of, 12);
  return (
    <span className="k-progress" role="img" aria-label={`${n} of ${of} stamps`}>
      {Array.from({ length: bars }, (_, i) => <i key={i} data-on={i < Math.round((n / of) * bars)} />)}
    </span>
  );
}

type CamState = 'idle' | 'manual' | 'starting' | 'on' | CamProblem;

/**
 * Camera scanner. One <video> element lives for the whole life of the panel (the v2 bug: the stream went into a
 * hidden video React then replaced, so the preview stayed black and nothing was decoded). getUserMedia runs only
 * from the button press (a user gesture), with the back camera preferred; BarcodeDetector is used when it really
 * supports QR, jsQR otherwise. Every failure keeps the typed-code form on screen.
 */
function Scanner({ compact, onCode }: { compact: boolean; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState<CamState>('idle');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const [cams, setCams] = useState(0);
  const [engine, setEngine] = useState<'native' | 'jsqr' | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef(0);
  const [manual, setManual] = useState('');
  const [manualErr, setManualErr] = useState('');

  const release = useCallback(() => {
    runRef.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (video.current) video.current.srcObject = null;
    setTorch({ available: false, on: false });
  }, []);

  const start = async (face: 'environment' | 'user' = facing) => {
    release();
    const pre = preflight(window);
    if (pre) return setCam(pre);
    const run = ++runRef.current;
    setCam('starting');
    let stream: MediaStream;
    try {
      // Called straight from the click handler: browsers only show the permission prompt for a user gesture.
      stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(face));
    } catch (e) {
      if (run === runRef.current) setCam(cameraProblem(e));
      return;
    }
    if (run !== runRef.current) return stream.getTracks().forEach((t) => t.stop());
    streamRef.current = stream;
    const v = video.current!;
    v.srcObject = stream;
    try {
      await v.play();
    } catch (e) {
      // Autoplay rules: muted + playsInline makes this succeed on Android Chrome and iOS Safari.
      if ((e as Error).name !== 'AbortError') {
        release();
        return setCam('failed');
      }
    }
    setCam('on');
    const track = stream.getVideoTracks()[0];
    setTorch({ available: hasTorch(track), on: false });
    navigator.mediaDevices.enumerateDevices?.().then((d) => setCams(d.filter((x) => x.kind === 'videoinput').length), () => undefined);
    let det: QrDetector;
    try {
      det = await createDetector();
    } catch {
      release();
      return setCam('unsupported');
    }
    setEngine(det.kind);
    const tick = async () => {
      if (run !== runRef.current) return;
      try {
        const hit = (await det.detect(v)).map(extractCode).find((c): c is string => Boolean(c));
        if (hit) {
          release();
          setCam('idle');
          navigator.vibrate?.(30);
          return onCode(hit);
        }
      } catch {
        /* frame not ready yet */
      }
      setTimeout(() => void tick(), det.kind === 'native' ? 120 : 180);
    };
    void tick();
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch.on } as MediaTrackConstraintSet] });
      setTorch({ available: true, on: !torch.on });
    } catch {
      setTorch({ available: false, on: false });
    }
  };
  const flip = () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    void start(next);
  };
  const stopCam = () => {
    release();
    setCam('idle');
  };

  useEffect(() => {
    // Give the camera back when the tab is hidden (phones lock it otherwise) and when the page unmounts.
    const onHide = () => {
      if (document.hidden && streamRef.current) {
        release();
        setCam('idle');
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      release();
    };
  }, [release]);

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    const code = extractCode(manual) ?? manual.trim().toUpperCase();
    if (!code) return setManualErr('Type the code under their QR.');
    setManualErr('');
    onCode(code);
  };

  const open = cam !== 'idle';
  const problem = cam !== 'idle' && cam !== 'manual' && cam !== 'starting' && cam !== 'on' ? cam : null;
  return (
    <section className={open ? 'k-tile k-tile--dark k-scanner' : 'k-scanner-idle'} aria-label={open ? 'Card scanner' : undefined} data-hp-section="counter-scanner" data-cam={cam} data-engine={engine ?? undefined}>
      {/* The one video element: never unmounted, so the stream it holds is the one on screen. */}
      <video ref={video} className="k-scanvideo" muted playsInline autoPlay aria-label="Camera view" hidden={cam !== 'on' && cam !== 'starting'} />
      {!open && (
        <>
          <button type="button" data-hp-id={UI.counter.scan.button} className={`k-tile k-tile--lime k-scanbig${compact ? ' k-scanbig--compact' : ''}`} onClick={() => void start()} aria-label={compact ? 'Scan the next card' : 'Scan a card. It finds the card as soon as it reads the code.'}>
            <span className="k-scanicon"><Icon name="scan" size={30} /></span>
            {compact ? <strong style={{ fontSize: '1.2rem', fontWeight: 900 }}>Scan the next card</strong> : (
              <span className="k-tile-foot">
                <strong style={{ fontSize: 'clamp(2rem,4vw,3rem)', fontWeight: 900, display: 'block', letterSpacing: '-0.04em' }}>Scan a card</strong>
                <span>It finds the card as soon as it reads the code.</span>
              </span>
            )}
          </button>
          <button type="button" data-hp-id={UI.counter.scan.manual} className="k-link k-scan-type" onClick={() => setCam('manual')}>Type a card code instead</button>
        </>
      )}
      {open && (
        <>
          {cam === 'starting' && <p className="k-help" role="status">Opening the camera…</p>}
          {cam === 'on' && (
            <span className="k-scantools">
              <span className="k-help k-grow" role="status">Point the camera at the QR on their card.</span>
              {torch.available && <button type="button" className="k-btn k-btn--sm k-btn--ghostdark" aria-pressed={torch.on} onClick={() => void toggleTorch()}>{torch.on ? 'Light off' : 'Light on'}</button>}
              {cams > 1 && <button type="button" className="k-btn k-btn--sm k-btn--ghostdark" onClick={flip}>Switch camera</button>}
            </span>
          )}
          {problem && (
            <p className="k-banner k-banner--info k-scanproblem" role="alert">
              <span className="k-grow">{PROBLEM_TEXT[problem]}</span>
              {problem !== 'unsupported' && problem !== 'insecure' && problem !== 'no-camera' && (
                <button type="button" className="k-btn k-btn--dark k-btn--sm" onClick={() => void start()}>Try again</button>
              )}
            </p>
          )}
          <form className="k-actions" onSubmit={submitManual} noValidate>
            <input className="k-input" style={{ maxWidth: 240 }} aria-label="Card code" placeholder="HP… code" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={manual} onChange={(e) => setManual(e.target.value)} aria-invalid={manualErr ? true : undefined} aria-describedby={manualErr ? 'manual-err' : undefined} />
            <button type="submit" className="k-btn k-btn--lime">Find</button>
            <button type="button" className="k-btn k-btn--dark" style={{ background: 'var(--k-dark-2)' }} onClick={stopCam}>{cam === 'on' || cam === 'starting' ? 'Stop camera' : 'Close'}</button>
          </form>
          {manualErr && <p id="manual-err" className="k-help" role="alert">{manualErr}</p>}
          {cam === 'manual' && <button type="button" className="k-link k-link--light" onClick={() => void start()}>Use the camera</button>}
        </>
      )}
    </section>
  );
}

function SpinDialog({ cfg, who, prize, onDone }: { cfg: KindConfig['spin']; who: string; prize: string; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [angle, setAngle] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const weights = cfg.prizes.map(p => ODDS_WEIGHT[p.odds]);
  const index = cfg.prizes.findIndex(p => p.title === prize);
  // A stale local artwork preview must not invent a sector for a newly published prize.
  const midpoint = index < 0 ? 0 : (weights.slice(0, index).reduce((a, b) => a + b, 0) + weights[index]! / 2)
    / weights.reduce((a, b) => a + b, 0) * 360;
  useEffect(() => {
    const modal = ref.current;
    if (modal && !modal.open) modal.showModal();
    if (index < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRevealed(true);
      return;
    }
    const start = setTimeout(() => setAngle(360 * 6 - midpoint), 65);
    const finish = setTimeout(() => setRevealed(true), 3100);
    return () => { clearTimeout(start); clearTimeout(finish); };
  }, [index, midpoint]);
  return (
    <dialog ref={ref} className="k-dialog k-dialog--full" aria-labelledby="spin-title" data-hp-section="counter-spin" onCancel={(e) => { e.preventDefault(); if (revealed) onDone(); }}>
      <div className="k-dialog-in" style={{ color: '#fff', alignItems: 'center', textAlign: 'center', justifyContent: 'center', minHeight: '100%' }}>
        <small style={{ letterSpacing: '0.12em', fontWeight: 800 }}>{revealed ? `${who.toUpperCase()} WON` : 'SPIN TO WIN'}</small>
        <h2 id="spin-title" aria-live="polite" style={{ fontSize: '2.2rem' }}>{revealed ? prize : `Spinning for ${who}`}</h2>
        {!revealed && <div style={{ width: 'min(100%, 280px)' }}>
          <SetupPrizeWheel prizes={cfg.prizes} rotation={angle} />
        </div>}
        {revealed && <p>Hand over this prize. It’s recorded in the customer’s history.</p>}
        {revealed && <button type="button" className="k-btn k-btn--lime" onClick={onDone} autoFocus>Done</button>}
      </div>
    </dialog>
  );
}

/**
 * Reward Studio: staff check the reference on a customer's metal reward card (GET /api/t/:tid/redemptions/by-ref/:ref,
 * tenant-scoped, read-only). Shows the reward, when it was used (shop clock) and whether the 15-minute ticket is live.
 */
function RewardCheck({ tid }: { tid: string }) {
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const check = async () => {
    const q = ref.trim();
    if (!q) return;
    setBusy(true);
    try {
      const r = await api<{ redemption: { reward: string; status: string; redeemedAtIso: string; live: boolean; cardTail: string } }>('GET', `/api/t/${tid}/redemptions/by-ref/${encodeURIComponent(q)}`);
      const d = r.redemption;
      const at = new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(d.redeemedAtIso));
      setRes({ ok: d.live, text: d.status === 'reversed' ? `${d.reward}: this reward was reversed. Do not hand it over.` : d.live ? `${d.reward}, used at ${at} on card …${d.cardTail}. Live: hand it over once.` : `${d.reward}, used at ${at} on card …${d.cardTail}. Older than 15 minutes: do not accept it.` });
    } catch {
      setRes({ ok: false, text: 'No reward with that reference at this shop.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="k-tile hp-reward-check" data-hp-id={UI.rewardCheck.panel}>
      <summary data-hp-id={UI.rewardCheck.summary}>Check a reward</summary>
      <form onSubmit={(e) => { e.preventDefault(); void check(); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }} data-hp-id={UI.rewardCheck.form}>
        <label className="k-sr" htmlFor="reward-check-ref">Reference on the customer&apos;s reward card</label>
        <input id="reward-check-ref" className="k-input" style={{ flex: '1 1 160px', fontFamily: 'ui-monospace, monospace' }} placeholder="Reference, like 7K3M Q9XD" maxLength={10} value={ref} onChange={(e) => setRef(e.target.value)} data-hp-id={UI.rewardCheck.input} autoComplete="off" />
        <button type="submit" className="k-btn" disabled={busy || !ref.trim()} data-hp-id={UI.rewardCheck.button}>Check</button>
      </form>
      {res && <p className={`k-banner k-banner--${res.ok ? 'ok' : 'warn'}`} role="status" data-hp-id={UI.rewardCheck.result} style={{ marginTop: 10 }}>{res.text}</p>}
    </details>
  );
}
