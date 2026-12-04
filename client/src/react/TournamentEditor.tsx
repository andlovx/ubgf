import ArrowBack from '@mui/icons-material/ArrowBack';
import RadioButtonChecked from '@mui/icons-material/RadioButtonChecked';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { Player, Tournament, TournamentMatch, TournamentRound } from '../api/types';
import { TournamentForm } from '../results/TournamentForm';
import { Loading } from './Loading';
import { PlayerDialog } from './PlayerDialog';
import { TrashIcon } from './TrashIcon';

const LIST = '/admin/turneringar';

/** One player of a match: the mark that shows or picks the winner, and the name. */
function PlayerField({
  label,
  name,
  won,
  canPick,
  options,
  onName,
  onPick,
}: {
  label: string;
  name: string;
  won: boolean;
  canPick: boolean;
  options: string[];
  onName: (name: string) => void;
  onPick: () => void;
}) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}>
      <IconButton
        size="small"
        disabled={!canPick}
        onClick={onPick}
        aria-label={`${name || label} vann`}
        aria-pressed={won}
        title={canPick ? 'Markera som vinnare' : undefined}
        // A winner that follows from the next round is shown, though it cannot be picked here.
        sx={{ '&.Mui-disabled': { color: won ? 'text.primary' : 'action.disabled' } }}
      >
        {won ? <RadioButtonChecked fontSize="small" /> : <RadioButtonUnchecked fontSize="small" />}
      </IconButton>
      <Autocomplete
        freeSolo
        fullWidth
        size="small"
        options={options}
        inputValue={name}
        onInputChange={(_event, value) => onName(value)}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            sx={{ '& input': { fontWeight: won ? 600 : undefined } }}
          />
        )}
      />
    </Stack>
  );
}

/**
 * The tournament editor: a tournament fetched from SBGF (`?sbgf=<id>`), an
 * existing one, or a new one entered by hand. The rounds are listed below each
 * other. In a cup the winners of a round are those who play in the next, so
 * only the final's winner is picked; in a Monrad tournament every round's are.
 */
