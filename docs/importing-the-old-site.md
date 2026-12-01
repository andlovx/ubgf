# Importing the old site

The club's previous website, <http://ubgf.se/>, is hand-written HTML from the late 1990s onwards. `npm run import:ubgf` copies the pages in its menu into this site as Markdown pages and images. This document covers how to run an import, what to check afterwards, how the conversion works and how to change it.

`tools/import/README.md` is the short reference for the command and its options.

## Running an import

1. **Look first.** A dry run fetches and converts everything but writes nothing:

   ```sh
   npm run import:ubgf -- --dry-run
   ```

   It lists the pages it would create and ends with any warnings, such as an image that could not be fetched.

2. **Import.**

   ```sh
   npm run import:ubgf
   ```

   Pages go to `content/pages/` and images to `content/images/` (or to `PAGES_DIR` and `IMAGES_DIR` when those are set in the environment; the script does not read `.env`). A running server shows the new pages at once: it needs no restart.

3. **Review the result**, as described below.

4. **Commit** the new files in `content/pages/`, and the images if the repository tracks them.

Importing again is safe. Pages that already exist are skipped, so anything edited since the last import is kept; the output says which pages were skipped. To replace a page with a fresh copy from the old site, delete its file and import again, or pass `--force` to replace every page. Images are always written again, under the same names.

## What is imported

The old site is a frameset. The script reads the document in the frame named `left`, which is the menu, and makes one page for each link in it:

| menu entry | page file | note |
| --- | --- | --- |
| Startsidan | `startsidan.md` | |
| Bilder | `bilder.md` | a frameset: the content of its frames in sequence |
| Bräden | `braden.md` | |
| Facebook | `facebook.md` | another website: a page with a link to it |
| Hall of Fame | `hall-of-fame.md` | |
| Kalender | `kalender.md` | an embedded Google calendar: a link to it |
| Klubb-bibliotek | `klubb-bibliotek.md` | |
| Kontaktinfo | `kontaktinfo.md` | the old start page from its contact section on |
| Krönikor | `kronikor.md` | a frameset |
| Länkar | `lankar.md` | |
| PJ-statistik | `pj-statistik.md` | a frameset |
| Poängjakten | `poangjakten.md` | |
| Rankinglista | `rankinglista.md` | |
| Regler | `regler.md` | |
| Spelarprofiler | `spelarprofiler.md` | a frameset |
| Turneringar | `turneringar.md` | |
| Youtube | `youtube.md` | another website: a page with a link to it |
| Årsmötesbeslut | `arsmotesbeslut.md` | |

The list is not built into the script. It is whatever the old menu contains when the script runs, so an entry added there is imported too.

The file name is the menu entry in lower case, with the marks removed from å, ä and ö and everything else that is not a letter or digit turned into a hyphen. The menu entry is the page title, and every page is public, as it was on the old site.

**Only the menu pages are imported.** The old site has hundreds of further pages behind them: player profiles, single tournaments, photo galleries, statistics for each season. Those stay where they are, and links to them keep pointing to the old site. Links from one imported page to another point to the new page (`/p/turneringar`).

## Reviewing the result

The conversion is mechanical and the old pages are irregular, so read each page once in the browser. Things that commonly need a hand:

- **Start page.** The old start page is `startsidan.md`. It does not replace `index.md`. To use it, choose it as "Startsida" under Admin, or move the parts you want into `index.md`.
- **Headings.** Headings are guessed from font size (see below). A heading may be missing, or a line may have become a heading that should not be one.
- **Tables.** A table whose first row is not a header gets an empty header row. Poängjakten is the roughest page: the old page hides each player's matches in rows that open on a click, and the import puts those rows in the main table. `poangjakten.md` has since been rewritten by hand as HTML tables with one `<tbody>` per player, whose match rows open from a `<details>` toggle in the Matcher column (the CSS for it is in `client/src/react/styles.css`); importing it again with `--force` would undo that.
- **Stale content.** Much of the old site is years out of date; the import copies it as it is.
- **Links to the old site.** Every link that still starts with `http://ubgf.se/` depends on the old site staying online. Search the pages for it to see what would break if the old site is shut down.
- **Personal data.** The old pages contain names, email addresses and phone numbers. They were public before and are public after the import; decide whether they still should be.

