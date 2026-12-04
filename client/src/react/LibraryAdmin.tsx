import EditOutlined from '@mui/icons-material/EditOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { BookInput, BookWish, BookWithLoan } from '../api/types';
import { LibraryView, type BookFilter } from '../library/LibraryView';
import { BookDialog } from './BookDialog';
import { LendDialog } from './LendDialog';
import { TrashIcon } from './TrashIcon';

const FILTERS: { value: BookFilter; label: string }[] = [
  { value: 'all', label: 'Alla' },
  { value: 'out', label: 'Utlånade' },
  { value: 'in', label: 'Tillgängliga' },
  { value: 'missing', label: 'Saknas' },
];

/** One of the figures at the top: a number and what it counts. */
function Figure({ value, label, color }: { value: number; label: string; color?: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 2.5, flex: 1, minWidth: 140 }}>
      <Typography variant="h2" component="p" sx={{ color, m: 0 }}>
        {value}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
    </Paper>
  );
}

/** A link that does something on this page, underlined like the site's other links. */
function Action({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Link
      component="button"
      type="button"
      onClick={onClick}
      sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {children}
    </Link>
  );
}

/**
 * The library tab of the admin area: the club's books, who has borrowed
 * them, lending and taking back, and the list of books to buy. A loan from
 * before this year should have been returned, and is marked.
 */
