import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { BookWithLoan, User } from '../api/types';
import { LibraryView } from '../library/LibraryView';

/** Today in the visitor's own time zone, `yyyy-mm-dd`. */
function today(): string {
  return new Date().toLocaleDateString('sv-SE');
}

/**
 * Lends a book. The borrower is picked among the site's users, which ties the
 * loan to their account, or typed by name for someone without one. The last
 * day is the end of the year, the library's rule, unless it is changed.
 */
export function LendDialog({
  book,
  books,
  onLent,
  onClose,
}: {
  book: BookWithLoan;
  /** All books, to say how many each borrower has. */
  books: BookWithLoan[];
  onLent: (book: BookWithLoan) => void;
  onClose: () => void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  /** The user picked in the list, or null while the field holds a name typed by hand. */
  const [picked, setPicked] = useState<User | null>(null);
  const [typed, setTyped] = useState('');
  const [lentOn, setLentOn] = useState(today);
  const [dueOn, setDueOn] = useState(() => LibraryView.endOfYear(today()));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then(setUsers, (err: unknown) => setError((err as Error).message));
  }, []);

  const borrowing = useMemo(() => {
    const count = new Map<string, number>();
    for (const other of books) {
      const name = other.loan?.borrowerName;
      if (name) count.set(name, (count.get(name) ?? 0) + 1);
    }
    return count;
  }, [books]);

  // A typed name that is a user's whole name is that user, so a loan is tied to the account
  // whether the name was picked in the list or written out.
  const byName = useMemo(() => {
    const name = typed.trim().toLowerCase();
    return name ? users.find((user) => user.name.toLowerCase() === name) : undefined;
  }, [typed, users]);
  const borrower = picked ?? byName ?? null;
  const borrowerName = borrower?.name ?? typed.trim();

  async function lend(event: FormEvent) {
    event.preventDefault();
    const name = borrowerName;
    if (!name) {
      setError('Ange vem som lånar boken');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onLent(
        await api.lendBook(book.id, {
          borrowerName: name,
          userId: borrower?.id ?? null,
          lentOn,
          dueOn: dueOn || null,
          note,
        }),
      );
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const label = (user: User): string => {
    const lent = borrowing.get(user.name) ?? 0;
    return lent === 0 ? 'lånar inget' : `lånar ${lent} ${lent === 1 ? 'bok' : 'böcker'}`;
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={lend}>
        <DialogTitle>Låna ut</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontWeight: 600 }}>{book.title}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            {[book.author, book.owner && `ägs av ${book.owner}`].filter(Boolean).join(' · ')}
          </Typography>
          <Stack spacing={2}>
            <Autocomplete
              freeSolo
              autoHighlight
              options={users}
              value={picked}
              inputValue={typed}
              onChange={(_event, value) => {
                // A string is a name typed and confirmed with Enter, not one picked in the list.
                setPicked(typeof value === 'string' ? null : value);
                if (typeof value !== 'string' && value) setTyped(value.name);
              }}
              onKeyDown={(event) => {
                // Enter takes the first suggestion, as the list shows it, rather than the
                // letters typed so far; a name nobody has is kept as it is typed.
                const text = typed.trim().toLowerCase();
                const first = text
                  ? users.find((user) => user.name.toLowerCase().includes(text))
                  : undefined;
                if (event.key === 'Enter' && !picked && first) {
                  (event as unknown as { defaultMuiPrevented: boolean }).defaultMuiPrevented = true;
                  event.preventDefault();
                  setPicked(first);
                  setTyped(first.name);
                }
              }}
              onInputChange={(_event, value, reason) => {
                setTyped(value);
                // Changing the text after picking a user starts over with a typed name.
                if (reason === 'input') setPicked(null);
              }}
              getOptionLabel={(option) => (typeof option === 'string' ? option : option.name)}
              renderOption={({ key, ...props }, option) => (
                <li key={key} {...props}>
                  <Stack>
                    <span>{option.name}</span>
                    <Typography variant="caption" color="text.secondary">
                      {option.email} · {label(option)}
                    </Typography>
                  </Stack>
                </li>
              )}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Låntagare"
                  required
                  autoFocus
                  helperText={
                    !borrowerName
                      ? 'Välj en användare, eller skriv namnet på någon som inte har ett konto.'
                      : borrower
                        ? `Lånas ut till ${borrower.name}, ${borrower.email}.`
                        : `Lånas ut till ”${borrowerName}”, som inte har något konto här.`
                  }
                />
              )}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Utlånad"
                type="date"
                value={lentOn}
                onChange={(event) => setLentOn(event.target.value)}
                required
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Ska lämnas senast"
                type="date"
                value={dueOn}
                onChange={(event) => setDueOn(event.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Förvalt: årets sista dag, enligt bibliotekets regel.
            </Typography>
            <TextField
              label="Anteckning (valfri)"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Avbryt</Button>
          <Button type="submit" variant="contained" loading={saving}>
            Låna ut
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
