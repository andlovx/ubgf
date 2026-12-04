import Close from '@mui/icons-material/Close';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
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
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { SbgfSearch } from '../api/types';
import { TournamentForm } from '../results/TournamentForm';

const DEFAULT_DAYS = 7;
const MAX_DAYS = 60;

/**
 * The step before a tournament is fetched from SBGF: what SBGF has registered
 * in the last days and is not here yet. The club's own tournaments are chosen
 * from the start, with a proposal for which count in Poängjakten; SBGF lists
 * every club's tournaments, so the others are shown subdued. The chosen ones
 * are then reviewed one at a time in the editor, where they are saved.
 */
export function SbgfPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [days, setDays] = useState(String(DEFAULT_DAYS));
  const [found, setFound] = useState<SbgfSearch | null>(null);
  /** The ids of the chosen tournaments, and of those marked for Poängjakten. */
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [counting, setCounting] = useState<Set<number>>(new Set());
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(event: FormEvent) {
    event.preventDefault();
    setSearching(true);
    setError(null);
    try {
      const result = await api.sbgfTournaments(Number(days));
      setFound(result);
      setChosen(new Set(result.tournaments.filter((t) => t.club).map((t) => t.id)));
      setCounting(new Set(result.tournaments.filter((t) => t.poangjakt).map((t) => t.id)));
    } catch (err) {
      setFound(null);
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  const toggle = (set: Set<number>, id: number): Set<number> => {
    const copy = new Set(set);
    if (!copy.delete(id)) copy.add(id);
    return copy;
  };

  function review() {
    // The earliest first, so the ratings are entered in the order the tournaments were played.
    const queue = (found?.tournaments ?? [])
      .filter((tournament) => chosen.has(tournament.id))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
      .map((tournament) => ({ id: tournament.id, poangjakt: counting.has(tournament.id) }));
    navigate(TournamentForm.reviewPath(queue));
  }

  return (
    <Paper component="section" variant="outlined" sx={{ minWidth: 0, p: 3 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h2">Hämta från SBGF</Typography>
        <IconButton aria-label="Stäng" title="Stäng" onClick={onClose}>
          <Close />
        </IconButton>
      </Stack>
      <Stack
        component="form"
        onSubmit={search}
        direction="row"
        spacing={1.5}
        sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 2 }}
      >
        <Typography>Visa turneringar från de senaste</Typography>
        <TextField
          size="small"
          type="number"
          fullWidth={false}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          required
          slotProps={{ htmlInput: { min: 1, max: MAX_DAYS, 'aria-label': 'Antal dagar' } }}
          sx={{ width: 84 }}
        />
        <Typography>dagarna</Typography>
        <Button type="submit" variant="outlined" loading={searching}>
          Sök hos SBGF
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {found && found.tournaments.length === 0 && (
        <Alert severity="info">
          {found.alreadyFetched > 0
            ? 'Allt som SBGF har registrerat under perioden är redan hämtat.'
            : 'SBGF har inga turneringar registrerade under perioden.'}
        </Alert>
      )}
      {found && found.tournaments.length > 0 && (
        <>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  <TableCell>Datum</TableCell>
                  <TableCell>Turnering</TableCell>
                  <TableCell align="center">Poängjakt</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {found.tournaments.map((tournament) => {
                  const picked = chosen.has(tournament.id);
                  const colour = tournament.club || picked ? undefined : 'text.secondary';
                  return (
                    <TableRow key={tournament.id} hover>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={picked}
                          onChange={() => setChosen(toggle(chosen, tournament.id))}
                          slotProps={{ input: { 'aria-label': `Välj ${tournament.name}` } }}
                        />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', color: colour }}>
                        {tournament.date}
                      </TableCell>
                      <TableCell sx={{ color: colour }}>{tournament.name}</TableCell>
                      <TableCell align="center">
                        <Checkbox
                          checked={counting.has(tournament.id)}
                          disabled={!picked}
                          onChange={() => setCounting(toggle(counting, tournament.id))}
                          slotProps={{
                            input: { 'aria-label': `${tournament.name} räknas i Poängjakten` },
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            SBGF visar alla klubbars turneringar. De som inte börjar med ”UBGF” är troligen andra
            klubbars och är inte förvalda.
            {found.alreadyFetched > 0 && (
              <>
                <br />
                {found.alreadyFetched === 1
                  ? '1 turnering från perioden är redan hämtad och visas inte.'
                  : `${found.alreadyFetched} turneringar från perioden är redan hämtade och visas inte.`}
              </>
            )}
          </Typography>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mt: 2 }}>
            <Button variant="contained" disabled={chosen.size === 0} onClick={review}>
              {chosen.size === 1 ? 'Granska 1 vald' : `Granska ${chosen.size} valda`}
            </Button>
            <Typography variant="body2" color="text.secondary">
              Öppnas en i taget i redigeraren. Inget sparas förrän du sparar där.
            </Typography>
          </Stack>
        </>
      )}
    </Paper>
  );
}
