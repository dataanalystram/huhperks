/**
 * design-2: the public "not found" page in the landing's arcade look (arcade.css), lazy-loaded so the arcade styles
 * only load on the pages that use them. Unknown /app/... URLs keep their own page inside the app (NotFoundApp.tsx).
 */
import { A, useLocation, useTitle } from '../lib/router';
import { UI } from '../../shared/ui-ids';
import './arcade.css';

export function PublicNotFound() {
  const { path } = useLocation();
  useTitle('Not found');
  return (
    <div className="arc arc-notfound" data-hp-section="not-found">
      <header>
        <div className="wrap top">
          <A className="word" href="/" aria-label="HuhPerks home" data-hp-id={UI.notFound.public.brand}>Huh<span>Perks</span><i aria-hidden="true">✦</i></A>
        </div>
      </header>
      <main id="main" className="wrap section">
        <span className="badge">404</span>
        <h2>We couldn&apos;t find that page.</h2>
        <p>There is no page at <code>{path}</code>. It may have moved, or the link has a typo.</p>
        <div className="actions">
          <A className="btn lime" href="/" data-hp-id={UI.notFound.public.home}>Go home</A>
          <A className="text-btn" href="/app" data-hp-id={UI.notFound.public.app}>Sign in to your shop</A>
        </div>
      </main>
    </div>
  );
}