export function TournamentEditor({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const sbgfId = id === undefined ? params.get('sbgf') : null;
  // A tournament picked in the SBGF panel carries what was chosen there, and what comes after it.
  const proposed = params.get('pj');
  const review = useMemo(() => TournamentForm.review(params), [params]);
  /** Where to go when this tournament is done: the next one to review, or the list. */
  const onward =
    sbgfId && review.next.length > 0
      ? TournamentForm.reviewPath(review.next, review.position + 1, review.total)
      : LIST;

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [time, setTime] = useState('18:30');
  const [players, setPlayers] = useState<Player[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [adding, setAdding] = useState<Partial<Player> | null>(null);

  const loadPlayers = useCallback(
    () => api.players().then(setPlayers, (err: unknown) => setError((err as Error).message)),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setTournament(null);
    setError(null);
    void loadPlayers();
    const failed = (err: unknown) => !cancelled && setError((err as Error).message);
    if (id !== undefined) {
      api.tournament(id).then((document) => {
        if (cancelled) return;
        setTournament(document.tournament);
        setDate(document.date);
        setTime(document.time);
      }, failed);
    } else if (sbgfId) {
      api.sbgfDraft(Number(sbgfId)).then((draft) => {
        if (cancelled) return;
        setTournament(
          proposed === null
            ? draft.tournament
            : { ...draft.tournament, poangjakt: proposed === '1' },
        );
        setDate(draft.date);
        // The club's tournaments start at 18:30, whatever time SBGF registers the matches at.
        setTime('18:30');
      }, failed);
    } else {
      setTournament(TournamentForm.empty());
    }
    return () => {
      cancelled = true;
    };
  }, [id, sbgfId, proposed, loadPlayers]);

  const options = useMemo(
    () => [...players.map((player) => player.name).sort((a, b) => a.localeCompare(b, 'sv')), 'Bye'],
    [players],
  );
  const unknown = useMemo(
    () => (tournament ? TournamentForm.unknownPlayers(tournament, players) : []),
    [tournament, players],
  );

  if (!tournament) {
    return error ? (
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Alert severity="error">{error}</Alert>
        <Button component={Link} to={LIST} startIcon={<ArrowBack />}>
          Turneringar
        </Button>
      </Stack>
    ) : (
      <Loading />
    );
  }

  const monrad = TournamentForm.isMonrad(tournament);
  const rounds = tournament.rounds;

  const setRound = (index: number, change: (round: TournamentRound) => TournamentRound) =>
    setTournament({
      ...tournament,
      rounds: rounds.map((round, i) => (i === index ? change(round) : round)),
    });
  const setMatch = (index: number, m: number, change: Partial<TournamentMatch>) =>
    setRound(index, (round) => ({
      ...round,
      matches: round.matches.map((match, i) => (i === m ? { ...match, ...change } : match)),
    }));

  /** Whether the round at `index` is the final: the last round, with one match. */
  const isFinal = (index: number) =>
    index === rounds.length - 1 && rounds[index]!.matches.length === 1;

  function pick(index: number, match: TournamentMatch, winner: string) {
    if (!winner.trim()) return;
    if (isFinal(index)) {
      setRound(index, ({ winners: _winners, ...round }) => ({ ...round, winner }));
      return;
    }
    const loser = match.p1 === winner ? match.p2 : match.p1;
    setRound(index, (round) => ({
      ...round,
      winners: [
        ...(round.winners ?? []).filter((name) => name !== winner && name !== loser),
        winner,
      ],
    }));
  }

  function addRound() {
    const last = rounds.at(-1);
    setTournament({
      ...tournament!,
      rounds: [
        // The round that was last is no longer the final.
        ...rounds.map(({ winner: _winner, ...round }) => round),
        { round: (last?.round ?? 0) + 1, length: last?.length ?? 7, matches: [{ p1: '', p2: '' }] },
      ],
    });
  }

  function removeRound(index: number) {
    setTournament({
      ...tournament!,
      rounds: rounds
        .filter((_round, i) => i !== index)
        .map((round, i) => ({ ...round, round: i + 1 })),
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const cleaned: Tournament = {
      ...tournament!,
      name: tournament!.name.trim(),
      rounds: rounds.map((round) => ({
        ...round,
        matches: round.matches
          .map(({ stream, ...match }) => ({
            ...match,
            p1: match.p1.trim(),
            p2: match.p2.trim(),
            ...(stream?.trim() ? { stream: stream.trim() } : {}),
          }))
          // A row left empty is not a match.
          .filter((match) => match.p1 || match.p2),
      })),
    };
    try {
      const { status } = await api.saveTournament(id, { date, time, tournament: cleaned });
      if (status.ok) navigate(onward);
      else setError(status.errors.join(' '));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setRemoving(false);
    try {
      await api.deleteTournament(id!);
      navigate(LIST);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={save}>
      {sbgfId && review.total > 1 ? (
        <Alert
          severity="info"
          icon={false}
          sx={{ mb: 2 }}
          action={
            <Button component={Link} to={LIST} color="inherit" size="small">
              Avbryt granskningen
            </Button>
          }
        >
          <strong>Granskar turneringar från SBGF</strong> · {review.position} av {review.total}
        </Alert>
      ) : (
        <Button component={Link} to={LIST} size="small" startIcon={<ArrowBack />} sx={{ mb: 1 }}>
          Turneringar
        </Button>
      )}
      <Typography variant="h2">{tournament.name || 'Ny turnering'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {id !== undefined
          ? 'Sparad turnering'
          : sbgfId
            ? `Hämtad från SBGF (nummer ${sbgfId}) · inte sparad än`
            : 'Inte sparad än'}
      </Typography>

      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, mb: 3 }}
      >
        <TextField
          label="Namn"
          value={tournament.name}
          onChange={(event) => setTournament({ ...tournament, name: event.target.value })}
          required
          sx={{ flex: 2 }}
        />
        <TextField
          label="Datum"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ flex: 1, minWidth: 160 }}
        />
        <TextField
          label="Tid"
          type="time"
          value={time}
          onChange={(event) => setTime(event.target.value)}
          required
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ flex: 1, minWidth: 120 }}
        />
        <ToggleButtonGroup
          exclusive
          size="small"
          value={monrad ? 'monrad' : 'cup'}
          aria-label="Format"
          onChange={(_event, value: 'cup' | 'monrad' | null) => {
            if (value === 'monrad' && !monrad) setTournament(TournamentForm.toMonrad(tournament));
            if (value === 'cup' && monrad) setTournament(TournamentForm.toCup(tournament));
          }}
        >
          <ToggleButton value="cup">Cup</ToggleButton>
          <ToggleButton value="monrad">Monrad</ToggleButton>
        </ToggleButtonGroup>
        <FormControlLabel
          control={
            <Checkbox
              checked={tournament.poangjakt}
              onChange={(event) =>
                setTournament({ ...tournament, poangjakt: event.target.checked })
              }
            />
          }
          label="Räknas i Poängjakten"
          sx={{ whiteSpace: 'nowrap' }}
        />
      </Stack>

      <Stack spacing={1} sx={{ mb: 3 }}>
        {unknown.map((name) => (
          <Alert
            key={name}
            severity="warning"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => setAdding({ name, sbgf: TournamentForm.sbgfOf(tournament, name) })}
              >
                Lägg till som ny spelare
              </Button>
            }
          >
            ”{name}” finns inte i spelarlistan.
          </Alert>
        ))}
        {sbgfId && (
          <Alert severity="info">
            SBGF registrerar en walk over som en bye, och skiljer inte en Monradturnering från en
            cup. Rätta sådana matcher och välj Monrad innan du sparar.
          </Alert>
        )}
      </Stack>

      <Stack spacing={3} sx={{ maxWidth: 820 }}>
        {rounds.map((round, index) => {
          const winners = TournamentForm.winners(tournament, index);
          const canPick = monrad || isFinal(index);
          return (
            <Paper key={index} component="section" variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 2 }}>
                <Typography variant="h3" sx={{ fontSize: '1.15rem', fontWeight: 700, flex: 1 }}>
                  {isFinal(index) ? 'Final' : `Omgång ${round.round}`}
                </Typography>
                <TextField
                  label="Matchlängd"
                  size="small"
                  type="number"
                  fullWidth={false}
                  value={round.length}
                  onChange={(event) =>
                    setRound(index, (r) => ({ ...r, length: Number(event.target.value) }))
                  }
                  slotProps={{ htmlInput: { min: 1, max: 99 } }}
                  sx={{ width: 120 }}
                />
                <IconButton
                  color="error"
                  aria-label={`Ta bort omgång ${round.round}`}
                  title="Ta bort omgången"
                  disabled={rounds.length === 1}
                  onClick={() => removeRound(index)}
                >
                  <TrashIcon fontSize="small" />
                </IconButton>
              </Stack>
              <Stack spacing={1.5}>
                {round.matches.map((match, m) => (
                  <Stack
                    key={m}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
                    sx={{ alignItems: { sm: 'center' } }}
                  >
                    <PlayerField
                      label="Spelare 1"
                      name={match.p1}
                      won={winners.has(match.p1.trim()) && match.p1.trim() !== ''}
                      canPick={canPick}
                      options={options}
                      onName={(p1) => setMatch(index, m, { p1 })}
                      onPick={() => pick(index, match, match.p1.trim())}
                    />
                    <PlayerField
                      label="Spelare 2"
                      name={match.p2}
                      won={winners.has(match.p2.trim()) && match.p2.trim() !== ''}
                      canPick={canPick}
                      options={options}
                      onName={(p2) => setMatch(index, m, { p2 })}
                      onPick={() => pick(index, match, match.p2.trim())}
                    />
                    <TextField
                      label="Stream"
                      size="small"
                      placeholder="https://"
                      value={match.stream ?? ''}
                      onChange={(event) => setMatch(index, m, { stream: event.target.value })}
                      sx={{ width: { sm: 150 } }}
                    />
                    <FormControlLabel
                      control={
                        <Checkbox
                          size="small"
                          checked={match.wo === true}
                          onChange={(event) =>
                            setMatch(index, m, { wo: event.target.checked || undefined })
                          }
                        />
                      }
                      label="w.o."
                      sx={{ mr: 0 }}
                    />
                    <IconButton
                      color="error"
                      size="small"
                      aria-label="Ta bort matchen"
                      title="Ta bort matchen"
                      onClick={() =>
                        setRound(index, (r) => ({
                          ...r,
                          matches: r.matches.filter((_match, i) => i !== m),
                        }))
                      }
                    >
                      <TrashIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ))}
              </Stack>
              <Button
                size="small"
                sx={{ mt: 1.5 }}
                onClick={() =>
                  setRound(index, (r) => ({ ...r, matches: [...r.matches, { p1: '', p2: '' }] }))
                }
              >
                Lägg till match
              </Button>
              {!canPick && index === 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  I en cup är vinnaren den som spelar i nästa omgång. Välj Monrad för att ange
                  vinnarna själv.
                </Typography>
              )}
            </Paper>
          );
        })}
        <Box>
          <Button onClick={addRound}>Lägg till omgång</Button>
        </Box>
        <Typography sx={{ fontWeight: 600 }}>Segrare: {rounds.at(-1)?.winner || '–'}</Typography>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}
      <Stack
        direction="row"
        spacing={1}
        sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: 'divider', alignItems: 'center' }}
      >
        <Button type="submit" variant="contained" loading={saving}>
          {onward === LIST ? 'Spara och räkna om' : 'Spara och gå till nästa'}
        </Button>
        {sbgfId && review.total > 1 ? (
          <Button component={Link} to={onward} title="Går vidare utan att spara turneringen">
            Hoppa över
          </Button>
        ) : (
          <Button component={Link} to={LIST}>
            Avbryt
          </Button>
        )}
        <Box sx={{ flex: 1 }} />
        {id !== undefined && (
          <Button color="error" onClick={() => setRemoving(true)}>
            Ta bort turneringen
          </Button>
        )}
      </Stack>

      <Dialog open={removing} onClose={() => setRemoving(false)}>
        <DialogTitle>Ta bort turneringen?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {tournament.name} ({date}) tas bort, och ranking och poängjakt räknas om utan den.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(false)}>Avbryt</Button>
          <Button color="error" onClick={remove}>
            Ta bort
          </Button>
        </DialogActions>
      </Dialog>
      {adding && (
        <PlayerDialog
          player={adding}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            void loadPlayers();
          }}
        />
      )}
    </form>
  );
}
