# Library import

```sh
npm run library:import -- <file.csv> [--dry-run]
```

Imports the club's library from the shared spreadsheet into the database: every book, the loans that are out, and the books the club may buy. Export the spreadsheet first, in Google Sheets with Arkiv → Ladda ned → Kommaavgränsade värden (.csv).

The sheet's columns are read as they are laid out: Titel, Författare, Ägare, Utlånad till, Datum (`yymmdd`), Övrigt (the kind of book), Pris för nyinköp, then where to buy it and a note. "Inte utlånad" is a book that is in; "? - Missing" is a lost one. The books to buy follow the heading "Böcker att eventuellt köpa in".

The import is for an empty library only: it refuses to run when the library already has books, so it cannot create duplicates. After it, the library is kept under Admin → Bibliotek.

Borrowers are imported by name. A loan made on the site can also name the borrower's account.
