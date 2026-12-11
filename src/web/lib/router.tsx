// Tiny history router: every screen (and every wizard step) has its own URL so refresh/back work.
import { useEffect, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
function emit() {
  for (const l of listeners) l();
}
if (typeof window !== 'undefined') window.addEventListener('popstate', emit);

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  emit();
  window.scrollTo({ top: 0 });
}

function snapshot() {
  return location.pathname + location.search + location.hash;
}

export function useLocation() {
  const href = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    snapshot,
    () => '/',
  );
  const u = new URL(href, 'http://x');
  return { path: u.pathname, search: u.searchParams, hash: u.hash.slice(1), href };
}

export function A({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || rest.target === '_blank' || !href.startsWith('/')) return;
        e.preventDefault();
        navigate(href);
      }}
      {...rest}
    />
  );
}

export function useTitle(t: string) {
  useEffect(() => {
    document.title = `${t} | HuhPerks`;
  }, [t]);
}
