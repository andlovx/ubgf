import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from './api';
import { useSession } from './session';

const PROVIDER_LABELS: Record<string, string> = { google: 'Google', facebook: 'Facebook' };

export function Login({ message }: { message?: string }) {
  const { user, providers, refresh } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(
    searchParams.has('error') ? 'Login failed. Please try again.' : null,
  );

  if (user) return <p className="status">You are logged in as {user.name}.</p>;

  const oauthProviders = providers.filter((provider) => provider in PROVIDER_LABELS);

  async function devLogin(event: FormEvent) {
    event.preventDefault();
    try {
      await api.devLogin(email);
      await refresh();
      if (window.location.pathname === '/login') navigate('/');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="login">
      <h1>Log in</h1>
      {message && <p>{message}</p>}
      {error && <p className="status error">{error}</p>}

      {oauthProviders.map((provider) => (
        // A full page navigation: the OAuth flow leaves the single-page app.
        <a key={provider} className="button primary" href={`/auth/${provider}`}>
          Continue with {PROVIDER_LABELS[provider]}
        </a>
      ))}
      {providers.length === 0 && (
        <p className="status error">No login provider is configured on the server.</p>
      )}

      {providers.includes('dev') && (
        <form onSubmit={(event) => void devLogin(event)}>
          <label>
            Development login (DEV_LOGIN=1)
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          <button type="submit">Log in without a password</button>
        </form>
      )}
    </section>
  );
}
