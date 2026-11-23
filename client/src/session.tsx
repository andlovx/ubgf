import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type PageSummary, type Settings, type User } from './api';

interface Session {
  user: User | null;
  providers: string[];
  settings: Settings;
  /** Pages the current visitor may see. */
  pages: PageSummary[];
  /** Re-fetches everything; call after login, logout or any admin change. */
  refresh: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

// The server enforces every permission; this state only decides what the UI offers.
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<Session, 'refresh'> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [me, settings, pages] = await Promise.all([api.me(), api.settings(), api.pages()]);
      setState({ user: me.user, providers: me.providers, settings, pages });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (state) document.title = state.settings.site_title;
  }, [state]);

  if (error && !state) return <p className="status error">Could not reach the server: {error}</p>;
  if (!state) return <p className="status">Loading…</p>;
  return <SessionContext value={{ ...state, refresh }}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
