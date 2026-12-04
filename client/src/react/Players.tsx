import EditOutlined from '@mui/icons-material/EditOutlined';
import PersonAddAlt1 from '@mui/icons-material/PersonAddAlt1';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/ApiClient';
import type { PlayerRow } from '../api/types';
import { PlayerDialog } from './PlayerDialog';

/** How many players the list shows at first. */
const SHOWN = 50;

type SortKey = 'name' | 'alias' | 'sbgf' | 'startRating' | 'rating' | 'lastMatch';

/** The columns, with the direction a first click on the heading sorts in. */
const COLUMNS: { key: SortKey; label: string; numeric?: boolean; first: 'asc' | 'desc' }[] = [
  { key: 'name', label: 'Namn', first: 'asc' },
  { key: 'alias', label: 'Alias', first: 'asc' },
  { key: 'sbgf', label: 'SBGF', numeric: true, first: 'asc' },
  { key: 'startRating', label: 'Startrating', numeric: true, first: 'desc' },
  { key: 'rating', label: 'Rating', numeric: true, first: 'desc' },
  { key: 'lastMatch', label: 'Senaste match', first: 'desc' },
];

/**
 * Compares two players by a column. A player without a value (no alias, no
 * SBGF number, never played) comes last whichever way the column is sorted.
 */
function compare(a: PlayerRow, b: PlayerRow, key: SortKey, direction: 'asc' | 'desc'): number {
  const x = a[key] ?? undefined;
  const y = b[key] ?? undefined;
  if (x === undefined || y === undefined) {
    if (x === y) return a.name.localeCompare(b.name, 'sv');
    return x === undefined ? 1 : -1;
  }
  const order =
    typeof x === 'number' && typeof y === 'number'
      ? x - y
      : String(x).localeCompare(String(y), 'sv');
  return (direction === 'asc' ? order : -order) || a.name.localeCompare(b.name, 'sv');
}

/**
 * The players tab of the admin area: the club's players with their rating as
 * the tournaments give it, and adding and changing them.
 */
export function Players() {
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [query, setQuery] = useState('');
  /** The column the list is sorted by: at first those who played most recently. */
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({
    key: 'lastMatch',
    direction: 'desc',
  });
  /** Whether the whole list is shown, not just the first players of it. */
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** `'new'` while adding, a player while changing that player. */
  const [editing, setEditing] = useState<PlayerRow | 'new' | null>(null);

  const load = useCallback(() => {
    api.players().then(
      (list) => {
        setPlayers(list);
        setError(null);
      },
      (err: unknown) => setError((err as Error).message),
    );
  }, []);
  useEffect(load, [load]);

  const matching = useMemo(() => {
    const text = query.trim().toLowerCase();
    const found = text
      ? players.filter((player) =>
          [player.name, player.alias ?? '', String(player.sbgf ?? '')].some((value) =>
            value.toLowerCase().includes(text),
          ),
        )
      : players;
    return [...found].sort((x, y) => compare(x, y, sort.key, sort.direction));
  }, [players, query, sort]);

  /** A click on a heading sorts by it; a click on the one already sorted by turns the order. */
  function sortBy(column: (typeof COLUMNS)[number]) {
    setSort(
      sort.key === column.key
        ? { key: column.key, direction: sort.direction === 'asc' ? 'desc' : 'asc' }
        : { key: column.key, direction: column.first },
    );
  }

  const shown = all ? matching : matching.slice(0, SHOWN);
  // How the list is sorted, in words, for the line below it.
  const sorted = COLUMNS.find((column) => column.key === sort.key)!;
  const ascending = sort.direction === 'asc';
  const order =
    sort.key === 'lastMatch'
      ? ascending
        ? 'längst sedan först'
        : 'senast först'
      : sorted.numeric
        ? ascending
          ? 'lägst först'
          : 'högst först'
        : ascending
          ? 'A–Ö'
          : 'Ö–A';

  return (
    <Paper component="section" variant="outlined" sx={{ minWidth: 0, p: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 2 }}
      >
        <Typography variant="h2">Spelare</Typography>
        <TextField
          label="Sök på namn, alias eller SBGF-nummer"
          size="small"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          sx={{ maxWidth: { sm: 360 } }}
        />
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
              {COLUMNS.map((column) => (
                <TableCell
                  key={column.key}
                  align={column.numeric ? 'right' : undefined}
                  sortDirection={sort.key === column.key ? sort.direction : false}
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  <TableSortLabel
                    active={sort.key === column.key}
                    direction={sort.key === column.key ? sort.direction : column.first}
                    onClick={() => sortBy(column)}
                    // The arrow of the column sorted by as clear as the heading itself.
                    sx={{ '&.Mui-active .MuiTableSortLabel-icon': { color: 'text.primary' } }}
                  >
                    {column.label}
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((player) => (
              <TableRow key={player.name} hover>
                <TableCell sx={{ color: player.active ? undefined : 'text.secondary' }}>
                  {player.name}
                </TableCell>
                <TableCell>{player.alias ?? '–'}</TableCell>
                <TableCell align="right">{player.sbgf ?? '–'}</TableCell>
                <TableCell align="right">{player.startRating.toLocaleString('sv-SE')}</TableCell>
                <TableCell align="right">{Math.floor(player.rating)}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {player.lastMatch ?? '–'}
                  {!player.active && player.lastMatch && (
                    <Chip label="inte aktiv" size="small" variant="outlined" sx={{ ml: 1 }} />
                  )}
                </TableCell>
                <TableCell align="right">
                  <IconButton
                    size="small"
                    aria-label={`Ändra ${player.name}`}
                    title="Ändra"
                    onClick={() => setEditing(player)}
                  >
                    <EditOutlined fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Visar {shown.length === matching.length ? 'alla' : `de ${shown.length} första av`}{' '}
        {matching.length} spelare, sorterade på {sorted.label.toLowerCase()} ({order}). Klicka på en
        rubrik för att sortera om. Rating räknas fram från startrating och alla matcher, och kan
        inte ändras här. Den som inte har spelat på ett år är inte aktiv och visas inte i rankingen.
      </Typography>
      {matching.length > SHOWN && (
        <Button size="small" sx={{ mt: 1 }} onClick={() => setAll(!all)}>
          {all ? `Visa bara de ${SHOWN} första` : `Visa alla ${matching.length}`}
        </Button>
      )}
      {editing && (
        <PlayerDialog
          player={editing === 'new' ? {} : editing}
          original={editing === 'new' ? undefined : editing.name}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </Paper>
  );
}
