import type { Db } from './Db.js';

/** A book in the club's library. */
export interface Book {
  id: number;
  title: string;
  author: string;
  /** Who owns it: the club ("UBGF") or a member who lends it out. */
  owner: string;
  /** "Bok", "Pärm" and the like. */
  kind: string;
  /** What a new copy costs, as written: "319", "ca 1500?". */
  price: string;
  /** Where a new copy can be bought. */
  source: string;
  note: string;
  /** Lost: nobody knows where it is. */
  missing: boolean;
}

export type BookInput = Omit<Book, 'id'>;

/** A loan of a book. */
export interface Loan {
  id: number;
  bookId: number;
  borrowerName: string;
  /** The borrower's account on the site, when they have one. */
  userId: number | null;
  /** `yyyy-mm-dd`. */
  lentOn: string;
  dueOn: string | null;
  note: string;
  returnedOn: string | null;
}

export type LoanInput = Pick<Loan, 'borrowerName' | 'userId' | 'lentOn' | 'dueOn' | 'note'>;

/** A book with the loan it is out on, if any. */
export interface BookWithLoan extends Book {
  loan: Loan | null;
}

/** A book as anyone may see it: what it is and whether it can be borrowed, never by whom. */
export interface CatalogueBook {
  title: string;
  author: string;
  owner: string;
  kind: string;
  status: 'in' | 'out' | 'missing';
}

/** A book the club may buy. */
export interface BookWish {
  id: number;
  title: string;
  author: string;
  /** Where it can be bought. */
  link: string;
}

export type BookWishInput = Omit<BookWish, 'id'>;

const BOOK_COLUMNS = 'id, title, author, owner, kind, price, source, note, missing';
const LOAN_COLUMNS = `id, book_id AS bookId, borrower_name AS borrowerName, user_id AS userId,
  lent_on AS lentOn, due_on AS dueOn, note, returned_on AS returnedOn`;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 300;

type BookRow = Omit<Book, 'missing'> & { missing: number };

/**
 * The club's library, in the database: the books, their loans and the list
 * of books to buy. A book is out on loan while it has a loan that is not
 * returned; at most one at a time.
 */
export class Library {
  constructor(private readonly db: Db) {}

  // --- books --------------------------------------------------------------------

  books(): BookWithLoan[] {
    const books = this.db.sqlite
      .prepare(`SELECT ${BOOK_COLUMNS} FROM books ORDER BY title COLLATE NOCASE, id`)
      .all() as BookRow[];
    const open = new Map(
      (
        this.db.sqlite
          .prepare(`SELECT ${LOAN_COLUMNS} FROM loans WHERE returned_on IS NULL`)
          .all() as Loan[]
      ).map((loan) => [loan.bookId, loan]),
    );
    return books.map((row) => ({ ...Library.book(row), loan: open.get(row.id) ?? null }));
  }

  /** The books as visitors see them: no borrowers, dates or prices. */
  catalogue(): CatalogueBook[] {
    return this.books().map(({ title, author, owner, kind, missing, loan }) => ({
      title,
      author,
      owner,
      kind,
      status: missing ? 'missing' : loan ? 'out' : 'in',
    }));
  }

  book(id: number): BookWithLoan | undefined {
    const row = this.db.sqlite.prepare(`SELECT ${BOOK_COLUMNS} FROM books WHERE id = ?`).get(id) as
      BookRow | undefined;
    if (!row) return undefined;
    const loan = this.db.sqlite
      .prepare(`SELECT ${LOAN_COLUMNS} FROM loans WHERE book_id = ? AND returned_on IS NULL`)
      .get(id) as Loan | undefined;
    return { ...Library.book(row), loan: loan ?? null };
  }

  createBook(input: BookInput): BookWithLoan {
    const { lastInsertRowid } = this.db.sqlite
      .prepare(
        `INSERT INTO books (title, author, owner, kind, price, source, note, missing)
         VALUES (@title, @author, @owner, @kind, @price, @source, @note, @missing)`,
      )
      .run({ ...input, missing: input.missing ? 1 : 0 });
    return this.book(Number(lastInsertRowid))!;
  }

  updateBook(id: number, input: BookInput): BookWithLoan | undefined {
    const { changes } = this.db.sqlite
      .prepare(
        `UPDATE books SET title = @title, author = @author, owner = @owner, kind = @kind,
           price = @price, source = @source, note = @note, missing = @missing
         WHERE id = @id`,
      )
      .run({ ...input, missing: input.missing ? 1 : 0, id });
    return changes > 0 ? this.book(id) : undefined;
  }

  /** Removes a book and its loans. */
  deleteBook(id: number): boolean {
    return this.db.sqlite.prepare('DELETE FROM books WHERE id = ?').run(id).changes > 0;
  }

  // --- loans --------------------------------------------------------------------

