'use client';

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import type { Account, AccountContextValue, AccountState, Catalog, Profile } from '../account-types';

const messages = {
  INVALID_INPUT: 'Check your email and six-digit code.',
  INVALID_CODE: 'That code could not be verified. Try again or request a new code.',
  RATE_LIMITED: 'Please wait before trying again.',
  UNAUTHENTICATED: 'Please sign in to continue.',
  FORBIDDEN: 'This action is not available for your account.',
  NOT_CONFIGURED: 'Account connection is not configured yet.',
  BACKEND_UNAVAILABLE: 'The account service is unavailable. Please try again.',
  PROFILE_UNAVAILABLE: 'You are signed in, but account setup needs another try.',
  DATA_UNAVAILABLE: 'We could not load this information. Please try again.',
  ACCOUNT_DELETING: 'This account is being deleted. This action is unavailable.',
} as const;
class RequestFailure extends Error {
  constructor(readonly code: string) { super(messages[code as keyof typeof messages] ?? messages.DATA_UNAVAILABLE); }
}

// Memory only. Epochs protect against transports that finish after being aborted.
export function createAccountStore(configured: boolean, fetcher: typeof fetch = fetch) {
  let state: AccountState = {
    status: configured ? 'loading' : 'unconfigured', account: null, error: null,
    busy: null, catalog: null, catalogStatus: 'idle', catalogError: null,
  };
  let active = false;
  let epoch = 0;
  let signingOut = false;
  let signedOutLocally = false;
  const listeners = new Set<() => void>();
  const controllers = new Set<AbortController>();
  const pending = new Map<string, Promise<boolean>>();
  function update(patch: Partial<AccountState>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }
  function invalidate(status: AccountState['status']) {
    epoch++;
    controllers.forEach(controller => controller.abort());
    controllers.clear();
    pending.clear();
    update({ status, account: null, catalog: null, catalogStatus: 'idle', catalogError: null, error: null, busy: null });
  }
  async function request<T>(path: string, body?: object): Promise<T> {
    const controller = new AbortController();
    controllers.add(controller);
    const generation = epoch;
    try {
      const response = await fetcher(path, {
        method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
        signal: controller.signal,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      if (generation !== epoch) throw new DOMException('Stale request', 'AbortError');
      const data = await response.json().catch(() => null);
      if (generation !== epoch) throw new DOMException('Stale request', 'AbortError');
      if (response.status === 401) {
        invalidate('signed-out');
        update({ error: messages.UNAUTHENTICATED });
        throw new RequestFailure('UNAUTHENTICATED');
      }
      if (!response.ok && data?.error?.code === 'ACCOUNT_DELETING') {
        // Clear only this tab's private snapshot; a background logout could erase
        // another tab's newer sign-in when this delayed response arrives.
        invalidate('signed-out');
        update({ error: messages.ACCOUNT_DELETING });
        throw new RequestFailure('ACCOUNT_DELETING');
      }
      if (!response.ok) throw new RequestFailure(data?.error?.code ?? 'DATA_UNAVAILABLE');
      if (!data || typeof data !== 'object') throw new RequestFailure('DATA_UNAVAILABLE');
      return data as T;
    } finally { controllers.delete(controller); }
  }
  function run(name: string, work: () => Promise<void>, catalog = false): Promise<boolean> {
    if (!configured || !active || (signingOut && name !== 'logout')) return Promise.resolve(false);
    const existing = pending.get(name);
    if (existing) return existing;
    const generation = epoch;
    update(catalog ? { catalogError: null, catalogStatus: 'loading' } : { error: null, busy: name });
    const task = (async () => {
      try { await work(); return generation === epoch; }
      catch (error) {
        if (generation !== epoch) return false;
        const text = error instanceof RequestFailure ? error.message : messages.DATA_UNAVAILABLE;
        if (catalog) update({ catalogError: text, catalogStatus: 'error' });
        else update({ error: text, ...(name === 'session' ? { status: 'error' as const } : {}) });
        return false;
      } finally {
        if (generation === epoch) {
          pending.delete(name);
          if (!catalog) update({ busy: null });
        }
      }
    })();
    pending.set(name, task);
    return task;
  }
  const actions = {
    refresh({ automatic = false }: { automatic?: boolean } = {}) {
      if (signingOut || signedOutLocally) return Promise.resolve(false);
      // Focus/visibility reads must not cancel a mutation's undelivered response.
      // Explicit post-mutation refreshes bypass this guard to avoid waiting on themselves.
      if (automatic && ['otp', 'verify', 'bootstrap'].some(name => pending.has(name))) return Promise.resolve(false);
      // Clear private data before discovering a potentially different identity.
      if (pending.has('session')) return pending.get('session')!;
      if (!configured || !active) return Promise.resolve(false);
      invalidate('loading');
      return run('session', async () => {
        const account = await request<Account>('/api/session');
        if (!account.user || typeof account.user.id !== 'string' || !Array.isArray(account.ledger) || !('profile' in account)) throw new RequestFailure('DATA_UNAVAILABLE');
        update({ account, status: 'signed-in' });
      });
    },
    requestCode(email: string) {
      return run('otp', async () => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new RequestFailure('INVALID_INPUT');
        const data = await request<{ sent: boolean }>('/api/auth/otp', { email });
        if (data.sent !== true) throw new RequestFailure('DATA_UNAVAILABLE');
      });
    },
    verifyCode(email: string, code: string) {
      return run('verify', async () => {
        if (!/^\d{6}$/.test(code)) throw new RequestFailure('INVALID_INPUT');
        try {
          const data = await request<{ authenticated: boolean }>('/api/auth/verify', { email, code });
          if (data.authenticated !== true) throw new RequestFailure('DATA_UNAVAILABLE');
        } catch (error) {
          if (error instanceof RequestFailure && error.code === 'PROFILE_UNAVAILABLE') {
            signedOutLocally = false;
            await actions.refresh();
            update({ error: messages.PROFILE_UNAVAILABLE });
            return;
          }
          throw error;
        }
        signedOutLocally = false;
        await actions.refresh();
      }).then(() => state.status === 'signed-in' && !!state.account?.profile);
    },
    bootstrap() {
      return run('bootstrap', async () => {
        const data = await request<{ profile: Profile }>('/api/account/bootstrap', {});
        if (!data.profile || data.profile.id !== state.account?.user.id) throw new RequestFailure('DATA_UNAVAILABLE');
        await actions.refresh();
      }).then(() => state.status === 'signed-in' && !!state.account?.profile);
    },
    loadCatalog() {
      if (state.status !== 'signed-in') return Promise.resolve(false);
      return run('catalog', async () => {
        const data = await request<Catalog>('/api/catalog');
        if (!Array.isArray(data.cities) || !Array.isArray(data.pois)) throw new RequestFailure('DATA_UNAVAILABLE');
        update({ catalog: data, catalogStatus: 'ready' });
      }, true);
    },
    signOut() {
      if (signingOut) return pending.get('logout') ?? Promise.resolve(false);
      if (!configured || !active) return Promise.resolve(false);
      invalidate('signed-out');
      signedOutLocally = true;
      signingOut = true;
      return run('logout', async () => {
        try {
          const data = await request<{ signedOut: boolean; revoked: boolean }>('/api/auth/logout', {});
          if (data.signedOut !== true || typeof data.revoked !== 'boolean') throw new RequestFailure('DATA_UNAVAILABLE');
          if (!data.revoked) update({ error: 'Signed out in this browser only. The server session could not be revoked.' });
        } catch {
          update({ error: 'Private data cleared. Sign-out could not be confirmed; please retry before leaving this browser.' });
        } finally { signingOut = false; }
      });
    },
  };
  return {
    ...actions,
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setActive(value: boolean) {
      active = value;
      if (!value) invalidate(!configured ? 'unconfigured' : signedOutLocally ? 'signed-out' : 'loading');
    },
  };
}

export const AccountContext = createContext<AccountContextValue | null>(null);
export function AccountProvider({ configured, children }: { configured: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [store] = useState(() => createAccountStore(configured));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    const enabled = ['/login', '/map', '/chat', '/profile'].includes(pathname);
    store.setActive(enabled);
    if (!enabled) return;
    void store.refresh({ automatic: true });
    const refresh = () => { if (document.visibilityState === 'visible') void store.refresh({ automatic: true }); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      store.setActive(false);
    };
  }, [pathname, store]);
  return <AccountContext.Provider value={{ ...state, ...store }}>{children}</AccountContext.Provider>;
}
export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error('useAccount requires AccountProvider');
  return account;
}
