import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import { AccountDetails } from './AccountDetails';
import { Login } from './Login';
import { Page } from './Page';
import { PasswordField } from './PasswordField';
import { useSession } from './session';

/** Mirrors the server's rule (PasswordHasher.problemWith), to answer before sending. */
const MIN_PASSWORD_LENGTH = 10;

/** The logged-in user's own account: who they are, and their password. */
export function Account() {
  const { user, refresh } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return <Login message="Logga in för att se ditt konto." />;

  // The button is enabled only when the password can be saved; the fields say
  // what is missing. A retyped password that still matches the start of the
  // new one is being typed, so it is not marked as different yet.
  const tooShort = next !== '' && [...next].length < MIN_PASSWORD_LENGTH;
  const differs = again !== '' && !(again.length < next.length && next.startsWith(again));
  const different = differs && again !== next;
  const ready = next !== '' && !tooShort && again === next && (!user.hasPassword || current !== '');

  async function save(event: FormEvent) {
    event.preventDefault();
    if ([...next].length < MIN_PASSWORD_LENGTH) {
      setStatus({
        ok: false,
        text: `Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken långt.`,
      });
      return;
    }
    if (next !== again) {
      setStatus({ ok: false, text: 'De två nya lösenorden är inte lika.' });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      await api.changePassword(next, user!.hasPassword ? current : undefined);
      await refresh();
      setStatus({ ok: true, text: 'Lösenordet är sparat.' });
      setCurrent('');
      setNext('');
      setAgain('');
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <Typography variant="h1" sx={{ mb: 3 }}>
        Mitt konto
      </Typography>
      <Stack spacing={3}>
        <AccountDetails />

        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack component="form" spacing={2} onSubmit={(event) => void save(event)}>
            <Typography variant="h2">
              {user.hasPassword ? 'Byt lösenord' : 'Skapa ett lösenord'}
            </Typography>
            {!user.hasPassword && (
              <Typography color="text.secondary">
                Med ett lösenord kan du logga in med din e-postadress, även utan Google eller
                Facebook.
              </Typography>
            )}
            {/* Lets the browser's password manager tie the new password to the right account. */}
            <input type="hidden" autoComplete="username" value={user.email} readOnly />
            {user.hasPassword && (
              <PasswordField
                label="Nuvarande lösenord"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
                required
              />
            )}
            <PasswordField
              label="Nytt lösenord"
              autoComplete="new-password"
              helperText={`Minst ${MIN_PASSWORD_LENGTH} tecken. Gärna flera ord, som en mening.`}
              error={tooShort}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              required
            />
            <PasswordField
              label="Nytt lösenord igen"
              autoComplete="new-password"
              error={different}
              helperText={different ? 'Lösenorden är inte lika.' : undefined}
              value={again}
              onChange={(event) => setAgain(event.target.value)}
              required
            />
            {status && <Alert severity={status.ok ? 'success' : 'error'}>{status.text}</Alert>}
            <Box>
              <Button type="submit" variant="contained" disabled={busy || !ready}>
                {busy ? 'Sparar…' : 'Spara lösenordet'}
              </Button>
            </Box>
          </Stack>
        </Paper>
      </Stack>
    </Page>
  );
}
