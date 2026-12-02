import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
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
import type { Application } from '../api/types';
import { Loading } from './Loading';
import { useSession } from './session';

function appliedOn(application: Application): string {
  // SQLite's CURRENT_TIMESTAMP is UTC, written without a time zone.
  return new Date(`${application.createdAt.replace(' ', 'T')}Z`).toLocaleDateString('sv-SE');
}

/**
 * Applications for membership waiting for approval: the Ansökningar tab of
 * the Admin page. Approved members appear on the Användare tab, which loads
 * its list each time it is opened.
 */
export function Applications() {
  const { refresh } = useSession();
  const [applications, setApplications] = useState<Application[] | null>(null);
  const [rejecting, setRejecting] = useState<Application | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.applications().then(setApplications, (err: unknown) => setError((err as Error).message));
  }, []);

  async function decide(application: Application, approve: boolean) {
    setRejecting(null);
    try {
      if (approve) await api.approveApplication(application.id);
      else await api.rejectApplication(application.id);
      setApplications((current) => current?.filter((other) => other.id !== application.id) ?? null);
      setError(null);
      // The counts of waiting applications in the header and on the tab.
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (applications === null && !error) return <Loading />;

  if (applications?.length === 0) {
    return (
      <Paper component="section" variant="outlined" sx={{ p: 3 }}>
        <Typography color="text.secondary">Inga ansökningar väntar på godkännande.</Typography>
      </Paper>
    );
  }

  return (
    <Paper component="section" variant="outlined" sx={{ p: 3, minWidth: 0 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        Ansökningar om medlemskap
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Godkänn bara personer du känner igen. Den som ansöker med lösenord har inte bevisat att
        e-postadressen är deras; en ansökan via Google eller Facebook har det.
      </Typography>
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
              <TableCell>Inloggning</TableCell>
              <TableCell>Ansökt</TableCell>
              <TableCell>Meddelande</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {(applications ?? []).map((application) => (
              <TableRow key={application.id}>
                <TableCell>{application.name}</TableCell>
                <TableCell>{application.email}</TableCell>
                <TableCell>
                  {application.hasPassword ? 'Lösenord' : 'Google eller Facebook'}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{appliedOn(application)}</TableCell>
                <TableCell sx={{ maxWidth: 320, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {application.note ?? '—'}
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                    <Button
                      size="small"
                      variant="contained"
                      onClick={() => void decide(application, true)}
                    >
                      Godkänn
                    </Button>
                    <Button size="small" color="error" onClick={() => setRejecting(application)}>
                      Avslå
                    </Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)}>
        <DialogTitle>Avslå ansökan från {rejecting?.name}?</DialogTitle>
        <DialogContent>
          <DialogContentText>Ansökan tas bort. Personen kan ansöka igen senare.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejecting(null)}>Avbryt</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => rejecting && void decide(rejecting, false)}
          >
            Avslå
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
