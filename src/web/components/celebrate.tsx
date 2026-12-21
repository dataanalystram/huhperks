/**
 * WEB-ONLY reward moments (v3.2, 12 Dec 2026). None of this exists inside Google Wallet: a pass cannot animate,
 * play sound or vibrate (its full-card state is the static hero swap + the reward-ready message, see
 * docs/GOOGLE-WALLET-SETUP.md §9). These run on HuhPerks' own pages only:
 *   - <Burst>        canvas particle layer: confetti, stamp rain, fireworks, sparkle or burst (the shop's choice),
 *                    ~1.8 s, sized to the screen, devicePixelRatio-aware, skipped entirely under prefers-reduced-motion.
 *   - <RewardMoment> full-screen "card is full" sheet in the shop's colours: a seal that presses in, the owner's
 *                    headline/message with {name} {visits} {reward}, swipe to redeem (when the shop allows it) or a
 *                    counter note, and "not now". A short vibration where the phone supports it.
 *   - <LiveTicket>   the "show this to the staff" ticket after a customer redeems: slowly moving colour field, LIVE
 *                    pill, a clock that ticks every second, time since redeeming and thank-you stamps. Moving colour
 *                    + ticking clock = staff can tell it is live, not a screenshot. Expires after 15 minutes.
 *   - <SwipeToRedeem> accessible slider (drag, or focus + Enter / arrow keys).
 * Original design and words; nothing here copies another product's art or text.
 */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import './celebrate.css';
import { celebrationColours, inkOn } from '../../shared/schemas/design';
import { LottieMoment } from './LottieMoment';
import { lottieFor } from '../lib/lottie-manifest';

export type Effect = 'confetti' | 'stamp_rain' | 'fireworks' | 'sparkle' | 'burst' | 'finale' | 'foil' | 'arcade' | 'quiet';
/** Gold used by the prototype's Arcade Finale and Foil stamp (desk.css --gold family). */
const GOLD = ['#FFD66B', '#F5B83D', '#FFF1B8', '#E2A12B'];

export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A short, gentle buzz where supported (Android Chrome). Never on iOS (no API) and never under reduced motion. */
export function buzz(pattern: number[] = [16, 60, 24]) {
  if (prefersReducedMotion()) return false;
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' ? navigator.vibrate(pattern) : false;
  } catch {
    return false;
  }
}

/** "{name}, ..." placeholders; missing name falls back to a neutral word so the line still reads. */
export function fillMoment(text: string, v: { name: string | null; visits: number; reward: string }) {
  return text
    .replace(/\{name\}/g, v.name || 'You')
    .replace(/\{visits\}/g, String(v.visits))
    .replace(/\{reward\}/g, v.reward);
}

// ------------------------------------------------------------------------------------------- particles
interface P { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; c: string; shape: 'rect' | 'dot' | 'star' | 'seal' | 'spark'; life: number; age: number; delay: number; g: number; drag: number; tw: number; burstAt?: number }
// nosemgrep: node_insecure_random_generator -- decorative particle motion only, no security use
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
// nosemgrep: node_insecure_random_generator -- decorative particle colour/shape only
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;

