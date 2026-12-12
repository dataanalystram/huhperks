/** Route table for the signed-in app (/app/*). Lazy-loaded from main.tsx. */
import type { ReactNode } from 'react';
import { AppFrame, OwnerOnly } from './shell';
import { TodayPage } from './pages/Today';
import { StampPage } from './pages/Stamp';

const TITLES: Record<string, string> = { '': 'Today', stamp: 'Stamp a card' };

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
    default:
      page = <p>Not found. <a href="/app">Back to Today</a></p>;
  }
  return <AppFrame title={TITLES[sub] ?? 'HuhPerks'}>{page}</AppFrame>;
}
export { OwnerOnly };
