import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { api } from '../api/ApiClient';
import type { CatalogueBook } from '../api/types';

const STATUS: Record<CatalogueBook['status'], string> = {
  in: 'Tillgänglig',
  out: 'Utlånad',
  missing: 'Saknas',
};

const COLOR = { in: 'success', out: 'default', missing: 'error' } as const;

/**
 * The club's books, as a `bibliotek` block on a page shows them: what each is
 * and whether it can be borrowed now. Who has borrowed a book is not shown:
 * the page is public. Administrators keep the library under Admin → Bibliotek.
 */
export function LibraryCatalogue() {
  const [books, setBooks] = useState<CatalogueBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.libraryCatalogue().then(setBooks, (err: unknown) => setError((err as Error).message));
  }, []);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!books) return null;
  if (books.length === 0)
    return <Typography color="text.secondary">Biblioteket har inga böcker än.</Typography>;

  const free = books.filter((book) => book.status === 'in').length;
  return (
    <>
      <Typography color="text.secondary" sx={{ my: 2 }}>
        {books.length} böcker, varav {free} är lediga att låna just nu.
      </Typography>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Titel</TableCell>
              <TableCell>Ägare</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {books.map((book, index) => (
              <TableRow key={index}>
                <TableCell sx={{ py: 1.25 }}>
                  <Typography sx={{ fontWeight: 600 }}>{book.title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {[book.author, book.kind !== 'Bok' && book.kind].filter(Boolean).join(' · ')}
                  </Typography>
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{book.owner}</TableCell>
                <TableCell>
                  <Chip label={STATUS[book.status]} size="small" color={COLOR[book.status]} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}
