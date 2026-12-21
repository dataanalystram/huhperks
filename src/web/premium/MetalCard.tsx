/**
 * Reward Studio: the metal reward card (finishes from metallic.css, Ram's pack + the HP extension).
 * Everything it shows is real data handed in by the caller: the shop's logo/name, the reward, the customer's first
 * name (only with consent, from the server), the server's redeemed time (ISO, shown in Europe/Dublin), a live clock,
 * the remaining validity under the EXISTING ticket policy (server expiresAt) and the redemption reference staff check.
 * Not a payment card: no number, no chip, no expiry month.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import './metallic.css';
import { initials, localStamp, signaturePattern, seedOf, ticketTiming, type Finish } from '../../shared/studio';

/** The brief's finish ids -> the pack's data-finish vocabulary (metallic.css). */
export const PACK_FINISH: Record<Finish, string> = {
  'champagne-gold': 'gold', 'brushed-silver': 'silver', 'black-titanium': 'titanium', 'rose-gold': 'rose', holographic: 'holographic',
  'brushed-copper': 'copper', 'midnight-chrome': 'chrome', 'lavender-titanium': 'lavender',
};
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useNow(on: boolean, ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [on, ms]);
  return now;
}

/** Pointer / finger / (Android) device tilt drive the light source; nothing moves on its own. */
function useLight(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  const raf = useRef(0);
  const [tracking, setTracking] = useState(false);
  const set = (x: number, y: number) => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - y) * 8).toFixed(2)}deg`);
    });
  };
  useEffect(() => {
    if (!enabled || reduced() || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    // Only where tilt needs no permission prompt (Android Chrome). iOS asks for permission; we never prompt for it.
    const needsPermission = typeof (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';
    if (needsPermission) return;
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      set(Math.min(1, Math.max(0, 0.5 + e.gamma / 60)), Math.min(1, Math.max(0, 0.5 + (e.beta - 45) / 70)));
    };
    window.addEventListener('deviceorientation', on);
    return () => { window.removeEventListener('deviceorientation', on); cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || reduced()) return;
    const b = e.currentTarget.getBoundingClientRect();
    setTracking(true);
    set(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)));
  };
  const leave = () => { setTracking(false); set(0.5, 0.35); };
  return { move, leave, tracking };
}

export interface MetalTicket { reference: string; redeemedAt: number; expiresAt: number; thankYouStamps: number; /** what was redeemed, from the server (a spin's prize); the card's reward when absent */ reward?: string }
export interface MetalCardProps {
  finish: Finish;
  shopName: string;
  logoUrl?: string | null;
  reward: string;
  firstName?: string | null;
  seal?: boolean;
  pattern?: boolean;
  /** stable per shop: the engraved pattern never changes between visits */
  patternSeed?: string;
  /** compact gallery preview: no clock, sample lines */
  variant?: 'full' | 'thumb';
  ticket?: MetalTicket | null;
  /** 'sample' marks previews so they can never pass as a real ticket */
  sample?: boolean;
  timeZone?: string;
  reveal?: boolean;
  hpId?: string;
  /** clock override for tests and previews of the expired state */
  forceExpired?: boolean;
}

export function MetalCard(p: MetalCardProps) {
  const ref = useRef<HTMLElement>(null);
  const live = !!p.ticket && p.variant !== 'thumb';
  const now = useNow(live);
  const light = useLight(ref, p.variant !== 'thumb');
  const timing = p.ticket ? ticketTiming(p.ticket.redeemedAt, p.ticket.expiresAt, p.forceExpired ? p.ticket.expiresAt : now) : null;
  const state = !p.ticket ? 'preview' : timing!.expired ? 'expired' : 'live';
  const stamp = p.ticket ? localStamp(p.ticket.redeemedAt, p.timeZone) : null;
  const clock = localStamp(now, p.timeZone);
  const pat = p.pattern ? signaturePattern(seedOf(p.patternSeed ?? p.shopName)) : null;
  const statusText = state === 'live' ? (p.sample ? 'Sample' : 'Live') : state === 'expired' ? 'Expired' : p.sample ? 'Sample' : 'Reward';
  return (
    <article
      ref={ref}
      className={`hp-mc hp-metal-card${p.reveal ? ' hp-mc-reveal' : ''}`}
      data-finish={PACK_FINISH[p.finish]}
      data-studio-finish={p.finish}
      data-state={state}
      data-variant={p.variant ?? 'full'}
      data-tracking={light.tracking || undefined}
      data-hp-id={p.hpId}
      aria-label={state === 'preview' ? `${p.reward}, ${p.shopName} reward card preview` : `${p.reward} from ${p.shopName}. ${state === 'live' ? `Valid for ${timing!.label} more` : 'Expired'}. Reference ${p.ticket!.reference}.`}
      onPointerMove={light.move}
      onPointerLeave={light.leave}
      onPointerCancel={light.leave}
      style={{ ['--mx' as string]: '50%', ['--my' as string]: '35%', ['--rx' as string]: '0deg', ['--ry' as string]: '0deg' } as CSSProperties}
    >
      {p.finish === 'holographic' && <span className="hp-mc-foil" aria-hidden="true" />}
      {pat && (
        <svg className="hp-mc-pattern" viewBox="0 0 100 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true" data-pattern={pat.kind}>
          {pat.paths.map((d, i) => <path key={`c${i}`} className="cut" d={d} />)}
          {pat.paths.map((d, i) => <path key={`l${i}`} className="lip" d={d} />)}
        </svg>
      )}
      <span className="hp-mc-edge" aria-hidden="true" />
      <header className="hp-mc-top">
        <span className="hp-mc-shop">
          {p.seal !== false && (
            <span className="hp-mc-seal" aria-hidden="true">{p.logoUrl ? <img src={p.logoUrl} alt="" /> : initials(p.shopName)}</span>
          )}
          <span>{p.shopName}</span>
        </span>
        <span className="hp-mc-status" data-testid="metal-status"><i aria-hidden="true" />{statusText}</span>
      </header>
      <div className="hp-mc-mid">
        <p className="hp-mc-kicker">{state === 'preview' ? 'Your reward' : 'Reward used'}</p>
        <strong className="hp-mc-reward">{p.reward}</strong>
        {p.firstName && <p className="hp-mc-for">For {p.firstName}</p>}
      </div>
      <footer className="hp-mc-foot">
        {p.ticket && p.variant !== 'thumb' ? (
          <>
            <span>
              <span className="hp-mc-small">Now</span>
              <time className="hp-mc-clock" dateTime={clock.iso} data-testid="metal-clock" aria-live="off">{clock.time}</time>
            </span>
            <span style={{ textAlign: 'right' }}>
              <span className="hp-mc-small">Ref</span>
              <span className="hp-mc-ref" data-testid="metal-ref">{p.ticket.reference}</span>
            </span>
          </>
        ) : (
          <>
            <span className="hp-mc-small" style={{ margin: 0 }}>{p.variant === 'thumb' ? 'Thank you' : 'Swipe at the counter'}</span>
            <span className="hp-mc-small" style={{ margin: 0 }}>{stamp?.date ?? ''}</span>
          </>
        )}
      </footer>
    </article>
  );
}

/** The lines under the card: used-at (ISO + Dublin display), remaining validity, thank-you stamps, staff instructions. */
export function MetalTicketDetails({ ticket, timeZone, sample, forceExpired }: { ticket: MetalTicket; timeZone?: string; sample?: boolean; forceExpired?: boolean }) {
  const now = useNow(true);
  const t = ticketTiming(ticket.redeemedAt, ticket.expiresAt, forceExpired ? ticket.expiresAt : now);
  const at = localStamp(ticket.redeemedAt, timeZone);
  return (
    <section className="hp-rf-details" aria-label="Ticket details" data-expired={t.expired || undefined}>
      <dl>
        <div><dt>Used at</dt><dd><time dateTime={at.iso} data-testid="metal-used-at">{at.time}</time><small>{at.date}</small></dd></div>
        <div><dt>{t.expired ? 'Status' : 'Valid for'}</dt><dd data-testid="metal-remaining">{t.expired ? 'Expired' : t.label}<small>{t.expired ? 'older than 15 min' : 'of 15:00'}</small></dd></div>
        {ticket.thankYouStamps > 0 && <div><dt>Next card</dt><dd>+{ticket.thankYouStamps} stamp{ticket.thankYouStamps === 1 ? '' : 's'}<small>thank-you</small></dd></div>}
      </dl>
      <span className="hp-rf-meter" aria-hidden="true"><i style={{ width: `${Math.round(t.fraction * 100)}%` }} /></span>
      <p className="hp-rf-staff" data-testid="metal-staff">
        {sample
          ? 'Sample only. Customers see their real reference and time here.'
          : t.expired
            ? 'Staff: this ticket is older than 15 minutes. Do not accept it.'
            : 'Staff: check the clock is ticking and the reference matches Stamp a card → Check a reward. Hand over the reward once.'}
      </p>
    </section>
  );
}
