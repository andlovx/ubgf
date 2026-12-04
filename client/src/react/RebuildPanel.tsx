import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { api } from '../api/ApiClient';
import type { RebuildStatus } from '../api/types';

/** When a rebuild ran, as a local date and time. */
function when(status: RebuildStatus): string {
  return new Date(status.at).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * "Räkna om allt": the button that computes everything from the tournaments
 * again and writes the pages, with what the last run did and what it found.
 */
export function RebuildPanel({
  status,
  onRebuilt,
}: {
  status: RebuildStatus | null;
  onRebuilt: (status: RebuildStatus) => void;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rebuild() {
    setRunning(true);
    setError(null);
    try {
      onRebuilt(await api.rebuildResults());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h2" sx={{ mb: 1 }}>
          Räkna om allt
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Läser alla turneringar från början och skriver om Rankinglista, Poängjakten, PJ-statistik,
          diagrammen och turneringsresultaten.
        </Typography>
        <Button variant="outlined" onClick={rebuild} loading={running}>
          Räkna om allt
        </Button>
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        {status && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Senast omräknat {when(status)}
            <br />
            {status.tournaments} turneringar · {status.players} spelare ·{' '}
            {status.ok
              ? status.pagesWritten === 0
                ? 'inga sidor ändrades'
                : `${status.pagesWritten} sidor skrevs om`
              : 'inget skrevs'}
          </Typography>
        )}
      </Paper>
      {status && (status.errors.length > 0 || status.warnings.length > 0) && (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="h2" sx={{ mb: 1 }}>
            Att åtgärda
          </Typography>
          <Stack spacing={1}>
            {status.errors.map((text) => (
              <Alert key={text} severity="error">
                {text}
              </Alert>
            ))}
            {status.warnings.map((text) => (
              <Alert key={text} severity="warning">
                {text}
              </Alert>
            ))}
          </Stack>
          {!status.ok && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Sidorna är kvar som de var tills felet är rättat.
            </Typography>
          )}
        </Paper>
      )}
    </Stack>
  );
}
