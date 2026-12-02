import Alert from '@mui/material/Alert';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api/ApiClient';
import type { PageSummary, Settings, User } from '../api/types';
import { Loading } from './Loading';
import { Page } from './Page';

interface Session {
  user: User | null;
  providers: string[];
  settings: Settings;
  /** Pages the current visitor may see. */
  pages: PageSummary[];
  /** Whether visitors may apply for membership. */
  signupOpen: boolean;
  /** Applications waiting for approval; 0 for those who are not administrators. */
  applications: number;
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
      setState({
        user: me.user,
        providers: me.providers,
        settings,
        pages,
        signupOpen: me.signupOpen,
        applications: me.applications ?? 0,
      });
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

  if (error && !state) {
    return (
      <Page>
        <Alert severity="error">Kunde inte nå servern: {error}</Alert>
      </Page>
    );
  }
  if (!state) return <Loading />;
  return <SessionContext value={{ ...state, refresh }}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
