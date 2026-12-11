import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Me } from './api';

interface Config {
  env: string;
  walletMode: 'mock' | 'google' | 'off';
  walletLabel: string;
  appleWallet: string;
  signupEnabled: boolean;
  turnstileSiteKey?: string | null;
  auth?: { provider: 'native' | 'clerk'; clerkPublishableKey: string | null };
}

interface SessionCtx {
  me: Me | null;
  config: Config | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<Me | null>;
  setMe: (m: Me) => void;
}

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([api<Me>('GET', '/api/auth/me'), config ? Promise.resolve(config) : api<Config>('GET', '/api/config')]);
      setMe(m);
      setConfig(c);
      setError(null);
      return m;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [config]);
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Ctx.Provider value={{ me, config, loading, error, refresh, setMe }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error('SessionProvider missing');
  return c;
}

export function ownerShop(me: Me | null) {
  return me?.shops.find((s) => s.role === 'owner') ?? null;
}
