/** Route table for the signed-in app (/app/*). Lazy-loaded from main.tsx. */
import type { ReactNode } from 'react';
import { AppFrame, OwnerOnly } from './shell';
import { TodayPage } from './pages/Today';
import { StampPage } from './pages/Stamp';
import { CustomersPage, CustomerDetailPage } from './pages/Customers';
import { MessagesPage } from './pages/Messages';
import { CardHubPage, DesignPage } from './pages/Card';
import { ProgramsPage, RewardPage, JoinPageSettings, PosterPage } from './pages/CardPages';

const TITLES: Record<string, string> = { '': 'Today', stamp: 'Stamp a card', customers: 'Customers', campaigns: 'Messages', card: 'Your card', 'card/design': 'Change your card', programs: 'What they earn', reward: 'Reward moment', 'join-page': 'Join page', poster: 'Posters and stories' };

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
    case sub === 'customers':
      page = <CustomersPage />;
      break;
    case /^customers\/[A-Za-z0-9_-]+$/.test(sub):
      page = <CustomerDetailPage id={sub.split('/')[1]!} />;
      break;
    case sub === 'campaigns':
      page = <OwnerOnly><MessagesPage /></OwnerOnly>;
      break;
    case sub === 'card':
      page = <OwnerOnly><CardHubPage /></OwnerOnly>;
      break;
    case sub === 'card/design':
      page = <OwnerOnly><DesignPage /></OwnerOnly>;
      break;
    case sub === 'programs':
      page = <OwnerOnly><ProgramsPage /></OwnerOnly>;
      break;
    case sub === 'reward':
      page = <OwnerOnly><RewardPage /></OwnerOnly>;
      break;
    case sub === 'join-page':
      page = <OwnerOnly><JoinPageSettings /></OwnerOnly>;
      break;
    case sub === 'poster':
      page = <OwnerOnly><PosterPage /></OwnerOnly>;
      break;
    default:
      page = <p>Not found. <a href="/app">Back to Today</a></p>;
  }
  return <AppFrame title={TITLES[sub] ?? 'HuhPerks'}>{page}</AppFrame>;
}
export { OwnerOnly };
