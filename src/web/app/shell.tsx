/** App shell for signed-in pages: shop context, sticky top nav, phone bottom nav with the Stamp button. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import './theme.css';
import './tap-targets.css';
import './a11y-floor.css';
import './fit.css';
import './rail.css';
import { fitsScreen } from './fit';
import { A, navigate, useLocation, useTitle } from '../lib/router';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { AuthPanel } from '../components/AuthPanel';
import { money } from './ui';
import { SYMBOLS } from './pass';
import { NEW_SHOP_CURRENCY } from '../../shared/locale-defaults';
import type { ProgramKind, AnyKindConfig } from '../../shared/schemas/programs';
import type { CardDesign } from '../../shared/schemas/design';
import { inkOn, photoTone, photoUrl } from '../../shared/schemas/design';
import type { Settings } from '../../shared/schemas/settings';
import type { KindDesigns } from '../../shared/schemas/kind-designs';

export interface Revision {
  id: string;
  number: number;
  template: string;
  shopName: string;
  accent: string;
  stampIcon: string;
  stampsRequired: number;
  rewardText: string;
  rewardTerms: string;
  bookingUrl: string | null;
  logoUrl: string | null;
  logoAssetId: string | null;
  kind: ProgramKind;
  config: AnyKindConfig;
  design: CardDesign;
  placeType: string | null;
  /** The name on the card (design.cardName, else the shop name). `shopName` is the shop itself. */
  cardName?: string;
  /** Saved design per kind (tenant_settings kind_designs), repeated from ProgramView.kindDesigns for the draft helpers. */
  kindDesigns?: KindDesigns;
}
export interface ProgramView {
  id: string;
  status: 'draft' | 'test' | 'live' | 'paused';
  statusText: string;
  joinUrl: string;
  joinSlug?: string | null;
  joinCode: string;
  revision: Revision | null;
  wallet: { mode: string; label: string };
  kindDesigns?: KindDesigns;
  /** Progress of the saved-pass refresh started by the last publish (null when none is pending). */
  walletRefresh?: { total: number; queued: number; startedAt: string } | null;
}
interface ShopCtx {
  tid: string;
  role: 'owner' | 'manager' | 'staff';
  shopName: string;
  program: ProgramView | null;
  settings: Settings | null;
  reload: () => Promise<void>;
  setProgram: (p: ProgramView) => void;
  setSettings: (s: Settings) => void;
}
const Ctx = createContext<ShopCtx | null>(null);
export function useShop() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ShopProvider missing');
  return c;
}

/**
 * One workspace nav on every tab (Ram, 14 Dec 2026): the prototype's Card-tab nav (chatgpt/dist desk.js
 * `deskTabs` + desk.css `.studio-editorial-page .arcade-deck`): wordmark left, pill tabs centred, "Open counter" right.
 * Phone: wordmark + Open counter, then a quick row (Today, Counter, Customers, Card) and More (Messages, Numbers, Shop).
 */
