import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { Page } from './Page';
import { useSession } from './session';

const PROVIDER_LABELS: Record<string, string> = { google: 'Google', facebook: 'Facebook' };

export function Login({ message }: { message?: string }) {
  const { user, providers, refresh } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(
    searchParams.has('error') ? 'Inloggningen misslyckades. Bara användare som en administratör har lagt till kan logga in.' : null,
  );

  if (user) {
    return (
      <Page>
        <Alert severity="success">Du är inloggad som {user.name}.</Alert>
      </Page>
    );
  }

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
    <Page>
      <Paper variant="outlined" sx={{ maxWidth: 420, mx: 'auto', p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2}>
          <Typography variant="h1">Logga in</Typography>
          {message && <Typography color="text.secondary">{message}</Typography>}
          {error && <Alert severity="error">{error}</Alert>}

          {oauthProviders.map((provider) => (
            // A full page navigation: the OAuth flow leaves the single-page app.
            <Button key={provider} href={`/auth/${provider}`} variant="contained" size="large">
              Fortsätt med {PROVIDER_LABELS[provider]}
            </Button>
          ))}
          {providers.length === 0 && (
            <Alert severity="warning">Ingen inloggningsmetod är konfigurerad på servern.</Alert>
          )}

          {providers.includes('dev') && (
            <>
              {oauthProviders.length > 0 && <Divider />}
              <Stack component="form" spacing={2} onSubmit={(event) => void devLogin(event)}>
                <TextField
                  type="email"
                  label="Utvecklarinloggning (DEV_LOGIN=1)"
                  placeholder="du@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <Button type="submit" variant="outlined" size="large">
                  Logga in utan lösenord
                </Button>
              </Stack>
            </>
          )}
        </Stack>
      </Paper>
    </Page>
  );
}
