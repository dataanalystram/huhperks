import './zod-config';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './styles.css';
import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { WIZARD_ROUTE } from '../shared/routes';
import { themes } from '../astryx-themes';
import { navigate, useLocation } from './lib/router';
const AppRoutes = lazy(() => import('./app/AppRoutes'));
const Landing = lazy(() => import('./pages/Landing').then((m) => ({ default: m.Landing })));
const Wizard = lazy(() => import('./app/Wizard').then((m) => ({ default: m.Wizard })));
import { SessionProvider } from './lib/session';
import { startHpIds } from './lib/hp-ids';
import { CardPage, JoinPage, MockWalletPage } from './pages/Customer';
import { CreditsPage, InvitePage, PrivacyPage, ResetPage, SignInPage } from './pages/Misc';
const PublicNotFound = lazy(() => import('./pages/NotFoundArcade').then((m) => ({ default: m.PublicNotFound })));

function Offline() {
  const [off, setOff] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOff(false);
    const of = () => setOff(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', of);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', of);
    };
  }, []);
  return off ? (
    <p className="hp-offline" role="alert">
      You're offline. Nothing is lost; actions will work again when you reconnect.
    </p>
  ) : null;
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

const StationScreen = lazy(() => import('./pages/Station').then((m) => ({ default: m.StationScreen })));
const StationStampPage = lazy(() => import('./pages/Station').then((m) => ({ default: m.StationStampPage })));

function Routes() {
  const { path, hash, search } = useLocation();
  let m: RegExpMatchArray | null;
  if (path === '/') return <Suspense fallback={<p aria-busy="true">Loading…</p>}><Landing /></Suspense>;
  if ((m = path.match(WIZARD_ROUTE))) return <Suspense fallback={<p aria-busy="true">Loading…</p>}><Wizard step={m[1] ?? 'place'} /></Suspense>;
  if ((m = path.match(/^\/j\/([A-Z0-9]{12}|[a-z0-9][a-z0-9-]{1,28}[a-z0-9])$/))) return <JoinPage code={m[1]!} />;
  if (path === '/card') return <CardPage t={hash} />;
  if (path === '/station') return <Suspense fallback={<p aria-busy="true">Loading…</p>}><StationScreen /></Suspense>;
  if (path === '/s') return <Suspense fallback={<p aria-busy="true">Loading…</p>}><StationStampPage code={hash} /></Suspense>;
  if (path === '/mock-wallet') return <MockWalletPage objectId={search.get('object') ?? ''} />;
  if (path === '/staff') return <Redirect to="/app/stamp" />;
  if (path === '/app' || path.startsWith('/app/')) return <Suspense fallback={<p aria-busy="true">Loading…</p>}><AppRoutes path={path} /></Suspense>;
  if (path === '/dashboard' || path.startsWith('/dashboard/')) return <Redirect to="/app" />;
  if (path === '/signin') return <SignInPage />;
  if (path === '/reset') return <ResetPage />;
  if (path === '/invite') return <InvitePage token={hash} />;
  if (path === '/privacy') return <PrivacyPage />;
  if (path === '/credits') return <CreditsPage />;
  return <Suspense fallback={<p aria-busy="true">Loading…</p>}><PublicNotFound /></Suspense>;
}

// v5: stable data-hp-id on every interactive element + first-party analytics events with the same ids
queueMicrotask(startHpIds);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Theme theme={themes.huhperks}>
      <SessionProvider>
        <a className="hp-skip" href="#main">
          Skip to content
        </a>
        <Offline />
        <Routes />
      </SessionProvider>
    </Theme>
  </StrictMode>,
);