export function LibraryAdmin() {
  const [books, setBooks] = useState<BookWithLoan[]>([]);
  const [wishes, setWishes] = useState<BookWish[]>([]);
  const [filter, setFilter] = useState<BookFilter>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** `'new'` while adding a book, a book while changing it. */
  const [editing, setEditing] = useState<BookWithLoan | 'new' | null>(null);
  /** The values a new book starts from, when it is bought from the list of books to buy. */
  const [buying, setBuying] = useState<BookWish | null>(null);
  const [lending, setLending] = useState<BookWithLoan | null>(null);
  const [wish, setWish] = useState({ title: '', author: '', link: '' });

  const load = useCallback(() => {
    api.library().then(
      (library) => {
        setBooks(library.books);
        setWishes(library.wishes);
        setError(null);
      },
      (err: unknown) => setError((err as Error).message),
    );
  }, []);
  useEffect(load, [load]);

  const view = useMemo(
    () => new LibraryView(books, new Date().toLocaleDateString('sv-SE')),
    [books],
  );
  const counts = view.counts();
  const shown = view.matching(filter, query);

  async function act(action: () => Promise<unknown>) {
    try {
      await action();
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function addWish(event: FormEvent) {
    event.preventDefault();
    await act(async () => {
      await api.addBookWish(wish);
      setWish({ title: '', author: '', link: '' });
    });
  }

  const start: Partial<BookInput> | undefined = buying
    ? { title: buying.title, author: buying.author, source: buying.link }
    : undefined;

  return (
    <Stack spacing={3}>
      <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', rowGap: 2 }}>
        <Figure value={counts.all} label="böcker" />
        <Figure value={counts.out} label="utlånade" />
        <Figure
          value={counts.overdue}
          label="ska ha lämnats tillbaka"
          color={counts.overdue ? 'warning.main' : undefined}
        />
        <Figure
          value={counts.missing}
          label="saknas"
          color={counts.missing ? 'error.light' : undefined}
        />
      </Stack>

      <Paper component="section" variant="outlined" sx={{ minWidth: 0, p: 3 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: 2 }}
        >
          <ToggleButtonGroup
            exclusive
            size="small"
            value={filter}
            onChange={(_event, value: BookFilter | null) => value && setFilter(value)}
            aria-label="Visa"
          >
            {FILTERS.map(({ value, label }) => (
              <ToggleButton key={value} value={value} sx={{ px: 1.5 }}>
                {label} {value === 'all' ? counts.all : counts[value]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <TextField
            label="Sök på titel, författare eller låntagare"
            size="small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            sx={{ maxWidth: { md: 360 } }}
          />
          <Button
            variant="contained"
            onClick={() => setEditing('new')}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Lägg till bok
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
                <TableCell>Titel</TableCell>
                <TableCell>Ägare</TableCell>
                <TableCell>Typ</TableCell>
                <TableCell>Status</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((book) => {
                const state = LibraryView.state(book);
                return (
                  <TableRow key={book.id} hover>
                    <TableCell sx={{ py: 1.25 }}>
                      <Typography
                        sx={{
                          fontWeight: 600,
                          color: state === 'missing' ? 'text.secondary' : undefined,
                        }}
                      >
                        {book.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {[book.author, book.note].filter(Boolean).join(' · ')}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{book.owner}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{book.kind}</TableCell>
                    <TableCell>
                      {state === 'in' && <Chip label="Tillgänglig" size="small" color="success" />}
                      {state === 'missing' && <Chip label="Saknas" size="small" color="error" />}
                      {state === 'out' && book.loan && (
                        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                          <Chip label="Utlånad" size="small" />
                          <Box>
                            <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                              {book.loan.borrowerName}
                            </Typography>
                            <Typography
                              variant="caption"
                              title={view.overdue(book) ? 'Ska ha lämnats tillbaka' : undefined}
                              sx={{
                                color: view.overdue(book) ? 'warning.main' : 'text.secondary',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              sedan {book.loan.lentOn}
                            </Typography>
                          </Box>
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Stack
                        direction="row"
                        spacing={1.5}
                        sx={{ alignItems: 'center', justifyContent: 'flex-end' }}
                      >
                        {state === 'in' && (
                          <Action onClick={() => setLending(book)}>Låna ut</Action>
                        )}
                        {state === 'out' && (
                          <Action onClick={() => void act(() => api.returnBook(book.id))}>
                            Återlämnad
                          </Action>
                        )}
                        {state === 'missing' && (
                          <Action
                            onClick={() =>
                              void act(() => api.saveBook(book.id, { ...book, missing: false }))
                            }
                          >
                            Hittad
                          </Action>
                        )}
                        <IconButton
                          size="small"
                          aria-label={`Ändra ${book.title}`}
                          title="Ändra"
                          onClick={() => setEditing(book)}
                        >
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          {shown.length === books.length
            ? `Visar alla ${books.length} böcker.`
            : `Visar ${shown.length} av ${books.length} böcker.`}{' '}
          Böckerna lämnas tillbaka vid årets slut; ett lån från ett tidigare år är markerat.
        </Typography>
      </Paper>

      <Paper component="section" variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h2" sx={{ mb: 2 }}>
          Böcker att eventuellt köpa in
        </Typography>
        <Stack spacing={1} sx={{ mb: 2 }}>
          {wishes.length === 0 && (
            <Typography color="text.secondary">Inga förslag just nu.</Typography>
          )}
          {wishes.map((item) => (
            <Stack
              key={item.id}
              direction="row"
              spacing={2}
              sx={{ alignItems: 'center', flexWrap: 'wrap' }}
            >
              <Typography sx={{ fontWeight: 600, flex: '1 1 16rem' }}>{item.title}</Typography>
              <Typography color="text.secondary" sx={{ flex: '1 1 10rem' }}>
                {item.author}
              </Typography>
              {item.link ? (
                <Link href={item.link} target="_blank" rel="noopener noreferrer">
                  {new URL(item.link).hostname.replace(/^www\./, '')}
                </Link>
              ) : (
                <span />
              )}
              <Action onClick={() => setBuying(item)}>Inköpt</Action>
              <IconButton
                size="small"
                color="error"
                aria-label={`Ta bort ${item.title}`}
                title="Ta bort förslaget"
                onClick={() => void act(() => api.deleteBookWish(item.id))}
              >
                <TrashIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
        <Stack
          component="form"
          onSubmit={addWish}
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
        >
          <TextField
            size="small"
            label="Titel"
            value={wish.title}
            onChange={(e) => setWish({ ...wish, title: e.target.value })}
            required
          />
          <TextField
            size="small"
            label="Författare"
            value={wish.author}
            onChange={(e) => setWish({ ...wish, author: e.target.value })}
          />
          <TextField
            size="small"
            label="Länk"
            placeholder="https://"
            value={wish.link}
            onChange={(e) => setWish({ ...wish, link: e.target.value })}
          />
          <Button type="submit" sx={{ whiteSpace: 'nowrap' }}>
            Lägg till förslag
          </Button>
        </Stack>
      </Paper>

      {(editing || buying) && (
        <BookDialog
          book={editing && editing !== 'new' ? editing : undefined}
          start={start}
          onClose={() => {
            setEditing(null);
            setBuying(null);
          }}
          onSaved={() => {
            // A book bought from the list of books to buy leaves the list.
            const bought = buying;
            setEditing(null);
            setBuying(null);
            void act(async () => {
              if (bought) await api.deleteBookWish(bought.id);
            });
          }}
        />
      )}
      {lending && (
        <LendDialog
          book={lending}
          books={books}
          onClose={() => setLending(null)}
          onLent={() => {
            setLending(null);
            load();
          }}
        />
      )}
    </Stack>
  );
}
