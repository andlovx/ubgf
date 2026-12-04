// Imports the club's library from the shared spreadsheet, exported as CSV:
// the books, the loans that are out and the books to buy.
// Usage: npm run library:import -- <file.csv> [--dry-run]
// See README.md in this directory.

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Config } from '../../server/src/Config.js';
import { Db } from '../../server/src/Db.js';
import { Library } from '../../server/src/Library.js';
import { LibrarySheet } from './LibrarySheet.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'dry-run': { type: 'boolean', default: false } },
});
const file = positionals[0];
if (!file || positionals.length > 1) {
  console.error('Usage: npm run library:import -- <file.csv> [--dry-run]');
  process.exit(1);
}

try {
  process.loadEnvFile(path.join(Config.ROOT, '.env'));
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}
const config = new Config();
const sheet = new LibrarySheet(
  await fs.readFile(path.resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8'),
);

const db = new Db(config.databaseFile, config.superUsers);
try {
  const library = new Library(db);
  if (library.books().length > 0 || library.wishes().length > 0) {
    console.error('The library already has books: the import is only for an empty library.');
    process.exitCode = 1;
  } else {
    for (const { book, loan } of sheet.books) {
      console.log(
        `${book.title}${loan ? ` – lent to ${loan.borrowerName} on ${loan.lentOn}` : ''}${book.missing ? ' – missing' : ''}`,
      );
      if (values['dry-run']) continue;
      const created = library.createBook(book);
      if (loan) library.lend(created.id, loan);
    }
    for (const wish of sheet.wishes) {
      console.log(`To buy: ${wish.title}`);
      if (!values['dry-run']) library.createWish(wish);
    }
    console.log(
      `\n${sheet.books.length} books and ${sheet.wishes.length} books to buy${values['dry-run'] ? ' (dry run: nothing written)' : ''}.`,
    );
  }
} finally {
  db.close();
}