export const NAV: { href: string; label: string; short?: string; glyph: string; quick: boolean; staff: boolean }[] = [
  { href: '/app', label: 'Today', glyph: '◈', quick: true, staff: true },
  { href: '/app/stamp', label: 'Counter', glyph: '▦', quick: true, staff: true },
  { href: '/app/customers', label: 'Customers', glyph: '◉', quick: true, staff: true },
  { href: '/app/campaigns', label: 'Messages', glyph: '✉', quick: false, staff: false },
  { href: '/app/card', label: 'Your card', short: 'Card', glyph: '▱', quick: true, staff: false },
  { href: '/app/numbers', label: 'Numbers', glyph: '▥', quick: false, staff: false },
  { href: '/app/shop', label: 'Shop', glyph: '⌂', quick: false, staff: false },
];
const SHOP_PAGES = ['/app/shop', '/app/settings', '/app/feedback', '/app/poster', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing'];
const CARD_PAGES = ['/app/card', '/app/programs', '/app/reward', '/app/join-page'];
function activeFor(path: string): string {
  if (path.startsWith('/app/customers')) return '/app/customers';
  if (path.startsWith('/app/campaigns') || path.startsWith('/app/messages')) return '/app/campaigns'; // v5 deep links /app/messages[/history]
  if (path.startsWith('/app/numbers')) return '/app/numbers';
  if (CARD_PAGES.some((p) => path.startsWith(p))) return '/app/card';
  if (SHOP_PAGES.some((p) => path.startsWith(p))) return '/app/shop';
  if (path.startsWith('/app/stamp')) return '/app/stamp';
  return '/app';
}

/**
 * Pages that run edge to edge like the prototype's light editorial studio (chatgpt/ desk.css .studio-editorial-page:
 * desk-content max-width none, padding 0). Every other page keeps the shell's centred column (--k-max).
 */
const BLEED = [/^\/app\/card(\/|$)/, /^\/app\/poster$/, /^\/app\/shop$/];
export const layoutFor = (path: string): 'bleed' | 'boxed' => (BLEED.some((r) => r.test(path.replace(/\/$/, ''))) ? 'bleed' : 'boxed');

/**
 * Measure the chrome above the page instead of assuming the prototype's 58px nav: --k-sticky-top is the sticky nav's
 * height (what a sticky column must clear) and --k-chrome-h what a full-height column must leave free (design-2: the
 * test-mode ribbon is no longer drawn, so both are the nav height; the mode stays on .k-app as data attributes). proto.css reads both (scripts/port-proto-css.py chrome_offsets).
 */
function useChromeOffsets(app: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = app.current;
    if (!el) return;
    const head = el.querySelector<HTMLElement>('.hp-deck');
    const apply = () => {
      const h = Math.round(head?.getBoundingClientRect().height ?? 0);
      el.style.setProperty('--k-sticky-top', `${h}px`);
      el.style.setProperty('--k-chrome-h', `${h}px`);
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(apply);
    if (head) ro.observe(head);
    return () => ro.disconnect();
  });
}

/** The arcade HuhPerks wordmark (prototype `sameHuhPerksWordmark`), same on the landing and in the workspace. */
export function HuhWord({ href = '/app' }: { href?: string }) {
  return (
    <A className="hp-word" href={href} aria-label="HuhPerks home">Huh<span>Perks</span><i aria-hidden="true">✦</i></A>
  );
}

export function AppFrame({ children, title }: { children: ReactNode; title: string }) {
  const { me, loading, refresh } = useSession();
  useTitle(title);
  if (loading) return <main className="k-app" aria-busy="true"><p className="k-main">Loading…</p></main>;
  if (!me?.user) {
    return (
      <main className="k-app" id="main">
        <section className="k-main" style={{ maxWidth: 520 }}>
          <div className="k-tile" style={{ marginTop: 40 }}>
            <h1 style={{ fontSize: '2rem', fontWeight: 900 }}>Welcome back.</h1>
            <p className="k-help">Sign in to stamp cards and see who came back.</p>
            <AuthPanel initialMode="signin" onDone={() => void refresh()} />
            <p className="k-help">
              New here? <A href="/create">Make your card</A>
            </p>
          </div>
        </section>
      </main>
    );
  }
  const shop = me.shops.find((s) => s.role === 'owner') ?? me.shops.find((s) => s.role === 'manager') ?? me.shops[0];
  if (!shop) {
    return (
      <main className="k-app" id="main">
        <section className="k-main" style={{ maxWidth: 560 }}>
          <div className="k-tile" style={{ marginTop: 40 }}>
            <h1 style={{ fontSize: '2rem', fontWeight: 900 }}>No card yet</h1>
            <p>Make your card first. It takes a few minutes.</p>
            <A className="k-btn k-btn--lime" href="/create">Make your card</A>
          </div>
        </section>
      </main>
    );
  }
  return (
    <ShopProvider tid={shop.tenantId} role={shop.role} name={shop.name}>
      <Shell>{children}</Shell>
    </ShopProvider>
  );
}