Pages with only plain Markdown open in the formatted editor. The import writes no raw HTML, so that holds for every page as imported; the hand-edited Poängjakten contains HTML and opens in the Markdown mode.

## How the conversion works

Only content is taken over: text, headings, lists, tables, links and images. Layout, fonts and colours are dropped. The work is split over five files in `tools/import/`:

| file | job |
| --- | --- |
| `import-site.ts` | The entry point. Reads the options and starts the importer. |
| `SiteImporter.ts` | Reads the menu, loads each entry, rewrites links, downloads images and writes the files. |
| `SiteFetcher.ts` | Fetches from the old site, pausing between requests, and decodes each page. |
| `LegacyHtmlCleaner.ts` | Turns the old presentational HTML back into structure. |
| `MarkdownConverter.ts` | Converts the cleaned HTML to Markdown, using the `turndown` library. |

The rules, and where each one lives:

- **Text encoding** (`SiteFetcher.decode`). The old pages mix Windows-1252 and UTF-8 and the old server sends no charset, so each page is decoded with the encoding its own `<meta>` tag declares.
- **Framesets** (`SiteImporter.loadDocument`). A page that is a frameset is replaced by the documents of its frames, separated by a horizontal rule.
- **Part of a page** (`SiteImporter.loadDocument`). A menu link with a fragment, `main.htm#kontakt`, imports the page from that anchor to its end.
- **Headings** (`LegacyHtmlCleaner.promoteHeadings`). The old pages rarely use heading tags. A paragraph of at most 100 characters, mostly set in `<font size>` 6, 5 or 4, becomes a heading of level 1, 2 or 3. Paragraphs containing links are left alone, since those are navigation.
- **Decorative images** (`LegacyHtmlCleaner.dropDecorativeImages`). Images declared 40 pixels or smaller in both directions are bullets and icons and are removed.
- **Emphasis** (`LegacyHtmlCleaner.simplifyEmphasis`). Bold inside bold, bold around nothing, and underline are removed, as they would become stray asterisks.
- **Tables** (`MarkdownConverter`). A table is data when it has at least two rows and two columns, no nested table, list or heading, and no cell longer than 300 characters; it becomes a Markdown table. Any other table is layout and is dissolved into paragraphs.
- **Embedded pages** (`SiteImporter.loadDocument`). An `<iframe>` becomes a link to what it showed, because the site's Markdown renderer does not allow embedded pages.
- **Links** (`SiteImporter.rewriteLink`). A link to an imported page becomes `/p/<slug>`. Other links on the old site become absolute, so they work from the new site. Links that only jump within a page are turned into plain text.
- **Images** (`SiteImporter.importImage`). Images on the old site are downloaded and named after their old path (`Bilder/Hull_275.jpg` becomes `bilder-hull-275.jpg`), so a second import gives the same names. The same checks as for uploads apply: PNG, JPEG, GIF or WebP, recognised by content, within the upload size limit. An image that fails keeps its old address and is listed as a warning.

The tool imports `PageFile`, `PageStore` and `ImageStore` from `server/src`, so the page files, slugs and image names it produces are valid by the server's own rules.

## Changing the import

- **A different site address.** Pass `--base=<url>`. The default is `http://ubgf.se/`; it is plain `http` because the old site's https certificate belongs to its web host and is rejected.
- **More pages.** The script follows the menu only. Importing the pages behind it means following links from the imported pages too, in `SiteImporter.run`, and deciding their slugs. Slugs are flat (no folders), so pages from different old folders need distinct names.
- **Different heading or table rules.** Adjust the constants at the top of `LegacyHtmlCleaner.ts` and `MarkdownConverter.ts`.

To try a change without touching the real content, import into a scratch folder and compare:

```sh
PAGES_DIR=/tmp/import/pages IMAGES_DIR=/tmp/import/images npm run import:ubgf
```

The tool has no automated tests. `npm run typecheck` and `npm run lint` cover it.
