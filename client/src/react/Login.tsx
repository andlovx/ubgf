import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { Page } from './Page';
import { ProviderButton, type Provider } from './ProviderButton';
import { PasswordField } from './PasswordField';
import { useSession } from './session';

const PROVIDERS: readonly Provider[] = ['google', 'facebook'];

export function Login({ message }: { message?: string }) {
  const { user, providers, signupOpen, refresh } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [devEmail, setDevEmail] = useState('');
  const [busy, setBusy] = useState(false);
  // Google and Facebook send the visitor back here with the outcome in the address.
  const [error, setError] = useState<string | null>(
    searchParams.has('error')
      ? 'Inloggningen misslyckades. Bara medlemmar kan logga in; den som inte är medlem kan ansöka under Bli medlem.'
      : null,
  );
  const waiting = searchParams.has('vantar');

  if (user) {
    return (
      <Page>
        <Alert severity="success">Du är inloggad som {user.name}.</Alert>
      </Page>
    );
  }

  const oauthProviders = PROVIDERS.filter((provider) => providers.includes(provider));

  /** Runs a login and, when it succeeds, loads the session and leaves the login page. */
  async function attempt(event: FormEvent, login: () => Promise<unknown>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login();
      await refresh();
      if (window.location.pathname === '/login') navigate('/');
    } catch (err) {
      setError((err as Error).message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <Paper variant="outlined" sx={{ maxWidth: 420, mx: 'auto', p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2}>
          <Typography variant="h1">Logga in</Typography>
          {message && <Typography color="text.secondary">{message}</Typography>}
          {waiting && !error && (
            <Alert severity="info">
              Din ansökan om medlemskap väntar på att godkännas av en administratör.
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}

          {oauthProviders.map((provider) => (
            <ProviderButton key={provider} provider={provider} />
          ))}

          {providers.includes('password') && (
            <>
              {oauthProviders.length > 0 && <Divider>eller</Divider>}
              <Stack
                component="form"
                spacing={2}
                onSubmit={(event) => void attempt(event, () => api.passwordLogin(email, password))}
              >
                <TextField
                  type="email"
                  label="E-postadress"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <PasswordField
                  label="Lösenord"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <Button type="submit" variant="outlined" size="large" disabled={busy}>
                  {busy ? 'Loggar in…' : 'Logga in med lösenord'}
                </Button>
              </Stack>
            </>
          )}

          {providers.includes('dev') && (
            <>
              <Divider />
              <Stack
                component="form"
                spacing={2}
                onSubmit={(event) => void attempt(event, () => api.devLogin(devEmail))}
              >
                <TextField
                  type="email"
                  label="Utvecklarinloggning (DEV_LOGIN=1)"
                  placeholder="du@example.com"
                  value={devEmail}
                  onChange={(event) => setDevEmail(event.target.value)}
                  required
                />
                <Button type="submit" variant="outlined" size="large" disabled={busy}>
                  Logga in utan lösenord
                </Button>
              </Stack>
            </>
          )}
          {signupOpen && (
            <Typography variant="body2" color="text.secondary">
              Inte medlem?{' '}
              <Link component={RouterLink} to="/registrera">
                Bli medlem
              </Link>
            </Typography>
          )}
        </Stack>
      </Paper>
    </Page>
  );
}
