import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { BookInput, BookWithLoan } from '../api/types';

const EMPTY: BookInput = {
  title: '',
  author: '',
  owner: 'UBGF',
  kind: 'Bok',
  price: '',
  source: '',
  note: '',
  missing: false,
};

/** Adds a book (`book` undefined, or only the values to start from) or changes one. */
export function BookDialog({
  book,
  start,
  onSaved,
  onClose,
}: {
  book?: BookWithLoan;
  start?: Partial<BookInput>;
  onSaved: (book: BookWithLoan) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<BookInput>({ ...EMPTY, ...start, ...book });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof BookInput) => (event: { target: { value: string } }) =>
    setValues({ ...values, [key]: event.target.value });

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { title, author, owner, kind, price, source, note, missing } = values;
      onSaved(
        await api.saveBook(book?.id, { title, author, owner, kind, price, source, note, missing }),
      );
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={save}>
        <DialogTitle>{book ? 'Ändra bok' : 'Lägg till bok'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Titel"
              value={values.title}
              onChange={set('title')}
              required
              autoFocus
            />
            <TextField label="Författare" value={values.author} onChange={set('author')} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Ägare"
                value={values.owner}
                onChange={set('owner')}
                helperText="UBGF, eller den medlem som lånar ut boken."
              />
              <TextField
                label="Typ"
                value={values.kind}
                onChange={set('kind')}
                helperText="Bok, pärm …"
              />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField label="Pris för nyinköp" value={values.price} onChange={set('price')} />
              <TextField label="Köps från" value={values.source} onChange={set('source')} />
            </Stack>
            <TextField label="Anteckning" value={values.note} onChange={set('note')} />
            <FormControlLabel
              control={
                <Checkbox
                  checked={values.missing}
                  onChange={(event) => setValues({ ...values, missing: event.target.checked })}
                />
              }
              label="Boken saknas"
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Avbryt</Button>
          <Button type="submit" variant="contained" loading={saving}>
            Spara
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
