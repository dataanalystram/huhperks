// Counter tablet screens (v3.2): /station (the tablet by the till) and /s (the customer's phone after scanning it).
import { useEffect, useRef, useState } from 'react';
import { A, navigate, useTitle } from '../lib/router';
import { api, ApiFailure } from '../lib/api';
import { MiniQr } from '../app/pass';
import { inkOn } from '../../shared/schemas/design';
import { cards } from './Customer';
import '../app/theme.css';
import { cardDesign } from '../../shared/schemas/design';
const DEFAULT_DESIGN = cardDesign.parse({});

const STATION_KEY = 'hp_station_token';

interface CodeResp { shopName: string; accepting: boolean; counterOnly?: boolean; stampUrl: string; expiresAt: number; windowMs: number; pollMs?: number; joinUrl: string | null; stampsRequired: number | null; rewardText: string | null; design: { cardColor?: string; stampColor?: string } | null }

export function StationScreen() {
  useTitle('Counter tablet');
  const [d, setD] = useState<CodeResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [left, setLeft] = useState(20);
  const tok = typeof localStorage !== 'undefined' ? localStorage.getItem(STATION_KEY) : null;
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!tok) return;
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch('/api/station/code', { headers: { 'x-station-token': tok } });
        const j = (await r.json()) as CodeResp & { error?: { message?: string } };
        if (!r.ok) { setErr(j?.error?.message ?? 'This tablet cannot show a code right now.'); return; }
        if (stop) return;
        setErr(null);
        setD(j as CodeResp);
        // ROADMAP-2 Phase 1: a code gives one stamp, so ask again every few seconds (pollMs) to show the next one soon
        const wait = Math.max(500, Math.min((j as CodeResp).pollMs ?? 3000, (j as CodeResp).expiresAt - Date.now() + 150));
        timer.current = window.setTimeout(load, wait);
      } catch {
        setErr('No connection. The code comes back when the tablet is online.');
        timer.current = window.setTimeout(load, 5000);
      }
    };
    void load();
    return () => { stop = true; window.clearTimeout(timer.current); };
  }, [tok]);
  // The tablet stands by the till all day: keep its screen awake while the code shows (Screen Wake Lock, where the
  // browser has it; the lock drops when the tab is hidden, so take it again when it comes back).
  useEffect(() => {
    if (!tok || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const take = async () => { try { if (document.visibilityState === 'visible') lock = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen'); } catch { /* not allowed: the screen may dim, the code still works */ } };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => { document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => undefined); };
  }, [tok]);
  const [confirmOff, setConfirmOff] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => setLeft(d ? Math.max(0, Math.ceil((d.expiresAt - Date.now()) / 1000)) : 20), 250);
    return () => window.clearInterval(t);
  }, [d]);
  if (!tok) {
    return (
      <main id="main" tabIndex={-1} className="hp-station hp-station--setup">
        <h1>Counter tablet</h1>
        <p>This device is not the counter tablet yet. Sign in on it, open Shop, then Counter tablet, and tap Use this device.</p>
        <A className="k-btn k-btn--lime" href="/app/station">Set it up</A>
      </main>
    );
  }
  const card = d?.design?.cardColor ?? DEFAULT_DESIGN.cardColor;
  const accent = d?.design?.stampColor ?? DEFAULT_DESIGN.stampColor;
  return (
    <main id="main" tabIndex={-1} className="hp-station" style={{ background: card, color: inkOn(card) }} data-testid="station">
      <header className="hp-station-top">
        <strong>{d?.shopName ?? ''}</strong>
        <A className="hp-station-exit" href="/app" style={{ color: inkOn(card) }}>Exit</A>
      </header>
      {err && <p className="k-banner" role="alert">{err}</p>}
      <section className="hp-station-main">
        <div className="hp-station-scan">
          <h1>{d?.counterOnly ? 'Show your card to staff' : 'Scan for your stamp'}</h1>
          {(!d || d.accepting) && <p>Open your phone camera and point it here.</p>}
          {d && d.accepting ? (
            <span className="hp-station-qr" data-testid="station-qr" data-url={d.stampUrl}><MiniQr value={d.stampUrl} size={300} /></span>
          ) : d ? <p className="k-banner">{d.counterOnly ? 'This card is checked by staff at the counter.' : 'The card is paused, so the tablet is not stamping right now.'}</p> : <p aria-busy="true">Loading…</p>}
          {d?.accepting && <p className="hp-station-note">The code changes every 20 seconds. <span aria-live="off" data-testid="station-left">{left}s</span></p>}
          {d?.accepting && <span className="hp-station-bar" role="progressbar" aria-label="Time until the code changes" aria-valuemin={0} aria-valuemax={Math.round(d.windowMs / 1000)} aria-valuenow={left}><i style={{ width: `${Math.min(100, (left * 1000 * 100) / d.windowMs)}%`, background: accent }} /></span>}
        </div>
        {d?.joinUrl && (
          <aside className="hp-station-new" style={{ background: accent, color: inkOn(accent) }}>
            <h2>New here?</h2>
            <p>Scan to get your card.{d.stampsRequired && d.rewardText ? ` ${d.stampsRequired} stamps get you ${d.rewardText.charAt(0).toLowerCase()}${d.rewardText.slice(1)}.` : ''}</p>
            <MiniQr value={d.joinUrl} size={160} />
            <small>No app. It goes straight into Google Wallet.</small>
          </aside>
        )}
      </section>
      {confirmOff ? (
        <span className="hp-station-confirm" role="group" aria-label="Stop using this tablet?">
          Stop showing the stamp code here?{' '}
          <button type="button" className="k-btn k-btn--sm" data-testid="station-off-yes" onClick={() => { localStorage.removeItem(STATION_KEY); navigate('/app/station'); }}>Yes, stop</button>{' '}
          <button type="button" className="k-btn k-btn--sm" onClick={() => setConfirmOff(false)}>Keep it</button>
        </span>
      ) : (
        <button type="button" className="hp-station-off" onClick={() => setConfirmOff(true)}>Stop using this tablet</button>
      )}
    </main>
  );
}

