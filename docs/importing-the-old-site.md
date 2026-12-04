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

This first step imports only the menu pages. The old site has hundreds of further pages behind them: player profiles, single tournaments, photo galleries, statistics for each season. Links from one imported page to another point to the new page (`/p/turneringar`); links to those further pages point to the old site until the next step has been run.

## Importing what the pages link to

```sh
npm run import:ubgf -- --links --dry-run   # one round, write nothing
npm run import:ubgf -- --links --all       # repeat until nothing new is found
npm run import:ubgf -- --unlink-rest       # last: remove the links that could not be imported
```

The goal is that no page links to the old site: every link should be relative (`/p/...`, `/media/...`), so the site works the same over HTTP and HTTPS and does not depend on the old site, or break when the domain moves to the new site.

This scans every Markdown file under `content/pages/`, including the sub directories, for links to the old site, imports what each link points to, and changes the link to the new address. It looks at link targets only: Markdown `](address)` and HTML `href="..."` and `src="..."`. An address that is merely mentioned in the text is left as it is.

| the link points to | what happens | new address |
| --- | --- | --- |
| a menu page | nothing is fetched | `/p/<slug>` |
| another page (`.htm`, `.html`) | imported as a page in a sub directory | `/p/<directory>/<name>` |
| a document (`.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`) | copied to `content/images/files/` | `/media/files/<name>` |
| an image | copied to `content/images/` | `/media/<name>` |
| a page or file the old site no longer has (HTTP 403, 404 or 410) | the link becomes plain text; an image is removed | none |
| a page in a skipped folder (`XGMatches`) | the link becomes plain text | none |

**Sub directories.** A linked page goes into a sub directory named after its folder on the old site, and its file name becomes the page name:

| on the old site | page file |
| --- | --- |
| `Spelarprofiler/johan.htm` | `spelarprofiler/johan.md` |
| `Statistikhistorik/Statistik_varen_26.htm` | `pj-statistik/statistik-varen-26.md` |
| `Boards/...` | `braden/...` |
| `Turneringar/2026/2026-06-11-1830-torsdagsturnering.html` | `turneringar/2026-2026-06-11-1830-torsdagsturnering.md` |
| `shopping.htm` (no folder) | `ovrigt/shopping.md` |

Two folders are renamed so that their pages sit under the menu page they belong to: `Statistikhistorik` becomes `pj-statistik` and `Boards` becomes `braden`. The table for this is `DIRECTORY_FOR_FOLDER` in `SiteImporter.ts`. Pages can be only one directory deep, so deeper folders are folded into the page name.

Pages in sub directories do not appear in the menus. A visitor reaches them through the links, and each shows a link back to the top-level page with the same name as its directory, when there is one (`spelarprofiler/johan` links back to Spelarprofiler).

The player profiles were rewritten once after the import, into a `spelarprofil` block with the facts and ordinary Markdown for the merits (see `server/src/PlayerProfile.ts`). Importing them again brings back the old tables of the old site.

**One level at a time.** The newly imported pages contain links to the old site of their own. Those are left alone in the same run, which ends by saying how many remain. Each run reaches one level further into the old site; `--all` repeats the runs until one imports nothing new (at most 12). On the real site that took three rounds and gave about 1000 pages and 38 MB of images.

**Running it again is safe.** A page that already exists is not fetched again (without `--force`), but links to it are still rewritten. Existing pages are changed only in their link addresses; the rest of their text, including hand edits, is untouched.

**Dead links.** The old site has many links of its own to pages and images that are gone. The old server answers those with "not found" (404), or "forbidden" (403) for a folder without an index page. They cannot be imported, so the link becomes plain text with its words kept, and a missing image is removed. They are not listed as warnings.

**Skipped folders.** `XGMatches` holds recordings of matches, which a script replays in the browser. Converted to Markdown they come out as little more than "Next Game", so they are not imported, and the "Match" links to them in the rating history become plain text. The list is `SKIPPED_FOLDERS` in `SiteImporter.ts`.

**Rating diagrams.** The two rating diagrams (`diagram-1599/ratingdiagram.html` and `diagram-1600/...`) are drawn on the old site by a script from a data file next to them. `RatingDiagramConverter.ts` reads that data file, without running it, and writes a page with a `chart` block (see `charts.md`): `rankinglista/diagram-1599` and `rankinglista/diagram-1600`. They show the data as of the import and do not update.

**Links that fail** for any other reason stay as they are and are listed as warnings. On the real site none are left. `--unlink-rest` removes whatever is left in the same way as dead links: run it last, once you have decided that the remaining links should go.

