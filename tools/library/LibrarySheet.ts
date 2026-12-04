import type { BookInput, BookWishInput, LoanInput } from '../../server/src/Library.js';

/** One book of the sheet, with its loan if it is out. */
export interface SheetBook {
  book: BookInput;
  loan: LoanInput | null;
}

/**
 * The club's library as the shared spreadsheet keeps it, exported as CSV:
 * a row per book (Titel, Författare, Ägare, Utlånad till, Datum, Övrigt, Pris
 * för nyinköp, then where to buy it and a note), an empty row, and then the
 * books the club may buy under the heading "Böcker att eventuellt köpa in".
 */
export class LibrarySheet {
  readonly books: SheetBook[] = [];
  readonly wishes: BookWishInput[] = [];

  constructor(csv: string) {
    const rows = LibrarySheet.parse(csv);
    let part: 'books' | 'wishes' | 'done' = 'books';
    for (const row of rows.slice(1)) {
      const cells = row.map((cell) => cell.trim());
      const [first = ''] = cells;
      if (part === 'books') {
        if (!first) part = 'done';
        else this.books.push(LibrarySheet.book(cells));
      } else if (first.startsWith('Böcker att eventuellt köpa in')) {
        part = 'wishes';
      } else if (part === 'wishes') {
        if (!first) part = 'done';
        else this.wishes.push(LibrarySheet.wish(cells));
      }
    }
  }

  private static book(cells: string[]): SheetBook {
    const [
      title = '',
      author = '',
      owner = '',
      lentTo = '',
      date = '',
      kind = '',
      price = '',
      source = '',
      note = '',
    ] = cells;
    const missing = /missing/i.test(lentTo);
    const out = lentTo !== '' && !lentTo.toLowerCase().startsWith('inte utlånad') && !missing;
    // "Inte utlånad, på VT": what follows the comma is a note about where the book is.
    const where = lentTo.toLowerCase().startsWith('inte utlånad,')
      ? lentTo.slice(lentTo.indexOf(',') + 1).trim()
      : '';
    return {
      book: {
        title,
        author,
        owner,
        kind: kind || 'Bok',
        price: price === '?' ? '' : price,
        source: source === '?' ? '' : source,
        note: [note.replace(/^\((.*)\)$/, '$1'), where].filter(Boolean).join(', '),
        missing,
      },
      loan: out
        ? {
            borrowerName: lentTo,
            userId: null,
            lentOn: LibrarySheet.date(date),
            dueOn: null,
            note: '',
          }
        : null,
    };
  }

  /** A book to buy: its title, its author in the third column, and "Shop: https://…" in the fifth. */
  private static wish(cells: string[]): BookWishInput {
    const link = /https?:\/\/\S+/.exec(cells[4] ?? '')?.[0] ?? '';
    return { title: cells[0] ?? '', author: cells[2] ?? '', link };
  }

  /** The sheet writes dates as `yymmdd`. */
  private static date(text: string): string {
    const match = /^(\d{2})(\d{2})(\d{2})$/.exec(text);
    if (!match) throw new Error(`Cannot read the date "${text}"`);
    return `20${match[1]}-${match[2]}-${match[3]}`;
  }

  /** The rows of a CSV text: fields separated by commas, quoted with " when they hold one. */
  static parse(csv: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < csv.length; i++) {
      const char = csv[i]!;
      if (quoted) {
        if (char === '"' && csv[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"') quoted = true;
      else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && csv[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else field += char;
    }
    if (field || row.length) rows.push([...row, field]);
    return rows;
  }
}
