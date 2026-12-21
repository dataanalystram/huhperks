import type { Env, Actor } from '../env';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: SessionUser | null;
    actor: Actor;
    sessionHash: string | null;
    /** Set by a route whose write must not re-push the Wallet class (a design-only save, card-section N9). */
    skipClassResync?: boolean;
  };
};
