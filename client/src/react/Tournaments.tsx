import ArrowForward from '@mui/icons-material/ArrowForward';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { RebuildStatus, Season, TournamentSummary } from '../api/types';
import { TournamentForm } from '../results/TournamentForm';
import { RebuildPanel } from './RebuildPanel';
import { SbgfPanel } from './SbgfPanel';

/** The choice in the season list for tournaments outside every season. */
const ALL = 'alla';

function seasonKey(season: Season): string {
  return `${season.year}-${season.term}`;
}

/**
 * The tournaments tab of the admin area: the tournaments of a season, the
 * panel that fetches new ones from SBGF, entering one by hand, and "Räkna om allt".
 */
export function Tournaments() {
  const navigate = useNavigate();
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<RebuildStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    Promise.all([api.tournaments(), api.resultsStatus()]).then(
      ([list, last]) => {
        const sorted = [...list.seasons].sort((a, b) => b.start.localeCompare(a.start));
        setTournaments(list.tournaments);
        setSeasons(sorted);
        setStatus(last);
        // Open on the season of the latest tournament.
        const latest = list.tournaments[0];
        const season = latest && TournamentForm.seasonOf(latest.date, sorted);
        setSelected(season ? seasonKey(season) : sorted[0] ? seasonKey(sorted[0]) : ALL);
      },
      (err: unknown) => setError((err as Error).message),
    );
  }, []);

  const shown = useMemo(() => {
    const season = seasons.find((entry) => seasonKey(entry) === selected);
    return season
      ? tournaments.filter((t) => season.start <= t.date && t.date <= season.end)
      : tournaments;
  }, [tournaments, seasons, selected]);

  return (
    <Box
      sx={{
        display: 'grid',
        gap: 3,
        alignItems: 'start',
        gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(280px, 1fr)' },
      }}
    >
      <Stack spacing={3} sx={{ minWidth: 0 }}>
        {fetching && <SbgfPanel onClose={() => setFetching(false)} />}
        <Paper component="section" variant="outlined" sx={{ minWidth: 0, p: 3 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 2 }}
          >
            <TextField
              select
              label="Säsong"
              size="small"
              fullWidth={false}
              value={selected ?? ''}
              onChange={(event) => setSelected(event.target.value)}
              sx={{ minWidth: 180 }}
            >
              {seasons.map((season) => (
                <MenuItem key={seasonKey(season)} value={seasonKey(season)}>
                  {TournamentForm.seasonName(season)}
                </MenuItem>
              ))}
              <MenuItem value={ALL}>Alla turneringar</MenuItem>
            </TextField>
            <Stack direction="row" spacing={1}>
              <Button onClick={() => navigate('/admin/turneringar/ny')}>Ny turnering</Button>
              <Button variant="contained" disabled={fetching} onClick={() => setFetching(true)}>
                Hämta från SBGF
              </Button>
            </Stack>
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
                  <TableCell>Datum</TableCell>
                  <TableCell>Turnering</TableCell>
                  <TableCell align="right">Spelare</TableCell>
                  <TableCell>Segrare</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((tournament) => (
                  <TableRow
                    key={tournament.id}
                    hover
                    onClick={() => navigate(`/admin/turneringar/${tournament.id}`)}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{tournament.date}</TableCell>
                    <TableCell>
                      {tournament.name}
                      {tournament.monrad && (
                        <Chip label="Monrad" size="small" variant="outlined" sx={{ ml: 1 }} />
                      )}
                      {!tournament.poangjakt && (
                        <Chip label="Ej poängjakt" size="small" variant="outlined" sx={{ ml: 1 }} />
                      )}
                    </TableCell>
                    <TableCell align="right">{tournament.players}</TableCell>
                    <TableCell>{tournament.winner ?? '–'}</TableCell>
                    <TableCell align="right" aria-hidden>
                      <ArrowForward fontSize="small" sx={{ color: 'text.secondary' }} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            {shown.length === 0
              ? 'Inga turneringar den här säsongen.'
              : `${shown.length} av ${tournaments.length} turneringar`}
          </Typography>
        </Paper>
      </Stack>
      <RebuildPanel status={status} onRebuilt={setStatus} />
    </Box>
  );
}
