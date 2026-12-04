import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { Season } from '../api/types';
import { TrashIcon } from './TrashIcon';

/** The season after the latest one, with the usual dates. */
function next(seasons: Season[]): Season {
  const latest = [...seasons].sort((a, b) => b.start.localeCompare(a.start))[0];
  const year = latest
    ? latest.term === 'host'
      ? latest.year + 1
      : latest.year
    : new Date().getFullYear();
  const term = latest?.term === 'var' ? 'host' : 'var';
  return term === 'var'
    ? { year, term, start: `${year}-01-01`, end: `${year}-06-30` }
    : { year, term, start: `${year}-07-01`, end: `${year}-12-31` };
}

/**
 * The seasons of Poängjakten: which dates each season covers. A tournament
 * marked for Poängjakten counts in the season its date falls in.
 */
export function SeasonsPanel() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.seasons().then(
      (list) => setSeasons([...list].sort((a, b) => b.start.localeCompare(a.start))),
      (err: unknown) => setStatus({ ok: false, text: (err as Error).message }),
    );
  }, []);

  const change = (index: number, values: Partial<Season>) =>
    setSeasons(seasons.map((season, i) => (i === index ? { ...season, ...values } : season)));

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.saveSeasons(seasons);
      setStatus({ ok: true, text: 'Sparat. Poängjakten är omräknad.' });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Paper component="form" variant="outlined" onSubmit={save} sx={{ p: 3, maxWidth: 640 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        Poängjaktens säsonger
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        En turnering som räknas i Poängjakten hör till den säsong dess datum ligger i.
      </Typography>
      <Stack spacing={2}>
        {seasons.map((season, index) => (
          <Stack key={index} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <TextField
              select
              label="Termin"
              size="small"
              value={season.term}
              onChange={(event) => change(index, { term: event.target.value as Season['term'] })}
            >
              <MenuItem value="var">Våren</MenuItem>
              <MenuItem value="host">Hösten</MenuItem>
            </TextField>
            <TextField
              label="År"
              size="small"
              type="number"
              value={season.year}
              onChange={(event) => change(index, { year: Number(event.target.value) })}
            />
            <TextField
              label="Från"
              size="small"
              type="date"
              value={season.start}
              onChange={(event) => change(index, { start: event.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label="Till"
              size="small"
              type="date"
              value={season.end}
              onChange={(event) => change(index, { end: event.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <IconButton
              color="error"
              size="small"
              aria-label="Ta bort säsongen"
              title="Ta bort säsongen"
              onClick={() => setSeasons(seasons.filter((_season, i) => i !== index))}
            >
              <TrashIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
        {status && <Alert severity={status.ok ? 'success' : 'error'}>{status.text}</Alert>}
        <Stack direction="row" spacing={1}>
          <Button type="submit" variant="contained" loading={saving}>
            Spara
          </Button>
          <Button onClick={() => setSeasons([next(seasons), ...seasons])}>Ny säsong</Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
