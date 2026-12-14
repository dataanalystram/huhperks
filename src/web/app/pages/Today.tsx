/**
 * Today, in the arcade style of Ram's prototype (chatgpt/dist desk.js `deskToday`, origin/main 91fe8c2), ported
 * markup-for-markup so the prototype's own CSS (desk/proto.css, scoped under .hp-desk) draws it: greeting, the
 * first-shift invite, the counter print (skating brand art + spray-painted join QR), paid visits today, your card,
 * the numbers snapshot and recent activity. Every number and line comes from this shop's data (GET /today).
 * Only the nav above it is the shared workspace nav (Ram, 14 Dec 2026).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import '../desk/proto.css';
import { A } from '../../lib/router';
import { useShop, useShopZone } from '../shell';
import { useApi } from '../ui';
import { useQr } from '../../components/cards';
import { ArcadeCard } from '../../components/arcadeCard';
import { CardScene } from '../../components/CardScene';
import { OVERRIDE_LABEL, UI } from '../../../shared/ui-ids';
import { sampleFilled } from '../../../shared/card-scene';
import { brandKind, brandName, shopArcadeArt } from '../desk/brandArt';
import { playSkate, skateGif, skateWhenSeen } from '../desk/skateMotion';
import type { StampSymbol } from '../../../shared/schemas/design';

interface FeedRow { id: string; kind: string; quantity: number; created_at: number; member_id: string; first_name: string | null; tail: string; reason?: string | null }
interface TodayData {
  totals?: { members: number; repeats: number; rewards: number };
  counter: { visits: number; newCards: number; rewards: number };
  feed: FeedRow[];
  inToday: number;
  visits7: number;
}

/** The prototype's greeting, in the shop's own time zone. */
export function greeting(tz: string, d = new Date()): string {
  const h = Number(new Intl.DateTimeFormat('en-IE', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) % 24;
  return h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.';
}

const ACTIVITY: Record<string, string> = { join: 'Saved your card', stamp: 'Paid visit stamped', stamp_reversal: 'Stamp undone', redeem: 'Reward redeemed', redeem_reversal: 'Reward undone', prize: 'Won a prize', bonus: 'Bonus stamp' };

/** Prototype qrSprayStage: the join QR gets spray-painted rails and speckles when it comes into view. */
function SprayQr({ value }: { value: string }) {
  const svg = useQr(value, 216);
  const stage = useRef<HTMLDivElement>(null);
  const play = () => {
    const el = stage.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.remove('is-spraying');
    window.setTimeout(() => el.isConnected && el.classList.add('is-spraying'), 32);
  };
  useEffect(() => { if (svg) play(); }, [svg]);
  const dots = useMemo(() => {
    const rnd = (i: number) => { const x = Math.sin(81.72 + i * 78.23) * 43758.5453; return x - Math.floor(x); };
    return Array.from({ length: 88 }, (_, i) => {
      const side = i % 4, along = 13 + rnd(i * 3) * 214, across = 4 + rnd(i * 3 + 1) * 16;
      const x = side === 0 ? along : side === 1 ? 238 - across : side === 2 ? along : across;
      const y = side === 0 ? across : side === 1 ? along : side === 2 ? 238 - across : along;
      return { x: x.toFixed(1), y: y.toFixed(1), r: (0.38 + rnd(i * 3 + 2) * 2.1).toFixed(1), alt: i % 4 === 0, delay: Math.round((i / 88) * 440) };
    });
  }, []);
  return (
    <>
      <div className="qr-spray-stage" data-qr-spray ref={stage}>
        {svg ? <img className="desk-qr desk-qr-real" width={216} height={216} alt="QR code customers scan to get your card" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} /> : <span className="desk-qr desk-qr-real" style={{ display: 'block', aspectRatio: '1' }} />}
        <svg className="qr-paint" viewBox="0 0 240 240" aria-hidden="true">
          <defs><mask id="qr-paint-gutter"><rect width="240" height="240" fill="white" /><rect x="23" y="23" width="194" height="194" fill="black" /></mask></defs>
          <g mask="url(#qr-paint-gutter)">
            <path className="spray-rails" pathLength={1} d="M17 56V27q0-12 11-12h43m107 0h35q12 0 12 12v37m0 113v38q0 11-13 11h-39m-111 0H27q-11 0-11-11v-48" />
            <g>{dots.map((d, i) => <circle key={i} className={`spray-dot${d.alt ? ' spray-dot-alt' : ''}`} cx={d.x} cy={d.y} r={d.r} style={{ ['--dot-delay' as string]: `${d.delay}ms` }} />)}</g>
            <g className="spray-jet"><path d="M4 13 30 3m-21 17 26-9M4 23l24-4" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" /><circle cx="29" cy="3" r="2" /><circle cx="38" cy="9" r="1.6" /></g>
          </g>
        </svg>
        <svg className="spray-hand" viewBox="0 0 59 59" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" transform="rotate(-24 27 33)">
            <path className="spray-can-body" d="M12 19h23l4 24q1 7-5 7H13q-6 0-5-7z" /><path className="spray-can-top" d="M13 18v-5q0-4 4-4h14q4 0 4 4v5zm6-9V5h8v4" />
            <path className="spray-grip" d="M44 48 36 42h-8q-5 0-5-4v-3q0-3 4-3h7l-4-4q-3-3-1-6 2-2 5 1l10 8q6 4 6 11l5 8-7 5z" /><path d="M14 30h7m-8 6h7M24 7h3" />
          </g>
        </svg>
      </div>
      <SprayCaption onReplay={play} />
    </>
  );
}
function SprayCaption({ onReplay }: { onReplay: () => void }) {
  return <div className="spray-caption"><small>Your join QR</small><button type="button" className="spray-replay" data-spray-replay onClick={onReplay}>Replay paint</button></div>;
}

