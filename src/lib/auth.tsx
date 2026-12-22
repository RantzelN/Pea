import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api';
import type { Page } from './permissions';

export interface User { id: string; name: string; title: string; email: string; tower: string; hrLevel: number }
interface AuthState { user: User | null; roles: string[]; pages: Page[]; loading: boolean; login: (userId: string) => Promise<void>; logout: () => Promise<void> }
const Ctx = createContext<AuthState>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<{ user: User | null; roles: string[]; pages: Page[] }>({ user: null, roles: [], pages: [] });
  const [loading, setLoading] = useState(!!tokenStore.get());
  const reset = useCallback(() => { tokenStore.clear(); setS({ user: null, roles: [], pages: [] }); }, []);
  useEffect(() => { setUnauthorizedHandler(reset); }, [reset]);
  // Roles and pages always come from the server, never from browser storage.
  useEffect(() => {
    if (!tokenStore.get()) return;
    api.get('/auth/session').then(setS).catch(reset).finally(() => setLoading(false));
  }, [reset]);
  const value = useMemo<AuthState>(() => ({
    ...s, loading,
    async login(userId) { const r = await api.post('/auth/demo-login', { userId }); tokenStore.set(r.token); setS({ user: r.user, roles: r.roles, pages: r.pages }); },
    async logout() { try { await api.post('/auth/logout'); } catch { /* session may already be gone */ } reset(); },
  }), [s, loading, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
