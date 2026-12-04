import express, { Router, type RequestHandler } from 'express';
import { Auth } from './Auth.js';
import { Library } from './Library.js';

/**
 * The routes of the club's library, mounted under `/api/library`: the books,
 * lending and returning them, and the list of books to buy. All of them are
 * for administrators, except the catalogue, which shows the books without
 * their borrowers on the page Bibliotek (`klubb-bibliotek`).
 */
export class LibraryApi {
  readonly router = Router();

  constructor(private readonly library: Library) {
    const { router } = this;
    router.use(express.json({ limit: '100kb' }));
    // The list of books is for everyone; who has borrowed them is not.
    router.get('/catalogue', this.getCatalogue);
    router.use(Auth.requireAdmin);

    router.get('/', this.getAll);
    router.post('/books', this.createBook);
    router.put('/books/:id', this.updateBook);
    router.delete('/books/:id', this.deleteBook);
    router.post('/books/:id/loan', this.lend);
    router.post('/books/:id/return', this.returnBook);
    router.post('/wishes', this.createWish);
    router.delete('/wishes/:id', this.deleteWish);
  }

  private readonly getCatalogue: RequestHandler = (_req, res) => {
    res.json(this.library.catalogue());
  };

  private readonly getAll: RequestHandler = (_req, res) => {
    res.json({ books: this.library.books(), wishes: this.library.wishes() });
  };

  private readonly createBook: RequestHandler = (req, res) => {
    const book = Library.parseBook(req.body);
    if (typeof book === 'string') {
      res.status(400).json({ error: book });
      return;
    }
    res.status(201).json(this.library.createBook(book));
  };

  private readonly updateBook: RequestHandler = (req, res) => {
    const book = Library.parseBook(req.body);
    if (typeof book === 'string') {
      res.status(400).json({ error: book });
      return;
    }
    const updated = this.library.updateBook(Number(req.params.id), book);
    if (!updated) {
      res.status(404).json({ error: 'Boken hittades inte' });
      return;
    }
    res.json(updated);
  };

  private readonly deleteBook: RequestHandler = (req, res) => {
    if (!this.library.deleteBook(Number(req.params.id))) {
      res.status(404).json({ error: 'Boken hittades inte' });
      return;
    }
    res.status(204).end();
  };

  private readonly lend: RequestHandler = (req, res) => {
    const id = Number(req.params.id);
    const book = this.library.book(id);
    if (!book) {
      res.status(404).json({ error: 'Boken hittades inte' });
      return;
    }
    if (book.missing) {
      res.status(409).json({ error: 'Boken saknas och kan inte lånas ut' });
      return;
    }
    const loan = Library.parseLoan(req.body);
    if (typeof loan === 'string') {
      res.status(400).json({ error: loan });
      return;
    }
    if (!this.library.lend(id, loan)) {
      res.status(409).json({ error: 'Boken är redan utlånad' });
      return;
    }
    res.status(201).json(this.library.book(id));
  };

  private readonly returnBook: RequestHandler = (req, res) => {
    const id = Number(req.params.id);
    const date =
      (req.body as { date?: unknown } | undefined)?.date ?? new Date().toISOString().slice(0, 10);
    if (!Library.isDate(date)) {
      res.status(400).json({ error: 'Datumet måste skrivas som åååå-mm-dd' });
      return;
    }
    if (!this.library.book(id)) {
      res.status(404).json({ error: 'Boken hittades inte' });
      return;
    }
    if (!this.library.returnBook(id, date)) {
      res.status(409).json({ error: 'Boken är inte utlånad' });
      return;
    }
    res.json(this.library.book(id));
  };

  private readonly createWish: RequestHandler = (req, res) => {
    const wish = Library.parseWish(req.body);
    if (typeof wish === 'string') {
      res.status(400).json({ error: wish });
      return;
    }
    res.status(201).json(this.library.createWish(wish));
  };

  private readonly deleteWish: RequestHandler = (req, res) => {
    if (!this.library.deleteWish(Number(req.params.id))) {
      res.status(404).json({ error: 'Förslaget hittades inte' });
      return;
    }
    res.status(204).end();
  };
}