/** Prototype todayArcadeArt: the counter print's skating figure with Replay skate and Download HD GIF. */
function CounterPrint({ kind }: { kind: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const cancel = useRef<() => void>(() => undefined);
  const [canReplay, setCanReplay] = useState(false);
  const [gif, setGif] = useState<{ busy: boolean; url?: string; error?: string }>({ busy: false });
  const name = brandName(kind);
  const html = useMemo(() => shopArcadeArt(kind), [kind]); // constants only (brandArt.ts)
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    setCanReplay(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    const stop = skateWhenSeen(el, (c) => { cancel.current = c; });
    const beforePrint = () => cancel.current();
    addEventListener('beforeprint', beforePrint);
    return () => { stop(); cancel.current(); removeEventListener('beforeprint', beforePrint); };
  }, [html]);
  useEffect(() => () => { if (gif.url) URL.revokeObjectURL(gif.url); }, [gif.url]);
  const replay = () => { if (frame.current) { cancel.current(); cancel.current = playSkate(frame.current); } };
  const download = async () => {
    if (!frame.current || gif.busy) return;
    setGif({ busy: true });
    try {
      const blob = await skateGif(frame.current, () => !!frame.current?.isConnected);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${kind}-skate-hd.gif`; a.click();
      setGif({ busy: false, url });
    } catch {
      setGif({ busy: false, error: 'Couldn’t make the GIF. Try again.' });
    }
  };
  return (
    <>
      <div className="hp-brand-motion-tools">
        <button type="button" className="hp-brand-replay" hidden={!canReplay} onClick={replay} aria-label={`Replay ${name} skate`}>▶ <span>Replay skate</span></button>
        <button type="button" onClick={download} aria-busy={gif.busy || undefined} aria-label={`Download ${name} HD GIF`}>↓ <span>{gif.busy ? 'Making HD GIF…' : 'Download HD GIF'}</span></button>
        <span className="hp-brand-download-status" role="status">{gif.busy ? 'Rendering 1,280 px artwork…' : gif.error ?? (gif.url ? <a href={gif.url} download={`${kind}-skate-hd.gif`}>Save GIF</a> : '')}</span>
      </div>
      <div className="hp-brand-art-frame" data-skate-icon={kind} ref={frame} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}

export function TodayPage() {
  const { tid, program, role, shopName } = useShop();
  const tz = useShopZone();
  const { data } = useApi<TodayData>(`/api/t/${tid}/today`);
  const rev = program!.revision!;
  const design = rev.design;
  const kind = brandKind(design.symbol, rev.placeType);
  const total = Math.max(1, rev.stampsRequired || 1);
  // The shelf shows the same card and sample balance as the Card tab and the designer (src/shared/card-scene.ts).
  const shelfTotal = Math.min(12, Math.max(1, Number((rev.config as { stamps?: number }).stamps ?? total)));
  const shelfN = sampleFilled(shelfTotal);
  const totals = data?.totals ?? { members: 0, repeats: 0, rewards: 0 };
  const staff = role === 'staff';
  const time = (ms: number) => new Intl.DateTimeFormat('en-IE', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(ms));
  const next: [string, string] = totals.members === 0 ? ['Save your first card', '/app/stamp'] : totals.rewards === 0 ? ['Your first reward is next', '/app/customers'] : ['Keep them coming back', '/app/numbers'];
  return (
    <div className="hp-desk hp-today-page">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="today"><div className="desk-content">
        <div className="desk-heading">
          <div>
            <span className="desk-eyebrow">Today at {shopName}</span>
            <h1 tabIndex={-1}>{greeting(tz)}</h1>
            <p>Here’s what’s happening at your counter.</p>
          </div>
          <A className="desk-btn" href="/app/stamp">Stamp a card</A>
        </div>

        {data && totals.members === 0 && (
          <section className="desk-panel rehearsal-invite">
            <div>
              <span className="desk-eyebrow">FIRST SHIFT</span>
              <h2>Try it before your first customer.</h2>
              <p>{program!.status === 'test' ? 'Your card is in test mode. Join it on your own phone, stamp it at the counter and see the reward unlock.' : 'Join your own card on your phone, stamp it at the counter and see the reward unlock.'}</p>
            </div>
            <a className="desk-btn" href={program!.joinUrl} target="_blank" rel="noopener noreferrer">Join on your phone</a>
          </section>
        )}

        <div className="arcade-workbench">
          <section className="arcade-ticket" aria-labelledby="counter-ticket-title">
            <div className="arcade-cover">
              <span>HuhPerks counter print</span>
              <CounterPrint kind={kind} />
              <div className="arcade-checks" aria-hidden="true" />
            </div>
            <div className="arcade-ticket-scan">
              <span className="arcade-shop-name">{shopName}</span>
              <SprayQr value={program!.joinUrl} />
              <h2 id="counter-ticket-title">Join the rewards club.</h2>
              <p>{rev.rewardText} after {total} stamps.</p>
              <div className="desk-actions">
                <a className="desk-btn" href={program!.joinUrl} target="_blank" rel="noopener noreferrer">Try the join page</a>
                {!staff && <A className="desk-btn desk-btn-alt" href="/app/poster">Printable sign</A>}
              </div>
            </div>
          </section>

          <div className="arcade-workbench-side">
            <A className="arcade-sales-note" href={staff ? '/app/customers' : '/app/numbers'}>
              <span>Paid visits today</span>
              <strong>{data ? data.counter.visits : '–'}</strong>
              <span>{staff ? 'See who came in' : 'See the numbers'}</span>
            </A>
            <article className="desk-panel arcade-card-shelf">
              <div>
                <h2>Your card</h2>
                <A className="desk-btn desk-btn-alt" href={staff ? '/app/stamp' : '/app/card'}>Preview</A>
              </div>
              <ArcadeCard
                name={shopName}
                reward={rev.rewardText}
                color={design.stampColor}
                symbol={design.symbol as StampSymbol}
                n={shelfN}
                count={shelfTotal}
                note="Your card with a sample balance, as Google Wallet shows it"
                art={<CardScene className="stamp-panel" kind={rev.kind} design={design} total={shelfTotal} filled={shelfN} shopName={shopName} logoUrl={rev.logoUrl} />}
              />
            </article>
          </div>
        </div>

        <div className="desk-below-today">
          <article className="desk-panel desk-today-snapshot" aria-labelledby="desk-today-snapshot">
            <header>
              <div><span className="desk-eyebrow">Your numbers</span><h2 id="desk-today-snapshot">{next[0]}</h2></div>
              <div className="desk-snapshot-icon"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 49h40M17 43V33m10 10V28m10 15V31m10 12V20" /><path d="m16 26 11-8 10 4 11-10m-7 0h7v7" /></svg></div>
            </header>
            <dl>
              {([['Cards saved', totals.members], ['Repeat guests', totals.repeats], ['Rewards used', totals.rewards]] as const).map(([label, n]) => (
                <div key={label}><dt>{label}</dt><dd>{data ? n : '–'}</dd></div>
              ))}
            </dl>
            <footer>
              <A className="desk-btn" href={staff ? next[1].replace('/app/numbers', '/app/customers') : next[1]}>{totals.members === 0 ? 'Open the counter' : totals.rewards === 0 ? 'See your customers' : 'See the numbers'}</A>
              {!staff && next[1] !== '/app/numbers' && <A className="desk-snapshot-details" href="/app/numbers">See the numbers</A>}
            </footer>
          </article>
          <article className="desk-panel desk-board-log">
            <h2>Recent activity</h2>
            {data && data.feed.length > 0 ? (
              <ul className="desk-activity">
                {data.feed.slice(0, 4).map((e, i) => (
                  <li key={e.id}>
                    <span className="desk-avatar" aria-hidden="true">{(e.first_name ?? e.tail).slice(0, 1).toUpperCase()}</span>
                    <div><strong>{e.first_name ?? `Card …${e.tail}`}</strong><span>{e.reason === 'override_cooldown' ? <b data-hp-id={`${UI.activity.override}-${i + 1}`}>{OVERRIDE_LABEL}</b> : ACTIVITY[e.kind] ?? 'Visit'}{e.quantity > 1 && e.kind === 'stamp' ? ` · ${e.quantity} stamps` : ''}</span></div>
                    <time dateTime={new Date(e.created_at).toISOString()}>{time(e.created_at)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="desk-empty">Nothing at the till yet. Your first stamp will appear here.</p>
            )}
          </article>
        </div>
      </div></div></div></div>
    </div>
  );
}
