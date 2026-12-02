import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { Page } from './Page';
import { PasswordField } from './PasswordField';
import { ProviderButton, type Provider } from './ProviderButton';
import { useSession } from './session';

const PROVIDERS: readonly Provider[] = ['google', 'facebook'];
/** Mirrors the server's rule (PasswordHasher.problemWith), to answer before sending. */
const MIN_PASSWORD_LENGTH = 10;
const MAX_NOTE_LENGTH = 1000;

/** What the page says instead of the form. */
type Result = 'sent' | 'closed' | 'limited';

const MESSAGES: Record<Result, { severity: 'success' | 'info' | 'error'; text: string }> = {
  sent: {
    severity: 'success',
    text: 'Tack! Din ansökan har skickats. En administratör behöver godkänna den innan du kan logga in. Du får inget e-postmeddelande, så prova att logga in om några dagar.',
  },
  closed: { severity: 'info', text: 'Det går inte att ansöka om medlemskap just nu.' },
  limited: {
    severity: 'error',
    text: 'Det har kommit för många ansökningar. Försök igen senare.',
  },
};

/**
 * The Bli medlem page: applying for membership, through Google or Facebook or
 * with a name, an email address and a password. An administrator approves
 * the application on the Admin page before the applicant can log in.
 */
export function Signup() {
  const { user, providers, signupOpen } = useSession();
  const [searchParams] = useSearchParams();
  // Google and Facebook send the visitor back here with the outcome in the address.
  const [result, setResult] = useState<Result | null>(
    searchParams.has('skickad')
      ? 'sent'
      : searchParams.has('stangd')
        ? 'closed'
        : searchParams.has('for-manga')
          ? 'limited'
          : null,
  );
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    return (
      <Page>
        <Alert severity="info">Du är redan inloggad som {user.name}.</Alert>
      </Page>
    );
  }

  const shown = result ?? (signupOpen ? null : 'closed');
  const oauthProviders = PROVIDERS.filter((provider) => providers.includes(provider));

  async function send(event: FormEvent) {
    event.preventDefault();
    if ([...password].length < MIN_PASSWORD_LENGTH) {
      setError(`Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken långt.`);
      return;
    }
    if (password !== again) {
      setError('De två lösenorden är inte lika.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.signup({ name, email, password, note });
      setResult('sent');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <Paper variant="outlined" sx={{ maxWidth: 480, mx: 'auto', p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2}>
          <Typography variant="h1">Bli medlem</Typography>
          {shown ? (
            <Alert severity={MESSAGES[shown].severity}>{MESSAGES[shown].text}</Alert>
          ) : (
            <>
              <Typography color="text.secondary">
                Medlemmar kan läsa sidor som bara är för medlemmar. Ansök här; en administratör i
                föreningen godkänner ansökan.
              </Typography>
              {error && <Alert severity="error">{error}</Alert>}
              <TextField
                label="Meddelande till styrelsen"
                helperText="Valfritt. Berätta gärna vem du är, till exempel om du spelar på torsdagarna."
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, MAX_NOTE_LENGTH))}
                multiline
                minRows={2}
                maxRows={6}
              />

              {oauthProviders.map((provider) => (
                <ProviderButton key={provider} provider={provider} signupNote={note} />
              ))}
              {oauthProviders.length > 0 && <Divider>eller med e-post och lösenord</Divider>}

              <Stack component="form" spacing={2} onSubmit={(event) => void send(event)}>
                <TextField
                  label="Namn"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
                <TextField
                  type="email"
                  label="E-postadress"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <PasswordField
                  label="Lösenord"
                  autoComplete="new-password"
                  helperText={`Minst ${MIN_PASSWORD_LENGTH} tecken. Gärna flera ord, som en mening.`}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <PasswordField
                  label="Lösenord igen"
                  autoComplete="new-password"
                  value={again}
                  onChange={(event) => setAgain(event.target.value)}
                  required
                />
                <Button type="submit" variant="contained" size="large" disabled={busy}>
                  {busy ? 'Skickar…' : 'Skicka ansökan'}
                </Button>
              </Stack>
            </>
          )}
          <Typography variant="body2" color="text.secondary">
            Redan medlem?{' '}
            <Link component={RouterLink} to="/login">
              Logga in
            </Link>
          </Typography>
        </Stack>
      </Paper>
    </Page>
  );
}
