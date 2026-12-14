import type { ReactNode } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Banner } from '@astryxdesign/core/Banner';
import { A, navigate } from '../lib/router';
import { useSession, ownerShop } from '../lib/session';
import { api } from '../lib/api';
import { Wordmark, ByHuhbyte } from './brand';

export function TopBar({ minimal = false }: { minimal?: boolean }) {
  const { me, refresh, config } = useSession();
  const shop = ownerShop(me);
  const staffShop = me?.shops.find((s) => s.role !== 'owner');
  return (
    <header className="hp-topbar">
      <A href="/" className="hp-home-link" aria-label="HuhPerks home">
        <Wordmark />
        <ByHuhbyte />
      </A>
      {!minimal && (
        <nav className="hp-topnav" aria-label="Main">
          {shop && <A href="/app">Your shop</A>}
          {(shop || staffShop) && <A href="/app/stamp">Stamp a card</A>}
          {me?.user ? (
            <Button
              label="Sign out"
              variant="ghost"
              size="sm"
              clickAction={async () => {
                await api('POST', '/api/auth/logout');
                if (config?.auth?.provider === 'clerk' && config.auth.clerkPublishableKey) {
                  const { getClerk } = await import('./ClerkSignIn');
                  await (await getClerk(config.auth.clerkPublishableKey)).signOut();
                }
                await refresh();
                navigate('/');
              }}
            />
          ) : (
            <A href="/signin">Sign in</A>
          )}
        </nav>
      )}
    </header>
  );
}

export function EnvRibbon() {
  const { config } = useSession();
  if (!config || config.env === 'production') return null;
  return (
    <p className="hp-env" role="note">
      {config.env === 'staging' ? 'Staging' : 'Local'} test site with made-up data and {config.walletMode === 'mock' ? 'a simulated wallet' : config.walletLabel}
    </p>
  );
}

export function Page({ children, narrow = false, minimal = false, className = '' }: { children: ReactNode; narrow?: boolean; minimal?: boolean; className?: string }) {
  return (
    <>
      <EnvRibbon />
      <TopBar minimal={minimal} />
      <main id="main" className={`${narrow ? 'hp-main hp-main--narrow' : 'hp-main'}${className ? ` ${className}` : ''}`}>
        {children}
      </main>
      <footer className="hp-footer">
        <span>HuhPerks by Huhbyte, made in Ireland</span>
        <A href="/privacy">Privacy</A>
        <a href="/openapi.json">API</a>
      </footer>
    </>
  );
}

export function ErrorNote({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  if (!error) return null;
  return <Banner status="error" title="That didn't work" description={error} endContent={onRetry ? <Button label="Try again" size="sm" onClick={onRetry} /> : undefined} />;
}

export function OfflineNote() {
  return null;
}
