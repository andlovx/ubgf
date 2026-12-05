# Importing the old site

Copies the content of the old site, <http://ubgf.se/>, into this one. This is the short reference; `docs/importing-the-old-site.md` has the full procedure, what to review afterwards and how the conversion works.

```sh
npm run import:ubgf -- --dry-run   # show what would be imported, write nothing
npm run import:ubgf                # import
npm run import:ubgf -- --force     # import again, overwriting the pages
```

The old site is a frameset with a menu in its left-hand frame. The script reads that menu and makes one page for each entry:

- The page is written to `content/pages/<name>.md`. The file name is the menu entry in lower case, with å, ä and ö replaced by a and o, and spaces by hyphens: "Hall of Fame" becomes `hall-of-fame.md`, "Bräden" becomes `braden.md`. The entry's name is the page title, and the page is public.
- The images on the page are downloaded to `content/images/` and the page refers to them under `/media/`.
- Menu entries that lead to another website (Facebook, YouTube) become a page with a link to it.

Only the content is taken over: text, headings, lists, tables, links and images. The old layout, fonts and colours are dropped.

- A short paragraph in a large font becomes a heading.
- A table of data becomes a Markdown table. A table that only lays out the page is dissolved into paragraphs.
- Images declared 40 pixels or smaller are bullets and icons, and are left out.
- An embedded page (the Google calendar) becomes a link to it.
- A menu entry that is itself a frameset (Bilder, Krönikor, Spelarprofiler, PJ-statistik) becomes one page with the content of its frames, one after the other.

That imports only the pages in the menu. Links between them point to the new pages; every other link, for example to a player profile or a single tournament, still points to the old site until the next step is run.

## Importing what the pages link to

```sh
npm run import:ubgf -- --links --dry-run   # one round, write nothing
npm run import:ubgf -- --links --all       # repeat until nothing new is found
npm run import:ubgf -- --unlink-rest       # last: remove the links that could not be imported
```

Scans all Markdown pages for links to the old site, imports what they point to, and changes the links to relative addresses on this site:

- Linked pages become pages in sub directories named after their old folder: `spelarprofiler/johan.md`, `km/kmbilder2006.md`. Pages from `Statistikhistorik` go to `pj-statistik/`, and pages without a folder to `ovrigt/`.
- Linked documents (PDF, Word, Excel) are copied to `content/images/files/` and served from `/media/files/`.
- Linked images are copied to `content/images/`.
- The two rating diagrams become pages with a chart block: `rankinglista/diagram-1599` and `rankinglista/diagram-1600`. "Räkna om allt" replaces them with one page, `rankinglista/diagram`, with one diagram.
- Links to pages and images the old site no longer has become plain text (images are removed), and so do links into `XGMatches`, whose match replays cannot be converted.

Each run follows the links of the pages that exist when it starts, so it reaches one level further into the old site every time; `--all` repeats until a run imports nothing new. Whatever still cannot be imported is listed as a warning, and `--unlink-rest` then removes those links, keeping their text.

## Options

| option | meaning |
| --- | --- |
| `--links` | Import what the pages link to, instead of the menu pages. |
| `--all` | With `--links`: repeat until a run imports nothing new. |
| `--unlink-rest` | Remove the links to the old site that are left, keeping their text. |
| `--dry-run` | Fetch and convert everything, but write no files. |
| `--force` | Overwrite pages that already exist. Without it, existing pages are skipped, so pages edited after an import are safe. Images are always written again. |
| `--base=<url>` | The address of the old site. The default is `http://ubgf.se/`. |

The script writes to the same directories the server uses, so `PAGES_DIR` and `IMAGES_DIR` are respected when they are set in the environment.

## Things to know

- The address is `http://`, not `https://`: the old site's https certificate belongs to its web host and browsers and scripts reject it.
- The old start page is imported as `startsidan.md`. It does not replace `index.md`; choose it as the start page under Admin if you want it.
- The result needs a read-through. The conversion is mechanical and the old pages are irregular, so expect some headings, line breaks and tables that want tidying by hand.

## Files

- `import-site.ts`: the entry point; reads the options.
- `SiteImporter.ts`: reads the menu, imports each entry, rewrites links and downloads images.
- `SiteFetcher.ts`: fetches from the old site, with a pause between requests, and decodes each page: as UTF-8 when it is valid UTF-8, otherwise with the encoding it declares (the old pages mix Windows-1252 and UTF-8, and do not always declare the right one).
- `LegacyHtmlCleaner.ts`: turns the old presentational HTML back into structure.
- `MarkdownConverter.ts`: converts the cleaned HTML to Markdown.
- `PointHuntTable.ts`: writes a Poängjakten standings table (the current season and the archived ones) as HTML, with each player's matches behind a `<details>` toggle, as `poangjakten.md` has it.
- `RatingDiagramConverter.ts`: turns the old rating diagrams' data into a chart block.
