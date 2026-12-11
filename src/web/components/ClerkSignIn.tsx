// Clerk-hosted sign-in, used only when the server says AUTH_PROVIDER=clerk. Loaded lazily so the
// default (native) build never downloads Clerk.
import { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';

type ClerkLike = { load: () => Promise<void>; mountSignIn: (el: HTMLDivElement, o?: object) => void; unmountSignIn: (el: HTMLDivElement) => void; addListener: (cb: (e: { user?: unknown }) => void) => () => void; signOut: () => Promise<void> };
let instance: Promise<ClerkLike> | null = null;

export function getClerk(pk: string): Promise<ClerkLike> {
  instance ??= import('@clerk/clerk-js').then(async (m) => {
    const c = new (m as unknown as { Clerk: new (pk: string) => ClerkLike }).Clerk(pk);
    await c.load();
    return c;
  });
  return instance;
}

export function ClerkSignIn({ publishableKey, onSignedIn }: { publishableKey: string; onSignedIn: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off: (() => void) | undefined;
    let mounted: ClerkLike | undefined;
    getClerk(publishableKey)
      .then((c) => {
        mounted = c;
        if (el.current) c.mountSignIn(el.current, { fallbackRedirectUrl: location.href, signUpFallbackRedirectUrl: location.href });
        off = c.addListener((e) => e.user && onSignedIn());
      })
      .catch(() => setError('Sign-in could not load. Check your connection and try again.'));
    return () => {
      off?.();
      if (mounted && el.current) mounted.unmountSignIn(el.current);
    };
  }, [publishableKey, onSignedIn]);
  return (
    <>
      <div ref={el} className="hp-clerk" />
      {error && <Banner status="error" title="Sign-in unavailable" description={error} />}
    </>
  );
}