function ShopProvider({ tid, role, name, children }: { tid: string; role: 'owner' | 'manager' | 'staff'; name: string; children: ReactNode }) {
  const [program, setProgram] = useState<ProgramView | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([api<{ program: ProgramView }>('GET', `/api/t/${tid}/program`), api<{ settings: Settings }>('GET', `/api/t/${tid}/settings`)]);
      setProgram(p.program);
      setSettings(s.settings);
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
    }
  }, [tid]);
  useEffect(() => {
    void reload();
  }, [reload]);
  if (failed && !program) return <main className="k-app"><p className="k-main k-status--err" role="alert">{failed}</p></main>;
  return (
    <Ctx.Provider value={{ tid, role, shopName: program?.revision?.shopName ?? name, program, settings, reload, setProgram, setSettings }}>
      {children}
    </Ctx.Provider>
  );
}

/** Rail icons (prototype desk.js deskRailIcons, 24-unit strokes). */
const RAIL_ICON: Record<string, ReactNode> = {
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  today: <><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 21v-7h6v7" /></>,
  customers: <><path d="M15.5 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.9M16 3.2a4 4 0 0 1 0 7.6" /><circle cx="9.3" cy="7" r="4" /></>,
  messages: <><path d="M20 5H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3v3l4-3h9a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" /><path d="M7 11h10" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M3 10h18M7 15h4" /></>,
  numbers: <path d="M3 21h18M6 17v-6m6 6V7m6 10V3" />,
  shop: <path d="M4 11v9h16v-9M9 20v-6h6v6M3 10l2-6h14l2 6a2.3 2.3 0 0 1-4.6 0 2.2 2.2 0 0 1-4.4 0 2.2 2.2 0 0 1-4.4 0A2.3 2.3 0 0 1 3 10Z" />,
  counter: <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10" />,
  exit: <path d="M11 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6m-2-8h12m-5-5 5 5-5 5" />,
};
const RailIcon = ({ k }: { k: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{RAIL_ICON[k]}</svg>;
/** Nav links point at the page's own URL: Messages lives at /app/messages (the older /app/campaigns still opens it). */
const canonicalHref = (href: string) => (href === '/app/campaigns' ? '/app/messages' : href);
const RAIL_KEY: Record<string, string> = { '/app': 'today', '/app/customers': 'customers', '/app/campaigns': 'messages', '/app/card': 'card', '/app/numbers': 'numbers', '/app/shop': 'shop' };
const RAIL_STORE = 'huhperks.sidebar.expanded';
const RAIL_STEP = 46;

/**
 * design-3: the prototype's curved workspace rail (chatgpt/dist desk.js deskRailMarkup/deskRailBind, desk.css
 * .desk-rail-*): a dark rail whose outline is carved round the current tab, the raised lilac tile sliding to it
 * (245 ms, none under reduced motion), a toggle that shows labels (remembered in localStorage), then Open counter
 * and Sign out. Desktop only (>800 px); phones keep the mast's quick row + More.
 */
function Rail({ items, active, expanded, onToggle, onSignOut }: { items: (typeof NAV)[number][]; active: string; expanded: boolean; onToggle: () => void; onSignOut: () => void }) {
  const rail = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const path = useRef<SVGPathElement>(null);
  const prev = useRef<number | null>(null);
  const index = items.findIndex((n) => n.href === active);
  useEffect(() => {
    const el = rail.current, list = nav.current, shape = path.current;
    if (!el || !list || !shape) return;
    let offset = RAIL_STEP * Math.max(prev.current ?? index, 0);
    const paint = () => {
      const w = el.clientWidth - 1, h = el.clientHeight - 1;
      if (w < 1 || h < 1) return;
      const y = list.offsetTop + offset + 23, r = 21;
      const edge = index < 0 ? [] : ['V', y - 37, 'C', w, y - 20, w - 37, y - 21, w - 37, y, 'C', w - 37, y + 21, w, y + 20, w, y + 37];
      shape.setAttribute('d', ['M', r, 0.5, 'H', w - r, 'Q', w, 0.5, w, r, ...edge, 'V', h - r, 'Q', w, h, w - r, h, 'H', r, 'Q', 0.5, h, 0.5, h - r, 'V', r, 'Q', 0.5, 0.5, r, 0.5, 'Z'].join(' '));
      list.style.setProperty('--rail-offset', `${offset}px`);
    };
    const from = prev.current;
    prev.current = index;
    let raf = 0;
    if (index >= 0 && from !== null && from >= 0 && from !== index && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const start = performance.now(), a = offset;
      const slide = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - start) / 245));
        offset = a + (index * RAIL_STEP - a) * (1 - (1 - t) ** 3);
        paint();
        if (t < 1) raf = requestAnimationFrame(slide);
      };
      raf = requestAnimationFrame(slide);
    } else {
      offset = Math.max(index, 0) * RAIL_STEP;
      paint();
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(paint) : null;
    ro?.observe(el);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [index, expanded]);
  const key = RAIL_KEY[active];
  return (
    <aside className="hp-rail" ref={rail} data-testid="workspace-rail" data-hp-page="nav">
      <svg className="hp-rail-shape" aria-hidden="true"><path ref={path} /></svg>
      <button className="hp-rail-toggle" type="button" data-hp-id="nav.rail.toggle" aria-controls="hp-rail-nav" aria-expanded={expanded} aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'} onClick={onToggle}>
        <RailIcon k="menu" /><span className="hp-rail-label">Collapse sidebar</span>
      </button>
      <nav id="hp-rail-nav" className="hp-rail-nav" aria-label="Workspace" ref={nav} data-selected={index >= 0 || undefined}>
        <span className="hp-rail-selection" aria-hidden="true">{key && <RailIcon k={key} />}</span>
        {items.map((n) => (
          <A key={n.href} className="hp-rail-item" href={canonicalHref(n.href)} data-hp-id={`nav.rail.${RAIL_KEY[n.href]}`} aria-label={n.label} title={expanded ? undefined : n.label} aria-current={active === n.href ? 'page' : undefined}>
            <RailIcon k={RAIL_KEY[n.href]!} /><span className="hp-rail-label">{n.label}</span>
          </A>
        ))}
        <div className="hp-rail-actions" style={{ gridRow: items.length + 1 }}>
          <A className="hp-rail-item hp-rail-counter" href="/app/stamp" data-hp-id="nav.rail.counter" aria-label="Open counter" title={expanded ? undefined : 'Open counter'} aria-current={active === '/app/stamp' ? 'page' : undefined}>
            <RailIcon k="counter" /><span className="hp-rail-label">Open counter</span>
          </A>
          <button type="button" className="hp-rail-item hp-rail-exit" data-hp-id="nav.rail.sign-out" aria-label="Sign out" title={expanded ? undefined : 'Sign out'} onClick={onSignOut}>
            <RailIcon k="exit" /><span className="hp-rail-label">Sign out</span>
          </button>
        </div>
      </nav>
    </aside>
  );
}