function spawn(effect: Effect, w: number, h: number, colours: string[]): P[] {
  const k = Math.min(1.35, Math.max(0.55, Math.sqrt((w * h) / 300_000)));
  const base = (o: Partial<P>): P => ({ x: 0, y: 0, vx: 0, vy: 0, r: 6, rot: rnd(0, 6.28), vr: rnd(-6, 6), c: pick(colours), shape: 'rect', life: 2.2, age: 0, delay: 0, g: 0, drag: 0.6, tw: rnd(0, 6.28), ...o });
  const out: P[] = [];
  if (effect === 'confetti') {
    // two fans from the lower corners, crossing in the middle
    for (let i = 0; i < Math.round(130 * k); i++) {
      const left = i % 2 === 0;
      const a = rnd(58, 78) * (Math.PI / 180);
      const v = h * rnd(1.35, 2.05);
      // nosemgrep: node_insecure_random_generator -- decorative particle shape only
      out.push(base({ x: left ? -8 : w + 8, y: h * rnd(0.7, 0.92), vx: Math.cos(a) * v * (left ? 1 : -1) * rnd(0.5, 0.9), vy: -Math.sin(a) * v, r: rnd(5, 10), shape: Math.random() < 0.78 ? 'rect' : 'dot', delay: rnd(0, 0.3), life: rnd(2, 2.6), g: h * 1.15, drag: 1.25 }));
    }
  } else if (effect === 'stamp_rain') {
    for (let i = 0; i < Math.round(24 * k); i++) out.push(base({ x: rnd(0.06, 0.94) * w, y: -30, vx: rnd(-18, 18), vy: h * rnd(0.35, 0.6), r: rnd(13, 22), shape: 'seal', c: colours[0]!, delay: rnd(0, 1.1), life: 2.6, g: h * 0.5, drag: 0.4, vr: rnd(-1.4, 1.4) }));
    for (let i = 0; i < Math.round(26 * k); i++) out.push(base({ x: rnd(0, w), y: -10, vy: h * rnd(0.4, 0.7), r: rnd(2, 3.5), shape: 'dot', delay: rnd(0, 1.3), life: 2.2, g: h * 0.4 }));
  } else if (effect === 'fireworks') {
    for (let i = 0; i < Math.round(5 * Math.min(1.2, k + 0.2)); i++) {
      const tx = rnd(0.18, 0.82) * w, ty = rnd(0.16, 0.45) * h;
      out.push(base({ x: tx + rnd(-30, 30), y: h + 10, vx: 0, vy: -(h + 10 - ty) / 0.55, r: 3, shape: 'spark', c: pick(colours), delay: i * 0.28 + rnd(0, 0.1), life: 0.55, g: 0, drag: 0, burstAt: ty }));
    }
  } else if (effect === 'sparkle') {
    for (let i = 0; i < Math.round(56 * k); i++) out.push(base({ x: rnd(0.04, 0.96) * w, y: rnd(0.06, 0.94) * h, vy: -rnd(6, 20), r: rnd(5, 13), shape: 'star', delay: rnd(0, 1.4), life: rnd(0.7, 1.1), vr: rnd(-0.8, 0.8) }));
  } else if (effect === 'quiet') {
    // Quiet gold seal: no particles at all
  } else if (effect === 'foil') {
    // Foil stamp: a few gold flecks lift off where the press lands
    for (let i = 0; i < Math.round(26 * k); i++) out.push(base({ x: w / 2 + rnd(-60, 60), y: h * 0.4 + rnd(-20, 20), vx: rnd(-70, 70), vy: -rnd(40, 140), r: rnd(3, 7), shape: 'star', c: pick(GOLD), delay: rnd(0.15, 0.45), life: rnd(0.9, 1.3), g: h * 0.25, drag: 1.2 }));
  } else if (effect === 'arcade') {
    // Level up: pixel squares rising in phosphor trails
    const green = ['#7CFF6B', '#D5FF39', ...colours.slice(0, 2)];
    for (let i = 0; i < Math.round(70 * k); i++) out.push(base({ x: rnd(0.05, 0.95) * w, y: h + 10, vy: -h * rnd(0.55, 1), r: rnd(4, 8), rot: 0, vr: 0, shape: 'rect', c: pick(green), delay: rnd(0, 0.9), life: rnd(1.2, 1.7), g: 0, drag: 0.2 }));
  } else if (effect === 'finale') {
    // Arcade Finale: a gold burst plus foil stars from the centre
    const cx = w / 2, cy = h * 0.42;
    for (let i = 0; i < Math.round(120 * k); i++) {
      const a = rnd(0, 6.28), v = Math.max(w, h) * rnd(0.45, 1.05);
      out.push(base({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(4, 9), shape: pick(['rect', 'star', 'star'] as P['shape'][]), c: i % 3 ? pick(GOLD) : pick(colours), life: rnd(1.2, 1.8), g: h * 0.55, drag: 2 }));
    }
  } else {
    const cx = w / 2, cy = h * 0.42;
    for (let i = 0; i < Math.round(110 * k); i++) {
      const a = rnd(0, 6.28), v = Math.max(w, h) * rnd(0.5, 1.15);
      out.push(base({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(4, 9), shape: pick(['rect', 'dot', 'star'] as P['shape'][]), life: rnd(1.1, 1.6), g: h * 0.6, drag: 2.2 }));
    }
  }
  return out;
}

