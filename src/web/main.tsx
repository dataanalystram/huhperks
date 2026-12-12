import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './styles.css';
import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { themes } from '../astryx-themes';
import { navigate, useLocation } from './lib/router';
const AppRoutes = lazy(() => import('./app/AppRoutes'));
import { SessionProvider } from './lib/session';
import { Landing } from './pages/Landing';
import { Create } from './pages/Create';
import { CardPage, JoinPage, MockWalletPage } from './pages/Customer';
import { StaffPage } from './pages/Staff';
import { DashboardPage } from './pages/Dashboard';
import { InvitePage, NotFound, PrivacyPage, SignInPage } from './pages/Misc';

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

function Routes() {
  const { path, hash, search } = useLocation();
  let m: RegExpMatchArray | null;
  if (path === '/') return <Landing />;
  if ((m = path.match(/^\/create(?:\/(brand|reward|launch))?\/?$/))) return <Create step={m[1] ?? ''} />;
  if ((m = path.match(/^\/j\/([A-Z0-9]{12})$/))) return <JoinPage code={m[1]!} />;
  if (path === '/card') return <CardPage t={hash} />;
  if (path === '/mock-wallet') return <MockWalletPage objectId={search.get('object') ?? ''} />;
  if (path === '/staff') return <StaffPage />;
  if (path === '/app' || path.startsWith('/app/')) return <Suspense fallback={<p aria-busy="true">Loading…</p>}><AppRoutes path={path} /></Suspense>;
  if ((m = path.match(/^\/dashboard(?:\/(program|qr|qr-print|staff|activity|audit|data))?\/?$/))) return <DashboardPage tab={m[1] ?? ''} />;
  if (path === '/signin') return <SignInPage />;
  if (path === '/invite') return <InvitePage token={hash} />;
  if (path === '/privacy') return <PrivacyPage />;
  return <NotFound />;
}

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