  /** Lends a book. Undefined when it is already out on loan. */
  lend(bookId: number, input: LoanInput): Loan | undefined {
    try {
      const { lastInsertRowid } = this.db.sqlite
        .prepare(
          `INSERT INTO loans (book_id, borrower_name, user_id, lent_on, due_on, note)
           VALUES (@bookId, @borrowerName, @userId, @lentOn, @dueOn, @note)`,
        )
        .run({ ...input, bookId });
      return this.db.sqlite
        .prepare(`SELECT ${LOAN_COLUMNS} FROM loans WHERE id = ?`)
        .get(Number(lastInsertRowid)) as Loan;
    } catch (err) {
      // The unique index on open loans: the book is already out.
      if ((err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') return undefined;
      throw err;
    }
  }

  /** Marks the book's open loan as returned on `date`. False when it was not out. */
  returnBook(bookId: number, date: string): boolean {
    return (
      this.db.sqlite
        .prepare('UPDATE loans SET returned_on = ? WHERE book_id = ? AND returned_on IS NULL')
        .run(date, bookId).changes > 0
    );
  }

  // --- the list of books to buy ---------------------------------------------------

  wishes(): BookWish[] {
    return this.db.sqlite
      .prepare('SELECT id, title, author, link FROM book_wishes ORDER BY id')
      .all() as BookWish[];
  }

  createWish(input: BookWishInput): BookWish {
    const { lastInsertRowid } = this.db.sqlite
      .prepare('INSERT INTO book_wishes (title, author, link) VALUES (@title, @author, @link)')
      .run(input);
    return { id: Number(lastInsertRowid), ...input };
  }

  deleteWish(id: number): boolean {
    return this.db.sqlite.prepare('DELETE FROM book_wishes WHERE id = ?').run(id).changes > 0;
  }

  // --- checks -------------------------------------------------------------------

  /** Checks a book from a request. Returns it, or a message in Swedish. */
  static parseBook(value: unknown): BookInput | string {
    const body = Library.record(value);
    const title = Library.text(body.title);
    if (!title) return 'Boken måste ha en titel';
    const fields = ['author', 'owner', 'kind', 'price', 'source', 'note'] as const;
    const result: BookInput = {
      title,
      author: '',
      owner: '',
      kind: '',
      price: '',
      source: '',
      note: '',
      missing: body.missing === true,
    };
    for (const field of fields) {
      const text =
        body[field] === undefined || body[field] === null ? '' : Library.text(body[field], true);
      if (text === undefined) return 'Ett av fälten är för långt';
      result[field] = text;
    }
    result.kind ||= 'Bok';
    return result;
  }

  /** Checks a loan from a request. Returns it, or a message in Swedish. */
  static parseLoan(value: unknown): LoanInput | string {
    const body = Library.record(value);
    const borrowerName = Library.text(body.borrowerName);
    if (!borrowerName) return 'Ange vem som lånar boken';
    const lentOn = body.lentOn;
    if (!Library.isDate(lentOn)) return 'Utlåningsdatumet måste skrivas som åååå-mm-dd';
    const dueOn =
      body.dueOn === undefined || body.dueOn === null || body.dueOn === '' ? null : body.dueOn;
    if (dueOn !== null && (!Library.isDate(dueOn) || dueOn < lentOn)) {
      return 'Sista dagen måste vara ett datum, och inte före utlåningsdagen';
    }
    const userId = body.userId === undefined || body.userId === null ? null : body.userId;
    if (userId !== null && !Number.isInteger(userId)) return 'Låntagaren är ogiltig';
    const note = body.note === undefined || body.note === null ? '' : Library.text(body.note, true);
    if (note === undefined) return 'Anteckningen är för lång';
    return {
      borrowerName,
      userId: userId as number | null,
      lentOn,
      dueOn: dueOn as string | null,
      note,
    };
  }

  /** Checks a book to buy from a request. Returns it, or a message in Swedish. */
  static parseWish(value: unknown): BookWishInput | string {
    const body = Library.record(value);
    const title = Library.text(body.title);
    if (!title) return 'Boken måste ha en titel';
    const author = body.author === undefined ? '' : Library.text(body.author, true);
    const link = body.link === undefined ? '' : Library.text(body.link, true);
    if (author === undefined || link === undefined) return 'Ett av fälten är för långt';
    if (link && !/^https?:\/\/\S+$/.test(link)) return 'Länken måste vara en fullständig adress';
    return { title, author, link };
  }

  static isDate(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      DATE_PATTERN.test(value) &&
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    );
  }

  private static book(row: BookRow): Book {
    return { ...row, missing: row.missing === 1 };
  }

  private static record(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  }

  /** A trimmed text of a reasonable length; `empty` allows an empty one. Undefined when it is not. */
  private static text(value: unknown, empty = false): string | undefined {
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    if (text.length > MAX_TEXT) return undefined;
    return text || empty ? text : undefined;
  }
}