function star(g: CanvasRenderingContext2D, r: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, rr = i % 2 ? r * 0.32 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

/**
 * Particle layer. Plays once per `play` change (a counter), then calls onDone. Does nothing at all under
 * prefers-reduced-motion (onDone is called on the next tick so callers stay in step).
 */
export function Burst({ effect, play, colours, onDone }: { effect: Effect; play: number; colours: string[]; onDone?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!play) return;
    const c = ref.current;
    if (!c || prefersReducedMotion()) {
      const t = setTimeout(() => done.current?.(), 0);
      return () => clearTimeout(t);
    }
    const g = c.getContext('2d');
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let ps = spawn(effect, w, h, colours);
    let raf = 0, last = performance.now(), t = 0;
    c.dataset.playing = 'true';
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      g.clearRect(0, 0, w, h);
      const born: P[] = [];
      let alive = 0;
      for (const p of ps) {
        if (t < p.delay) { alive++; continue; }
        p.age += dt;
        if (p.age > p.life) continue;
        p.vx *= 1 - p.drag * dt;
        p.vy = p.vy * (1 - p.drag * dt) + p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.shape === 'spark' && p.burstAt !== undefined && p.y <= p.burstAt) {
          p.age = p.life;
          for (let i = 0; i < 38; i++) {
            const a = (i / 38) * 6.28 + rnd(-0.05, 0.05), v = rnd(110, 240);
            born.push({ ...p, shape: 'dot', burstAt: undefined, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(1.8, 3.2), life: rnd(0.9, 1.3), age: 0, delay: 0, g: 140, drag: 1.4, c: pick(colours) });
          }
          continue;
        }
        alive++;
        const fade = p.shape === 'star' ? Math.sin(Math.PI * Math.min(1, p.age / p.life)) : Math.min(1, (p.life - p.age) / 0.45);
        g.save();
        g.globalAlpha = Math.max(0, fade);
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.c;
        if (p.shape === 'rect') { g.scale(1, Math.cos(p.tw + p.age * 9)); g.fillRect(-p.r / 2, -p.r / 3, p.r, p.r * 0.66); }
        else if (p.shape === 'dot' || p.shape === 'spark') { g.beginPath(); g.arc(0, 0, p.r / 2, 0, 6.28); g.fill(); }
        else if (p.shape === 'star') star(g, p.r);
        else {
          // a little seal: filled disc, inner ring, check mark
          g.beginPath(); g.arc(0, 0, p.r, 0, 6.28); g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1.2, p.r * 0.1);
          g.beginPath(); g.arc(0, 0, p.r * 0.72, 0, 6.28); g.stroke();
          g.beginPath(); g.moveTo(-p.r * 0.32, 0); g.lineTo(-p.r * 0.06, p.r * 0.26); g.lineTo(p.r * 0.36, -p.r * 0.24); g.stroke();
        }
        g.restore();
      }
      if (born.length) ps = ps.concat(born);
      if ((alive === 0 && t > 0.3) || t > 3.2) {
        g.clearRect(0, 0, w, h);
        c.dataset.playing = 'false';
        done.current?.();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); g.clearRect(0, 0, w, h); c.dataset.playing = 'false'; };
  }, [play, effect, colours]);
  return <canvas ref={ref} className="hp-burst" aria-hidden="true" data-effect={effect} />;
}

