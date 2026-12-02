import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { ROLE_NAMES } from '../text/labels';
import { PasswordField } from './PasswordField';
import { useSession } from './session';

/**
 * The user's name and email address on Mitt konto, which they can change. A
 * new address needs the current password, and a user without a password must
 * create one first, on the Lösenord tab: logins match on the address, so
 * the password keeps them from locking themselves out. Root users' name and
 * address are set in SUPER_USERS on the server and are only shown.
 */
export function AccountDetails() {
  const { user, refresh } = useSession();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  if (!user) return null;

  const role = (
    <Typography color="text.secondary">
      Roll:{' '}
      <Box component="span" sx={{ color: 'text.primary' }}>
        {ROLE_NAMES[user.role]}
      </Box>
    </Typography>
  );

  if (user.role === 'root') {
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={1.5}>
          <Typography variant="h2">Uppgifter</Typography>
          <Typography>{user.name}</Typography>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{user.email}</Typography>
          {role}
          <Typography variant="body2" color="text.secondary">
            Namn och e-postadress för huvudadministratörer bestäms i serverns inställningar
            (SUPER_USERS) och kan inte ändras här.
          </Typography>
        </Stack>
      </Paper>
    );
  }

  const emailChanged = email.trim().toLowerCase() !== user.email;
  const unchanged = name.trim() === user.name && !emailChanged;
  const blocked = emailChanged && !user.hasPassword;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      await api.updateMe({
        name,
        email,
        ...(emailChanged ? { currentPassword: current } : {}),
      });
      await refresh();
      setCurrent('');
      setStatus({
        ok: true,
        text: emailChanged
          ? 'Sparat. Logga in med den nya e-postadressen från och med nu.'
          : 'Sparat.',
      });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Stack component="form" spacing={2} onSubmit={(event) => void save(event)}>
        <Typography variant="h2">Uppgifter</Typography>
        <TextField
          label="Namn"
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setStatus(null);
          }}
          required
        />
        <TextField
          type="email"
          label="E-postadress"
          autoComplete="email"
          helperText="Du loggar in med den här adressen: med Google, Facebook eller ditt lösenord."
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setStatus(null);
          }}
          required
        />
        {emailChanged &&
          (user.hasPassword ? (
            <PasswordField
              label="Nuvarande lösenord"
              autoComplete="current-password"
              helperText="Behövs för att byta e-postadress."
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              required
            />
          ) : (
            <Alert severity="info">
              Skapa först ett lösenord under{' '}
              <Link component={RouterLink} to="/konto/losenord">
                Lösenord
              </Link>
              , så att du säkert kan logga in med den nya adressen.
            </Alert>
          ))}
        {role}
        {status && <Alert severity={status.ok ? 'success' : 'error'}>{status.text}</Alert>}
        <Box>
          <Button type="submit" variant="contained" disabled={busy || unchanged || blocked}>
            {busy ? 'Sparar…' : 'Spara uppgifter'}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}
