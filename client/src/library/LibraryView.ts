import type { BookWithLoan } from '../api/types';

export type BookFilter = 'all' | 'out' | 'in' | 'missing';

/**
 * What the library page shows of its books: which are out, in or missing, the
 * counts, and which loans are from an earlier year. The rule is that books are
 * returned by the end of the year, so a loan from before this year is overdue.
 */
export class LibraryView {
  constructor(
    private readonly books: BookWithLoan[],
    /** Today, `yyyy-mm-dd`. */
    private readonly today: string,
  ) {}

  static state(book: BookWithLoan): Exclude<BookFilter, 'all'> {
    if (book.missing) return 'missing';
    return book.loan ? 'out' : 'in';
  }

  /** Whether the book should have been returned: lent before this year, or past its last day. */
  overdue(book: BookWithLoan): boolean {
    const loan = book.loan;
    if (!loan) return false;
    return (
      loan.lentOn < `${this.today.slice(0, 4)}-01-01` ||
      (loan.dueOn !== null && loan.dueOn < this.today)
    );
  }

  counts(): Record<BookFilter, number> & { overdue: number } {
    const count = (state: Exclude<BookFilter, 'all'>) =>
      this.books.filter((book) => LibraryView.state(book) === state).length;
    return {
      all: this.books.length,
      out: count('out'),
      in: count('in'),
      missing: count('missing'),
      overdue: this.books.filter((book) => this.overdue(book)).length,
    };
  }

  /** The books of a filter that match a search in their title, author or borrower. */
  matching(filter: BookFilter, query: string): BookWithLoan[] {
    const text = query.trim().toLowerCase();
    return this.books.filter(
      (book) =>
        (filter === 'all' || LibraryView.state(book) === filter) &&
        (!text ||
          [book.title, book.author, book.loan?.borrowerName ?? ''].some((value) =>
            value.toLowerCase().includes(text),
          )),
    );
  }

  /** The last day of the year a date is in: books are returned by then. */
  static endOfYear(date: string): string {
    return `${date.slice(0, 4)}-12-31`;
  }
}
