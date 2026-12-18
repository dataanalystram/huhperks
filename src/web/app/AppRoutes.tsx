/** Route table for the signed-in app (/app/*). Lazy-loaded from main.tsx. */
import { Suspense, lazy, type ReactNode } from 'react';
import { AppFrame, OwnerOnly } from './shell';
import { TodayPage } from './pages/Today';
import { StampPage } from './pages/Stamp';
import { CustomersPage, CustomerDetailPage } from './pages/Customers';
import { MessagesPage } from './pages/Messages';
import { CardHubPage, DesignPage } from './pages/Card';
import { ProgramsPage, RewardPage, JoinPageSettings, PosterPage } from './pages/CardPages';
import { NumbersPage } from './pages/Numbers';
import { AppNotFound } from './NotFoundApp';
// Reward Studio: its own chunk (only owners who open it load the celebration library and metal card)
const RewardStudioPage = lazy(() => import('./pages/RewardStudio'));
// design-2: the setup stepper is its own chunk (only owners who change the kind of card load it)
const ProgramSetupPage = lazy(() => import('./pages/ProgramSetup'));
import { ShopGuidesPage } from './pages/ShopGuides';
const CounterPracticePage = lazy(() => import('./pages/CounterPractice'));
import { ShopHubPage, SettingsPage, FeedbackPage, StationPage, FriendsPage, TeamPage, LocationsPage, AccountPage, BillingPage } from './pages/Shop';

const TITLES: Record<string, string> = { '': 'Today', stamp: 'Stamp a card', 'stamp/rehearsal': 'Rehearse a visit', customers: 'Customers', campaigns: 'Messages', messages: 'Messages', 'messages/history': 'Message history', card: 'Your card', 'card/design': 'Change your card', 'card/setup': 'Set up your card', programs: 'What they earn', reward: 'Reward moment', 'reward/studio': 'Reward Studio', 'join-page': 'Join page', poster: 'Posters and stories', numbers: 'Your numbers', shop: 'Your shop', 'shop/guides': 'How-to guides', 'shop/videos': 'How-to videos', settings: 'Shop details', feedback: 'Reviews', station: 'Counter tablet', friends: 'Bring a friend', team: 'Team', locations: 'Locations', account: 'Your account', billing: 'Plan' };

export default function AppRoutes({ path }: { path: string }) {
  const sub = path.replace(/^\/app\/?/, '').replace(/\/$/, '');
  let page: ReactNode;
  switch (true) {
    case sub === '':
      page = <TodayPage />;
      break;
    case sub === 'stamp':
      page = <StampPage />;
      break;
    case sub === 'stamp/rehearsal':
      page = <Suspense fallback={<p aria-busy="true">Loading…</p>}><CounterPracticePage /></Suspense>;
      break;
    case sub === 'customers':
      page = <CustomersPage />;
      break;
    case /^customers\/[A-Za-z0-9_-]+$/.test(sub):
      page = <CustomerDetailPage id={sub.split('/')[1]!} />;
      break;
    case sub === 'campaigns' || sub === 'messages' || sub === 'messages/history':
      page = <OwnerOnly><MessagesPage /></OwnerOnly>;
      break;
    case sub === 'card':
      page = <OwnerOnly><CardHubPage /></OwnerOnly>;
      break;
    case sub === 'card/design' || /^card\/design\/[a-z]+$/.test(sub):
      page = <OwnerOnly><DesignPage /></OwnerOnly>;
      break;
    case /^card\/setup\/[a-z_]+(\/([a-z]+|[0-9]+))?$/.test(sub):
      page = <OwnerOnly><Suspense fallback={<p aria-busy="true">Loading…</p>}><ProgramSetupPage /></Suspense></OwnerOnly>;
      break;
    case sub === 'programs':
      page = <OwnerOnly><ProgramsPage /></OwnerOnly>;
      break;
    case sub === 'reward':
      page = <OwnerOnly><RewardPage /></OwnerOnly>;
      break;
    case sub === 'reward/studio':
      page = <OwnerOnly><Suspense fallback={<p aria-busy="true">Loading…</p>}><RewardStudioPage /></Suspense></OwnerOnly>;
      break;
    case sub === 'join-page':
      page = <OwnerOnly><JoinPageSettings /></OwnerOnly>;
      break;
    case sub === 'poster':
      page = <OwnerOnly><PosterPage /></OwnerOnly>;
      break;
    case sub === 'numbers':
      page = <OwnerOnly><NumbersPage /></OwnerOnly>;
      break;
    case sub === 'shop':
      page = <OwnerOnly><ShopHubPage /></OwnerOnly>;
      break;
    case sub === 'shop/guides' || sub === 'shop/videos':
      page = <OwnerOnly><ShopGuidesPage videos={sub.endsWith('/videos')} /></OwnerOnly>;
      break;
    case sub === 'settings' || /^settings\/(shop|money|counter|photos|data|close|phone)$/.test(sub):
      page = <OwnerOnly><SettingsPage /></OwnerOnly>;
      break;
    case sub === 'feedback':
      page = <OwnerOnly><FeedbackPage /></OwnerOnly>;
      break;
    case sub === 'station':
      page = <OwnerOnly><StationPage /></OwnerOnly>;
      break;
    case sub === 'friends':
      page = <OwnerOnly><FriendsPage /></OwnerOnly>;
      break;
    case sub === 'team':
      page = <OwnerOnly><TeamPage /></OwnerOnly>;
      break;
    case sub === 'locations':
      page = <OwnerOnly><LocationsPage /></OwnerOnly>;
      break;
    case sub === 'account':
      page = <AccountPage />;
      break;
    case sub === 'billing':
      page = <OwnerOnly><BillingPage /></OwnerOnly>;
      break;
    default:
      page = <AppNotFound />;
  }
  // deep links (card/design/<part>, settings/<section>) take the title of their page
  const title = TITLES[sub] ?? TITLES[sub.split('/').slice(0, -1).join('/')] ?? (/^card\/setup\//.test(sub) ? TITLES['card/setup'] : undefined) ?? (/^customers\//.test(sub) ? 'Customer' : 'Page not found');
  return <AppFrame title={title}>{page}</AppFrame>;
}
export { OwnerOnly };
