import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { User, UserInput } from '../api/types';
import { Permissions } from '../auth/Permissions';
import { ROLE_NAMES } from '../text/labels';
import { PasswordField } from './PasswordField';
import { useSession } from './session';

/** Mirrors the server's rules (PasswordHasher.problemWith). */
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 256;

function passwordProblem(password: string, email: string): string | undefined {
  const length = [...password.normalize('NFKC')].length;
  if (length < MIN_PASSWORD_LENGTH)
    return `Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken långt.`;
  if (length > MAX_PASSWORD_LENGTH)
    return `Lösenordet får vara högst ${MAX_PASSWORD_LENGTH} tecken långt.`;
  if (password.trim().toLowerCase() === email.trim().toLowerCase()) {
    return 'Lösenordet får inte vara samma som e-postadressen.';
  }
  return undefined;
}

interface Props {
  /** The user to edit, or null to add a new one. */
  user: User | null;
  onClose: () => void;
  onSaved: (user: User) => void;
}

/** The form for adding or editing a user. Mount it only while it is open. */
export function UserDialog({ user, onClose, onSaved }: Props) {
  const me = useSession().user!;
  const roles = Permissions.assignableRoles(me);

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<UserInput['role']>(user?.role === 'admin' ? 'admin' : 'user');
  /** Empty: leave the password as it is. */
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    // Checked before anything is saved, so a refused password leaves no half-saved user behind.
    const problem = password ? passwordProblem(password, email) : undefined;
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = { name, email, role };
      let saved = user ? await api.updateUser(user.id, input) : await api.createUser(input);
      if (password) saved = await api.setUserPassword(saved.id, password);
      else if (removePassword) saved = await api.removeUserPassword(saved.id);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={(event) => void save(event)}>
        <DialogTitle>{user ? 'Redigera användare' : 'Lägg till användare'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="Namn"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
            />
            <TextField
              type="email"
              label="E-post"
              helperText="Användaren loggar in med den här adressen: med Google, Facebook eller ett lösenord."
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            {/* An administrator can only create users, so there is nothing to choose. */}
            {roles.length > 1 && (
              <TextField
                select
                label="Roll"
                value={role}
                onChange={(event) => setRole(event.target.value as UserInput['role'])}
              >
                {roles.map((option) => (
                  <MenuItem key={option} value={option}>
                    {ROLE_NAMES[option]}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <PasswordField
              label={user?.hasPassword ? 'Nytt lösenord' : 'Lösenord'}
              autoComplete="new-password"
              helperText={
                user?.hasPassword
                  ? 'Lämna tomt för att behålla det nuvarande.'
                  : `Valfritt, minst ${MIN_PASSWORD_LENGTH} tecken. Behövs bara för den som inte loggar in med Google eller Facebook.`
              }
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={removePassword}
            />
            {user?.hasPassword && (
              <FormControlLabel
                control={
                  <Checkbox
                    checked={removePassword}
                    onChange={(event) => {
                      setRemovePassword(event.target.checked);
                      if (event.target.checked) setPassword('');
                    }}
                  />
                }
                label="Ta bort lösenordet"
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>
            Avbryt
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {user ? 'Spara' : 'Lägg till'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
