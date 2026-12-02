import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import KeyOutlined from '@mui/icons-material/KeyOutlined';
import PersonAddAlt1 from '@mui/icons-material/PersonAddAlt1';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { api } from '../api/ApiClient';
import type { Role, User } from '../api/types';
import { Permissions } from '../auth/Permissions';
import { ROLE_NAMES } from '../text/labels';
import { useSession } from './session';
import { UserDialog } from './UserDialog';

const ROLE_COLORS: Record<Role, 'default' | 'primary' | 'secondary'> = {
  user: 'default',
  admin: 'primary',
  root: 'secondary',
};

function lastLogin(user: User): string {
  // SQLite's CURRENT_TIMESTAMP is UTC, written without a time zone.
  if (!user.lastLoginAt) return 'Aldrig';
  return new Date(`${user.lastLoginAt.replace(' ', 'T')}Z`).toLocaleDateString('sv-SE');
}

/** The user list in the admin area, with adding, editing and removing. */
export function Users() {
  const me = useSession().user!;
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** `'new'` while adding, a user while editing that user. */
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);

  useEffect(() => {
    api.users().then(setUsers, (err: unknown) => setError((err as Error).message));
  }, []);

  function saved(user: User) {
    setUsers((current) =>
      [...current.filter((other) => other.id !== user.id), user].sort((a, b) =>
        a.name.localeCompare(b.name, 'sv'),
      ),
    );
    setEditing(null);
    setError(null);
  }

  async function remove(user: User) {
    setRemoving(null);
    try {
      await api.deleteUser(user.id);
      setUsers((current) => current.filter((other) => other.id !== user.id));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Paper component="section" variant="outlined" sx={{ minWidth: 0, p: 3 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h2">Användare</Typography>
        <Button variant="contained" startIcon={<PersonAddAlt1 />} onClick={() => setEditing('new')}>
          Lägg till
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Namn</TableCell>
              <TableCell>E-post</TableCell>
              <TableCell>Roll</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>Senast inloggad</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id} hover>
                <TableCell>
                  {user.name}
                  {user.hasPassword && (
                    <KeyOutlined
                      fontSize="inherit"
                      titleAccess="Har ett lösenord"
                      sx={{ ml: 0.75, verticalAlign: 'middle', color: 'text.secondary' }}
                    />
                  )}
                </TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  <Chip
                    label={ROLE_NAMES[user.role]}
                    color={ROLE_COLORS[user.role]}
                    size="small"
                    variant={user.role === 'user' ? 'outlined' : 'filled'}
                  />
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{lastLogin(user)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {Permissions.canManage(me, user) && (
                    <>
                      <IconButton
                        size="small"
                        aria-label={`Redigera ${user.name}`}
                        title="Redigera"
                        onClick={() => setEditing(user)}
                      >
                        <EditOutlined fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        color="error"
                        aria-label={`Ta bort ${user.name}`}
                        title="Ta bort"
                        onClick={() => setRemoving(user)}
                      >
                        <DeleteOutlined fontSize="small" />
                      </IconButton>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {editing && (
        <UserDialog
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}

      <Dialog open={removing !== null} onClose={() => setRemoving(null)}>
        <DialogTitle>Ta bort {removing?.name}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Användaren kan inte längre logga in. Det går att lägga till användaren igen senare.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>Avbryt</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => removing && void remove(removing)}
          >
            Ta bort
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