/** The shop's mark next to its name in the mast (prototype hpMerchantBranding): its logo, else its stamp symbol. */
function ShopMark({ program }: { program: ProgramView | null }) {
  const rev = program?.revision;
  return (
    <span className="hp-deck-mark" aria-hidden="true">
      {rev?.logoUrl ? <img alt="" src={rev.logoUrl} /> : rev ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[rev.design.symbol]}</svg> : null}
    </span>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { path } = useLocation();
  const { shopName, program, role } = useShop();
  const { setMe } = useSession();
  const active = activeFor(path);
  const nav = NAV.filter((n) => role !== 'staff' || n.staff);
  const quick = nav.filter((n) => n.quick);
  const more = nav.filter((n) => !n.quick);
  const railItems = nav.filter((n) => n.href !== '/app/stamp');
  const moreRef = useRef<HTMLDetailsElement>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem(RAIL_STORE) === '1'; } catch { return false; } });
  useChromeOffsets(appRef);
  // design-2: no test-mode banner; the environment is still known (data attributes on .k-app and one console line)
  useEffect(() => { if (program) console.info(`HuhPerks: card ${program.status}, wallet ${program.wallet.mode}`); }, [program?.status, program?.wallet.mode]);
  useEffect(() => { if (moreRef.current) moreRef.current.open = false; }, [path]);
  const toggle = () => setExpanded((v) => { const next = !v; try { localStorage.setItem(RAIL_STORE, next ? '1' : '0'); } catch { /* private mode */ } return next; });
  const signOut = async () => {
    await api('POST', '/api/auth/logout').catch(() => undefined);
    setMe({ user: null, shops: [] });
    navigate('/');
  };
  const link = (n: (typeof NAV)[number], compact = false) => (
    <A key={n.href} href={canonicalHref(n.href)} aria-current={active === n.href ? 'page' : undefined}>
      <span className="hp-deck-icon" aria-hidden="true">{n.glyph}</span><span>{compact && n.short ? n.short : n.label}</span>
    </A>
  );
  return (
    <div ref={appRef} className="k-app" data-tab={active.replace('/app', '').replace('/', '') || 'today'} data-layout={layoutFor(path)} data-fit={fitsScreen(path) || undefined} data-rail-expanded={expanded || undefined} data-program-status={program?.status} data-wallet-mode={program?.wallet.mode} style={appTheme(program?.revision?.design ?? null)}>
      <header className="hp-deck" data-testid="workspace-nav" data-hp-page="nav">
        <div className="hp-deck-in">
          <div className="hp-deck-brand"><HuhWord /><span className="hp-deck-identity"><ShopMark program={program} /><span className="hp-deck-shop" title={shopName}>{shopName}</span></span></div>
          <div className="hp-deck-meta"><A className="hp-deck-cta" href="/app/stamp">Open counter</A></div>
        </div>
        <nav className="hp-deck-mobile" aria-label="Workspace (phone)">
          {quick.map((n) => link(n, true))}
          {more.length > 0 && (
            <details className="hp-deck-more" ref={moreRef}>
              <summary data-active={more.some((n) => n.href === active) ? '' : undefined}><span className="hp-deck-icon" aria-hidden="true">···</span><span>More</span></summary>
              <div>{more.map((n) => link(n))}</div>
            </details>
          )}
        </nav>
      </header>
      <div className="hp-rail-layout">
        <Rail items={railItems} active={active} expanded={expanded} onToggle={toggle} onSignOut={() => void signOut()} />
        <main className="k-main" id="main" tabIndex={-1}>
          {program ? children : <p aria-busy="true">Loading your shop…</p>}
        </main>
      </div>
    </div>
  );
}

