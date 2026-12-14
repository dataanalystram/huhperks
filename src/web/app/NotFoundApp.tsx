/** v5: a proper "not found" page inside the signed-in app (unknown /app/... URL), with ways back. */
import { A, useLocation, useTitle } from '../lib/router';
import { UI } from '../../shared/ui-ids';

export function AppNotFound() {
  const { path } = useLocation();
  useTitle('Page not found');
  return (
    <section className="k-tile" aria-labelledby="nf-h" data-hp-section="not-found">
      <h1 id="nf-h" className="k-tile-label">We couldn't find that page</h1>
      <p className="k-help">There is no page at <code>{path}</code>. It may have moved, or the link has a typo.</p>
      <span className="k-actions">
        <A className="k-btn k-btn--lime" data-hp-id={UI.notFound.links.app} href="/app">Back to Today</A>
        <A className="k-link" data-hp-id={UI.notFound.links.home} href="/app/shop">Your shop</A>
      </span>
    </section>
  );
}
