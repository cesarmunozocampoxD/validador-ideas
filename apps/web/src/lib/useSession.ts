import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConversationQuota, SessionState, SessionUser } from '@validador/shared';
import * as api from './api';

export interface Session {
  /** False until the first answer from the API, with or without an account. */
  ready: boolean;
  user: SessionUser | null;
  /** How many conversations the account can still start; null while nobody is signed in. */
  quota: ConversationQuota | null;
  googleClientId: string | null;
  demoLogin: boolean;
  /** The API stopped recognizing a session this page was using; the visitor has to sign in again. */
  expired: boolean;
  /** Why the session could not be loaded, if it couldn't. */
  error: string | null;
  /** Asks the API again who is signed in and what is left of their quota. */
  reload: () => void;
  signInWithGoogle: (credential: string) => Promise<void>;
  signInWithDemoAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const describe = (error: unknown) => (error instanceof Error ? error.message : 'Ocurrió un error inesperado.');

export const useSession = (): Session => {
  const [{ info, expired }, setState] = useState<{ info: SessionState | null; expired: boolean }>({ info: null, expired: false });
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setError(null);
    api.getSession().then(
      (next) => setState((current) => ({ ...current, info: next })),
      (err) => setError(describe(err)),
    );
  }, []);

  useEffect(reload, [reload]);

  useEffect(() => {
    api.setUnauthorizedHandler(() =>
      setState((current) => ({
        info: current.info && { ...current.info, user: null },
        expired: current.expired || Boolean(current.info?.user),
      })),
    );
    return () => api.setUnauthorizedHandler(() => {});
  }, []);

  // A used conversation is given back at a known time: ask again then, so a blocked page unblocks itself.
  const nextAvailableAt = info?.quota?.nextAvailableAt;
  useEffect(() => {
    if (!nextAvailableAt) return;
    const wait = Date.parse(nextAvailableAt) - Date.now() + 1000;
    const timer = setTimeout(reload, Math.max(wait, 1000));
    return () => clearTimeout(timer);
  }, [nextAvailableAt, reload]);

  const signedIn = useCallback((next: SessionState) => setState({ info: next, expired: false }), []);
  const signInWithGoogle = useCallback((credential: string) => api.signInWithGoogle(credential).then(signedIn), [signedIn]);
  const signInWithDemoAccount = useCallback(() => api.signInWithDemoAccount().then(signedIn), [signedIn]);

  const signOut = useCallback(async () => {
    await api.signOut();
    setState((current) => ({ info: current.info && { ...current.info, user: null }, expired: false }));
  }, []);

  return useMemo(
    () => ({
      ready: info !== null,
      user: info?.user ?? null,
      quota: info?.user ? info.quota : null,
      googleClientId: info?.googleClientId ?? null,
      demoLogin: info?.demoLogin ?? false,
      expired,
      error,
      reload,
      signInWithGoogle,
      signInWithDemoAccount,
      signOut,
    }),
    [info, expired, error, reload, signInWithGoogle, signInWithDemoAccount, signOut],
  );
};
