import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { User, UserInput } from '../api/types';
import { Permissions } from '../auth/Permissions';
import { ROLE_NAMES } from '../text/labels';
import { useSession } from './session';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input = { name, email, role };
      onSaved(user ? await api.updateUser(user.id, input) : await api.createUser(input));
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
              helperText="Användaren loggar in med Google eller Facebook med den här adressen."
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