// ------------------------------------------------------------------------------------------- swipe
export function SwipeToRedeem({ label, busy, onComplete, colours }: { label: string; busy?: boolean; onComplete: () => void | Promise<unknown>; colours: { track: string; knob: string; knobInk: string; text: string } }) {
  const [v, setV] = useState(0);
  const fired = useRef(false);
  const finish = () => {
    if (fired.current || busy) return;
    fired.current = true;
    setV(100);
    buzz([12]);
    void Promise.resolve(onComplete()).finally(() => { fired.current = false; setV(0); });
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); }
  };
  return (
    <span className="hp-swipe" style={{ ['--sw-track' as string]: colours.track, ['--sw-knob' as string]: colours.knob, ['--sw-knob-ink' as string]: colours.knobInk, ['--sw-text' as string]: colours.text, ['--sw-v' as string]: `${v}%` } as CSSProperties}>
      <span className="hp-swipe-label" aria-hidden="true">{busy ? 'One moment…' : label}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={v}
        disabled={busy}
        aria-label={`${label}. Or press Enter.`}
        onChange={(e) => { const n = Number(e.target.value); setV(n); if (n >= 92) finish(); }}
        onPointerUp={() => { if (!fired.current) setV(0); }}
        onTouchEnd={() => { if (!fired.current) setV(0); }}
        onKeyDown={onKey}
      />
    </span>
  );
}

// ------------------------------------------------------------------------------------------- reward sheet
export interface MomentView { effect: Effect; headline: string; message: string; selfRedeem: boolean; thankYouStamps: number }