**Redirects.** The old server redirects a folder address to the same address with a trailing slash (`UM/UM2014` to `UM/UM2014/`). Addresses inside a page are resolved against where the redirect ended up, not against the address that was asked for.

The title of a linked page is its first heading, or its file name when it has none; it is only shown in lists, such as the start page choice under Admin.

## Reviewing the result

The conversion is mechanical and the old pages are irregular, so read each page once in the browser. Things that commonly need a hand:

- **Start page.** The old start page is `startsidan.md`. It does not replace `index.md`. To use it, choose it as "Startsida" under Admin, or move the parts you want into `index.md`.
- **Headings.** Headings are guessed from font size (see below). A heading may be missing, or a line may have become a heading that should not be one.
- **Tables.** A table whose first row is not a header gets an empty header row. The Poängjakten standings (`poangjakten.md` and the archived seasons in `pj-statistik/` from spring 2020 on) are written as HTML instead; see "Poängjakten tables" below.
- **Season pages.** Jaktresultat (`ovrigt/jaktresultat`) and the season pages it links to were rebuilt by hand from the result pages: a table of the seasons by year, and for each season a table of its tournaments with the number of players and the winner. The old site has only lists of dates there. Importing them again with `--force` would bring the lists back.
- **Framesets with a menu.** Länkar was a frameset on the old site: its four categories on top, the chosen one in a frame below. The import repeated that menu at the top of each category page. The four pages have since been moved by hand to `lankar/` (`lankar/shopping` and so on, linking back to Länkar), with the repeated menu removed; importing them again would put them back in `ovrigt/`.
- **Stale content.** Much of the old site is years out of date; the import copies it as it is.
- **Links to the old site.** Every link that still starts with `http://ubgf.se/` depends on the old site staying online. Search the pages for it to see what would break if the old site is shut down, and run the link import (above) until none are left.
- **Personal data.** The old pages contain names, email addresses and phone numbers. They were public before and are public after the import; decide whether they still should be.

Pages with only plain Markdown open in the formatted editor. The import writes raw HTML only for the coloured spans and the Poängjakten tables described below, so that holds for most pages as imported. Pages with those (the ranking pages, the PJ statistics, some tournament brackets, Poängjakten) open in the Markdown mode.

## How the conversion works

Only content is taken over: text, headings, lists, tables, links and images. Layout, fonts and colours are dropped, except the green and red text that marks a rise or a fall. The work is split over these files in `tools/import/`:

| file | job |
| --- | --- |
| `import-site.ts` | The entry point. Reads the options and starts the importer. |
| `SiteImporter.ts` | Reads the menu, loads each entry, rewrites links, downloads images and writes the files. |
| `SiteFetcher.ts` | Fetches from the old site, pausing between requests, and decodes each page. |
| `LegacyHtmlCleaner.ts` | Turns the old presentational HTML back into structure. |
| `MarkdownConverter.ts` | Converts the cleaned HTML to Markdown, using the `turndown` library. |
| `PointHuntTable.ts` | Writes a Poängjakten standings table as HTML, with each player's matches behind a toggle. |
| `TournamentBracket.ts` | Writes a tournament result page as a bracket: one column per round, side by side. |
| `RatingDiagramConverter.ts` | Turns the old rating diagrams' data into a chart block. |

The rules, and where each one lives:

