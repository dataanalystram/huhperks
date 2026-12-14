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
  };
};
