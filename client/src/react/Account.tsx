import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import { PasswordRules } from '../auth/PasswordRules';
import { AccountDetails } from './AccountDetails';
import { Login } from './Login';
import { Page } from './Page';
import { PasswordField } from './PasswordField';
import { useSession } from './session';

/** The logged-in user's own account: who they are, and their password. */
export function Account() {
  const { user, refresh } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return <Login message="Logga in för att se ditt konto." />;

  // The button is enabled only when the password can be saved; the fields say what is missing.
  const tooShort = PasswordRules.showProblem(next, user.email);
  const different = PasswordRules.showDifferent(next, again);
  const ready =
    PasswordRules.ready(next, again, user.email) && (!user.hasPassword || current !== '');

  async function save(event: FormEvent) {
    event.preventDefault();
    const problem = PasswordRules.problem(next, user!.email);
    if (problem) {
      setStatus({ ok: false, text: problem });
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
              helperText={
                tooShort
                  ? (PasswordRules.problem(next, user.email) ?? PasswordRules.HINT)
                  : PasswordRules.HINT
              }
              error={tooShort}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              required
            />
            <PasswordField
              label="Nytt lösenord igen"
              autoComplete="new-password"
              error={different}
              helperText={different ? PasswordRules.DIFFERENT : undefined}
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
