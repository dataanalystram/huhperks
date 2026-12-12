/** App shell for signed-in pages: shop context, sticky top nav, phone bottom nav with the Stamp button. */
import { createContext, useCallback, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import './theme.css';
import { A, navigate, useLocation, useTitle } from '../lib/router';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { AuthPanel } from '../components/AuthPanel';
import { Icon, money } from './ui';
import { NEW_SHOP_CURRENCY } from '../../shared/locale-defaults';
import type { ProgramKind, AnyKindConfig } from '../../shared/schemas/programs';
import type { CardDesign } from '../../shared/schemas/design';
import { inkOn, photoTone, photoUrl } from '../../shared/schemas/design';
import type { Settings } from '../../shared/schemas/settings';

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

const NAV: [string, string, string][] = [
  ['/app', 'Today', 'today'],
  ['/app/customers', 'Customers', 'customers'],
  ['/app/campaigns', 'Messages', 'messages'],
  ['/app/card', 'Card', 'card'],
  ['/app/shop', 'Shop', 'shop'],
];
const SHOP_PAGES = ['/app/shop', '/app/settings', '/app/feedback', '/app/poster', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing'];
const CARD_PAGES = ['/app/card', '/app/programs', '/app/reward', '/app/join-page'];
function activeFor(path: string): string {
  if (path.startsWith('/app/customers')) return '/app/customers';
  if (path.startsWith('/app/campaigns')) return '/app/campaigns';
  if (CARD_PAGES.some((p) => path.startsWith(p))) return '/app/card';
  if (SHOP_PAGES.some((p) => path.startsWith(p))) return '/app/shop';
  if (path === '/app/stamp') return '/app/stamp';
  return '/app';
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

function Shell({ children }: { children: ReactNode }) {
  const { path } = useLocation();
  const { shopName, program, role } = useShop();
  const active = activeFor(path);
  const nav = role !== 'staff' ? NAV : NAV.filter(([h]) => h === '/app' || h === '/app/customers');
  return (
    <div className="k-app" style={appTheme(program?.revision?.design ?? null)}>
      {program?.status === 'test' && (
        <p className="k-test-ribbon">
          {program.wallet.mode === 'google'
            ? 'Test mode: real Google Wallet passes, only for the test accounts on your Google issuer.'
            : 'Test mode: simulated Wallet, no real passes are issued.'}
        </p>
      )}
      <header className="k-header">
        <div className="k-header-in">
          <A className="k-shopname" href="/app">{shopName}</A>
          <nav className="k-nav" aria-label="Main">
            {nav.map(([h, l]) => (
              <A key={h} href={h} aria-current={active === h ? 'page' : undefined}>{l}</A>
            ))}
          </nav>
          <A className="k-stamp-pill" href="/app/stamp">
            <Icon name="scan" size={18} /> Stamp a card
          </A>
        </div>
      </header>
      <main className="k-main" id="main" tabIndex={-1}>
        {program ? children : <p aria-busy="true">Loading your shop…</p>}
      </main>
      <nav className="k-bottom" aria-label="Main (phone)">
        {nav.slice(0, 2).map(([h, l, i]) => (
          <A key={h} href={h} aria-current={active === h ? 'page' : undefined}><Icon name={i} />{l}</A>
        ))}
        <A href="/app/stamp" className="k-fab" aria-current={active === '/app/stamp' ? 'page' : undefined}><Icon name="scan" />Stamp</A>
        {nav.slice(2).map(([h, l, i]) => (
          <A key={h} href={h} aria-current={active === h ? 'page' : undefined}><Icon name={i} />{l}</A>
        ))}
      </nav>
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