export function StationStampPage({ code }: { code: string }) {
  useTitle('Your stamp');
  const [state, setState] = useState<{ ok: true; stamps: number; required: number; ready: number; dup: boolean } | { ok: false; code: string; msg: string } | null>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const tokens = Object.values(cards());
    if (!tokens.length) { setState({ ok: false, code: 'NO_CARD_HERE', msg: 'There is no card on this phone yet. Scan the "New here?" code on the tablet to get one.' }); return; }
    api<{ stamps: number; duplicate: boolean; view: { filled: number; required: number; rewardsReady: number } }>('POST', '/api/public/station/stamp', { code, cardTokens: tokens })
      .then((r) => setState({ ok: true, stamps: r.view.filled, required: r.view.required, ready: r.view.rewardsReady, dup: r.duplicate }))
      .catch((e: ApiFailure) => setState({ ok: false, code: e.code ?? 'ERROR', msg: e.message }));
  }, [code]);
  const cardLink = (() => { const t = Object.values(cards())[0]; return t ? `/card#${t}` : null; })();
  return (
    <main id="main" tabIndex={-1} className="k-pub-main hp-stamped" data-testid="station-stamp">
      {!state && <p aria-busy="true">Adding your stamp…</p>}
      {state?.ok && (
        <>
          <h1 data-testid="stamped-title">{state.dup ? 'Already stamped' : 'Stamped!'}</h1>
          <p className="k-num" data-testid="stamped-count">{state.stamps}/{state.required}</p>
          <p>{state.ready > 0 ? 'Your card is full. Show it at the counter for your reward.' : `${state.required - state.stamps} to go.`}</p>
        </>
      )}
      {state && !state.ok && (
        <>
          <h1>{state.code === 'COOLDOWN' ? 'You are stamped for this visit' : state.code === 'CODE_EXPIRED' || state.code === 'CODE_USED' ? 'Scan again' : 'No stamp this time'}</h1>
          <p role="status" data-testid="stamped-error">{state.msg}</p>
        </>
      )}
      {cardLink && <A className="k-btn k-btn--lime" href={cardLink}>Open my card</A>}
    </main>
  );
}