- **Text encoding** (`SiteFetcher.decode`). The old pages mix Windows-1252 and UTF-8 and the old server sends no charset. A page that is valid UTF-8 is read as UTF-8, whatever it declares: some declare nothing, and some declare ISO-8859-1 although they are UTF-8, which once gave text like "OmgÃ¥ng". Any other page is decoded with the encoding its own `<meta>` tag declares, or Windows-1252.
- **Framesets** (`SiteImporter.loadDocument`). A page that is a frameset is replaced by the documents of its frames, separated by a horizontal rule.
- **Part of a page** (`SiteImporter.loadDocument`). A menu link with a fragment, `main.htm#kontakt`, imports the page from that anchor to its end.
- **Headings** (`LegacyHtmlCleaner.promoteHeadings`). The old pages rarely use heading tags. A paragraph of at most 100 characters, mostly set in `<font size>` 6, 5 or 4, becomes a heading of level 1, 2 or 3. Paragraphs containing links are left alone, since those are navigation.
- **Decorative images** (`LegacyHtmlCleaner.dropDecorativeImages`). Images declared 40 pixels or smaller in both directions are bullets and icons and are removed.
- **Emphasis** (`LegacyHtmlCleaner.simplifyEmphasis`). Bold inside bold, bold around nothing, and underline are removed, as they would become stray asterisks.
- **Tables** (`MarkdownConverter`). A table is data when it has at least two rows and two columns, no nested table, list or heading, and no cell longer than 300 characters; it becomes a Markdown table. Any other table is layout and is dissolved into paragraphs. Empty spacer rows are left out: the old pages write them as `<tr><td>&nbsp;</td><tr>`, which makes a row with no cells, and a blank line in its place would end the Markdown table. Many old tables come from spreadsheets with spare columns and rows: columns that are empty in every row, and empty rows at the end of a table, are left out too.
- **Coloured text** (`LegacyHtmlCleaner.markColouredText`, `MarkdownConverter`). Three colours mean something on the old pages. Green and red mark rises and falls on the ranking pages, high and low percentages in the PJ statistics, and the winner's "v" in the tournament brackets. Grey marks what counts less: in the PJ statistics, players with fewer than ten matches, and the olive middle band of the win percentages. The cleaner finds them however the page sets the colour: `<font color>`, a `style` attribute, or a class from the page's style sheet. The colours it recognises are in `MEANINGFUL_COLOURS`. The converter writes them as `<span class="up">`, `<span class="down">` and `<span class="muted">`, which the site shows in green, red and grey. White text is hidden text on the old pages (the PJ statistics hide their zeros that way), so it is left out, unless it stands on a coloured background. These spans are the one piece of HTML the import writes besides the Poängjakten tables, so those pages open in the Markdown mode of the editor.
- **Tournament brackets** (`TournamentBracket`, called from `MarkdownConverter.convert`). The result pages of the tournaments (the Thursday tournaments from 2009 on, and the club and Uppsala championships) show one column per round, side by side, each match two players with the winner marked "v". The calendar that made them wrote two forms: a table with one cell per round (2009 to 2012) and a `resultContainer` with one `div` per round (2013 on). Both become the same HTML, a heading with the tournament's name and date, the number of players, and a `div` per round with the classes the site styles (`bracket`, `bracket-round`, `bracket-heading`, `bracket-match`, `bracket-champion`). The grids of 2006 to 2008, with one player per cell, stay ordinary tables.
- **Poängjakten tables** (`PointHuntTable`, called from `MarkdownConverter.convert`). The old standings pages, `jakten.htm` and the archived seasons from spring 2020 on, hide each player's matches in rows that a script shows when the "..." button is clicked. Markdown has no such thing and the site allows no scripts, so a table with those buttons is written as HTML: one `<tbody>` per player, the matches opened by a `<details>` toggle in the Matcher column (the CSS for it is in `client/src/react/styles.css`), the old site's colour classes kept, and the grey dates as `shaded` rows. The rest of the page is converted to Markdown as usual.
- **Embedded pages** (`SiteImporter.loadDocument`). An `<iframe>` becomes a link to what it showed, because the site's Markdown renderer does not allow embedded pages.
- **Links** (`SiteImporter.rewriteLink`). A link to a menu page becomes `/p/<slug>`. Other links on the old site become absolute, so they work from the new site. Links that only jump within a page are turned into plain text.
- **Linked pages and files** (`SiteImporter.importLinks`). The second step, described above: it collects the link targets from the Markdown files, imports each one, and then rewrites the addresses in all files in one pass, so that only targets that were actually imported are rewritten.
- **Images** (`SiteImporter.importImage`). Images on the old site are downloaded and named after their old path (`Bilder/Hull_275.jpg` becomes `bilder-hull-275.jpg`), so a second import gives the same names. The same checks as for uploads apply: PNG, JPEG, GIF or WebP, recognised by content, within the upload size limit. An image that fails keeps its old address and is listed as a warning.

The tool imports `PageFile`, `PageStore` and `ImageStore` from `server/src`, so the page files, slugs and image names it produces are valid by the server's own rules.

## Changing the import

- **A different site address.** Pass `--base=<url>`. The default is `http://ubgf.se/`; it is plain `http` because the old site's https certificate belongs to its web host and is rejected.
- **More pages.** Run the link import again; each run follows the links of the pages imported so far. Slugs have at most one directory, so pages from different old folders must map to distinct directories or names (`SiteImporter.linkedSlug`).
- **Different heading or table rules.** Adjust the constants at the top of `LegacyHtmlCleaner.ts` and `MarkdownConverter.ts`.

To try a change without touching the real content, import into a scratch folder and compare:

```sh
PAGES_DIR=/tmp/import/pages IMAGES_DIR=/tmp/import/images npm run import:ubgf
```

The tool has no automated tests. `npm run typecheck` and `npm run lint` cover it.