/** Owner-only guard for pages staff must not open. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { role } = useShop();
  useEffect(() => {
    if (role === 'staff') navigate('/app/stamp', { replace: true });
  }, [role]);
  return role !== 'staff' ? <>{children}</> : null;
}

/** Money in this shop's currency (Shop details), and the shop's time zone. */
export function useCash() {
  const { code } = useCurrency();
  return (cents: number) => money(cents, code);
}
/** The shop's currency code + symbol. Outside a shop (the first-run wizard) it is the tenants default the new shop gets. */
export function useCurrency(): { code: string; symbol: string } {
  const c = useContext(Ctx);
  const code = c?.settings?.money.currency || NEW_SHOP_CURRENCY;
  return { code, symbol: currencySymbol(code) };
}
export function currencySymbol(code: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code;
  } catch {
    return code;
  }
}
export function useShopZone(): string {
  const { settings } = useShop();
  return settings?.money.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * The dashboard takes the card's colours (FV: "Your dashboard takes them too"): the stamp colour is the accent, the
 * card colour the dark tiles, and a photo background tints them with its own tone. Nothing here is a fixed palette.
 */
export function appTheme(design: CardDesign | null): CSSProperties | undefined {
  if (!design) return undefined;
  const tile = design.background === 'photo' ? photoTone(design.photo) ?? design.cardColor : design.cardColor;
  return {
    ['--k-lime' as string]: design.stampColor,
    ['--k-lime-ink' as string]: inkOn(design.stampColor),
    ['--k-navy' as string]: tile,
    ['--k-navy-ink' as string]: inkOn(tile),
    ...(design.background === 'photo' ? { ['--k-photo' as string]: `url(${photoUrl(design.photo)})` } : {}),
  };
}
