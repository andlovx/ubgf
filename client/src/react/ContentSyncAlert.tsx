import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import { useEffect, useState } from 'react';
import { api } from '../api/ApiClient';
import type { ContentSyncStatus } from '../api/types';

/** A warning when changes made on the site do not reach GitHub. Shows nothing when all is well. */
export function ContentSyncAlert() {
  const [status, setStatus] = useState<ContentSyncStatus>();

  useEffect(() => {
    // The warning is an extra: when it cannot be fetched, the page works without it.
    api.contentSync().then(setStatus, () => undefined);
  }, []);

  if (!status || status.ok) return null;
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>
        Ändringarna är sparade på webbplatsen men har inte kunnat skickas till GitHub
      </AlertTitle>
      {status.error}
      {status.pending > 0 && ` Antal ändringar som väntar: ${status.pending}.`}
    </Alert>
  );
}