export function RewardMoment(p: {
  shopName: string;
  reward: string;
  spin?: boolean;
  name: string | null;
  visits: number;
  moment: MomentView;
  /** false when the customer reopens the sheet themselves: no particles or buzz again (once per reward) */
  celebrate?: boolean;
  colours: { bg: string; ink: string; accent: string; accentInk: string };
  busy?: boolean;
  error?: string | null;
  onRedeem: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [play, setPlay] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // reveal: particles start as the seal lands (~280 ms), with a short buzz
    const t = p.celebrate === false ? undefined : setTimeout(() => { setPlay((n) => n + 1); buzz(); }, prefersReducedMotion() ? 0 : 280);
    closeRef.current?.focus({ preventScroll: true });
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', esc);
    return () => { if (t) clearTimeout(t); window.removeEventListener('keydown', esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const v = { name: p.name, visits: p.visits, reward: p.reward };
  const reward = p.reward.charAt(0).toLowerCase() + p.reward.slice(1);
  return (
    <div className="hp-moment" data-celebrate={p.celebrate !== false} role="dialog" aria-modal="true" aria-labelledby="hp-moment-h" data-testid="reward-moment" style={{ ['--m-bg' as string]: p.colours.bg, ['--m-ink' as string]: p.colours.ink, ['--m-accent' as string]: p.colours.accent, ['--m-accent-ink' as string]: p.colours.accentInk } as CSSProperties}>
      <div className="hp-moment-in">
        <span className="hp-seal" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10h16v11H4zM3 6h18v4H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z" /></svg>
          {/* celebration-lottie: the gift opens over the seal (Foil: the stamp presses; Finale: plus confetti), once, with the particles */}
          <LottieMoment names={lottieFor('ready', p.moment.effect)} play={play} hpId="customer-card.lottie.reward" prefetch={p.celebrate !== false} className="hp-lottie--seal" />
        </span>
        <small className="hp-moment-shop">{p.shopName}</small>
        <h2 id="hp-moment-h">{fillMoment(p.moment.headline, v)}</h2>
        <p>{fillMoment(p.moment.message, v)}</p>
        {p.moment.thankYouStamps > 0 && <p className="hp-moment-bonus">Plus {p.moment.thankYouStamps} thank-you stamp{p.moment.thankYouStamps === 1 ? '' : 's'} on your next card.</p>}
        {p.moment.selfRedeem ? (
          <SwipeToRedeem label={p.spin ? 'Swipe to reveal your prize' : `Swipe to use ${reward}`} busy={p.busy} onComplete={p.onRedeem} colours={{ track: 'color-mix(in srgb, var(--m-ink) 14%, transparent)', knob: p.colours.accent, knobInk: p.colours.accentInk, text: p.colours.ink }} />
        ) : (
          <p className="hp-moment-note" role="status">{p.spin ? 'Show this card at the counter and staff will spin for you.' : 'Show this card at the counter and the staff will hand it over.'}</p>
        )}
        {p.moment.selfRedeem && <small className="hp-moment-hint">Swipe at the counter, when you are ready to receive it.</small>}
        {p.error && <p className="hp-moment-err" role="alert">{p.error}</p>}
        <button ref={closeRef} type="button" className="hp-moment-later" onClick={p.onClose}>Not now, back to my card</button>
      </div>
      <Burst effect={p.moment.effect} play={play} colours={celebrationColours(p.colours.bg, p.colours.accent)} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------- live ticket
export const TICKET_LIFETIME_MS = 15 * 60_000;

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
const two = (n: number) => String(n).padStart(2, '0');

export function LiveTicket({ shopName, name, reward, redeemedAt, thankYouStamps, onDone, cardColor, stampColor }: { shopName: string; name: string | null; reward: string; redeemedAt: number; thankYouStamps: number; onDone: () => void; cardColor: string; stampColor: string }) {
  const pal = celebrationColours(cardColor, stampColor);
  const now = useNow();
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { doneRef.current?.focus({ preventScroll: true }); buzz([10, 40, 10]); }, []);
  const since = Math.max(0, Math.floor((now.getTime() - redeemedAt) / 1000));
  const expired = now.getTime() - redeemedAt > TICKET_LIFETIME_MS;
  const clock = `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
  const at = new Date(redeemedAt);
  return (
    <div className="hp-ticket-screen" role="dialog" aria-modal="true" aria-labelledby="hp-ticket-h" data-testid="live-ticket" style={{ ...Object.fromEntries(pal.map((c, i) => [`--t${i + 1}`, c])), ['--t-accent' as string]: stampColor, ['--t-accent-ink' as string]: inkOn(stampColor) } as CSSProperties}>
      <div className="hp-ticket-in">
        <p id="hp-ticket-h" className="hp-ticket-lead">Hold this up for the staff.</p>
        <section className={`hp-ticket${expired ? ' hp-ticket--expired' : ''}`} aria-label={`${reward}, used at ${two(at.getHours())}:${two(at.getMinutes())}`}>
          <span className="hp-ticket-top">
            <span className="hp-ticket-who">{name || shopName}</span>
            <span className="hp-live" data-on={!expired}><i aria-hidden="true" />{expired ? 'EXPIRED' : 'LIVE'}</span>
          </span>
          <small className="hp-ticket-eyebrow">Reward used</small>
          <strong className="hp-ticket-reward">{reward}</strong>
          <hr />
          <time className="hp-ticket-clock" data-testid="ticket-clock" dateTime={now.toISOString()} aria-live="off">{clock}</time>
          <span className="hp-ticket-date">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span className="hp-ticket-meta">Used at {two(at.getHours())}:{two(at.getMinutes())} · {Math.floor(since / 60)}:{two(since % 60)} ago</span>
          {thankYouStamps > 0 && <span className="hp-ticket-pill">+{thankYouStamps} thank-you stamp{thankYouStamps === 1 ? '' : 's'} on your new card</span>}
        </section>
        <p className="hp-ticket-foot">{expired ? 'This ticket is older than 15 minutes, so staff should not accept it.' : 'The colours drift and the seconds tick, so the staff know this is happening now and is not a photo.'}</p>
        <button ref={doneRef} type="button" className="hp-ticket-done" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
