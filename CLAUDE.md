# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

UBGF is a small CMS: a TypeScript Express server (`server/`) and a React single-page client (`client/`), organised as npm workspaces. Users log in with Google, Facebook or a password stored (as a hash) in the database. Pages are Markdown files rendered on the server.

The site is in Swedish. Everything a visitor can read is written in Swedish: interface text in the client, the error messages the API returns (the client displays them as they are), image descriptions and page content. Code, comments, logs, tests and documentation stay in English. `client/src/text/labels.ts` holds the Swedish display names for API keywords such as roles and visibilities.

## Further documentation

`docs/` holds additional development documentation, and `docs/README.md` is its index. Before working on an area, check the index and read any document that covers it; what is written there applies in the same way as this file. When a change makes a document wrong, update it in the same change, and list new documents in the index.

## Commands

Run from the repository root (Node 22+).

```sh
npm install
npm run dev         # server on :3000 (tsx watch) + Vite on :5173; open http://localhost:5173
npm run build       # server -> server/dist, client -> client/dist
npm start           # run the built server; set NODE_ENV=production to also serve client/dist
npm test            # vitest (server only; the client has no tests)
npm run lint        # eslint, whole repo
npm run typecheck   # tsc --noEmit for both workspaces
```

Single test file or test name:

```sh
npm test -w server -- test/pages.test.ts
npm test -w server -- -t "lets ordinary users"
```

Add dependencies to a workspace with `npm install <pkg> -w server` (or `-w client`).

Configuration is environment variables, loaded from `.env` in the repository root; `.env.example` documents all of them. For local work without OAuth credentials, set `DEV_LOGIN=1` and list yourself in `SUPER_USERS` (`Name <email>`): the login page then offers a password-less login for any existing user.

`tools/` has maintenance scripts, one directory per tool, each with its own README. `tools/import/` (`npm run import:ubgf`) imports the menu pages of the old site, http://ubgf.se/, as Markdown pages and images, and with `--links` the pages and files those link to, into sub directories; `docs/importing-the-old-site.md` covers the procedure and the conversion rules. `tools/results/` imports the players and tournaments of the club's earlier results program (`npm run results:import -- <directory>`) and runs "Räkna om allt" from the command line (`npm run results:rebuild`). `tools/library/` (`npm run library:import -- <file.csv>`) imports the club's library from its spreadsheet, once, into an empty library. `tools/password/` (`npm run password:set -- <email>`) sets a user's password from the command line, for the first login on a new installation. `tools/certificate/renew-certificate.sh` obtains and renews the Let's Encrypt certificate for the web server in front of the Node server; it is run daily from cron on the production host. The import tool imports code from `server/src` (for example `PageFile`), so it writes the same formats as the server.

## Architecture

### Where data lives

- **SQLite** (`data/ubgf.sqlite`, git-ignored) holds settings, users, sessions and the club's library (books, loans and books to buy). Schema changes go in the `MIGRATIONS` array in `server/src/Db.ts`: append a new entry, never edit an existing one (`PRAGMA user_version` tracks how many have run).
- **Uploaded images are files** too: `content/images/` (`IMAGES_DIR`), written by `ImageStore` and served publicly under `/media/`. Its `files/` folder holds documents (PDF, Word, Excel) copied from the old site by the import tool; the server only serves them, and the image dialog does not list them.
- **Results are files** as well: `content/results/` (`RESULTS_DIR`) holds the players, one JSON file per tournament and the seasons of Poängjakten, read and written by `ResultsStore`. The ranking, Poängjakten, the statistics and the tournament pages are ordinary pages that `ResultsBuilder` ("Räkna om allt") writes from those files, always computing everything from the beginning; `docs/results.md` describes it. Do not edit those pages by hand: the next rebuild overwrites them.
- **Pages are files**, not database rows: `content/pages/<slug>.md` with YAML front matter (`title`, `visibility`, and optionally `redirect`). They are committed to git and may be edited outside the app.
- **A page can redirect** to another site (`redirect`, set as "Vidarekoppla till" in the editor; Youtube and Facebook use it). The menus then link straight to that address, in a new tab (`react/menuLinkProps.ts`), and `react/PageView.tsx` sends visitors who open the page on with `location.replace`; administrators see the page with a notice instead, so they can still edit it. `PageFile.isRedirect` accepts only complete `http://` and `https://` addresses, so a `javascript:` address can never be followed; an invalid one in a file is ignored.
- **Changes to the content are committed** and exchanged with GitHub when `CONTENT_GIT_SYNC=1` (the live site only): see `ContentRepo` below and `docs/deployment.md`. Content others push to `master` therefore goes live within five minutes; code does not run until it is built and the server restarted.
- Settings are a fixed set of keys defined by `SETTING_DEFAULTS` in `Db.ts`. They are all readable without login, so secrets do not belong there. Adding a setting means adding it there and to the `Settings` type in `client/src/api/types.ts`.

### Server (`server/src`)

One class per file, with the file named after the class (see `docs/coding-standard.md`). `index.ts` only starts `Server`, which wires the real dependencies together. `new App(config, db, pages, images, results)` takes everything injected, so tests can build an app with an in-memory database and temporary pages and results directories; the Express instance is its `express` property.

- `Config`: configuration read from environment variables (`new Config(env)`).
- `Db`: the SQLite database: migrations, settings and users.
- `Roles`: who may manage whom.
- `ContentRepo`: commits what administrators change in the content directories and exchanges the commits with GitHub in the background. Its middleware `recordChanges` covers every route under `/api/pages`, `/api/images` and `/api/results`, so a new route there that writes content needs nothing more; one elsewhere must be added in `App`. The working tree is what visitors read, so it tries each merge without touching files first, and never rebases or force-pushes. Authors are given by name, never with their email address. Problems are reported by `/api/content-sync`, which Admin shows (`react/ContentSyncAlert.tsx`). `new App(..., throttle, contentRepo)` leaves git alone when it is not given one.
- `Passwords`, `PasswordHasher`, `LoginThrottle`: password login. `PasswordHasher` makes and checks scrypt hashes (only `Passwords` reads them; the API only ever says `hasPassword`), and `LoginThrottle` slows down guessing: a one-second pause on every check, locks that double after repeated failures per account and per IP address, and one check per account at a time. Its state is in memory. `new App(..., throttle)` lets tests pass a throttle without the pause.
- `Signups`: applications for membership, through the form or through Google and Facebook.
- `ImageStore`: images uploaded in the page editor.
- `Auth`: sessions (stored in SQLite through `SqliteSessionStore`), Passport strategies and the `/auth/*` routes. A provider is only registered when its credentials are configured. `Auth.requireAdmin` is the admin guard.
- `Api`: every `/api/*` route.
- `ResultsApi`: the `/api/results/*` routes of the results administration, all for administrators. Among them `/api/results/diagram` reads and saves what the rating diagram shows, and `/api/results/diagram/preview` computes it for settings not yet saved. `ResultsStore` holds the files, `ResultsCalculator` computes (with `RatingCalculator`, `RatingFormula`, `PointsRace`, `TournamentReader`, `PlayerList`), `ResultsPages` writes the pages, `ResultsBuilder` ties them together, and `SbgfClient` fetches tournaments from the Swedish federation.
- `LibraryApi`: the `/api/library/*` routes for the club's library, all for administrators; `Library` reads and writes its tables.
- `PageStore`: page file access plus the render cache. `PageFile` parses and serializes the file format, `MarkdownRenderer` turns Markdown into sanitized HTML, and `PageAccess` holds the read-permission check.

### Permission model

There are three roles:

| role | what it adds |
| --- | --- |
| `user` | reads `users` pages |
| `admin` | edits pages and settings; adds, edits and removes users |
| `root` | everything `admin` can, plus adds, edits and removes administrators |

- `root` is never stored. `SUPER_USERS` in `.env` is a comma-separated list of `Name <email>` entries; an account whose email is listed there is root, with the name from `.env`. `Db` applies this whenever it returns a user, so removing an entry demotes that account on its next request.
- `Roles` (`server/src/Roles.ts`) holds the rules for who may manage whom, and `client/src/auth/Permissions.ts` mirrors it to decide which controls to show. Nobody can edit or remove a root user in the admin area, and `root` cannot be assigned there.
- Accounts are identified by their lower-case email address, which is unique. **Only known users can log in**: a root user, or someone an administrator has added in the admin area. A login from any other address is refused, and removing a user ends their access at once.
- **Applications for membership** are users with the status `pending`, made on the Bli medlem page. `Db.recordLogin` only logs in users with the status `active`, so an application cannot log in by any route until an administrator approves it under Admin. `Db.listUsers` lists only members; `Db.listApplications` the applications. `Signups` limits the form (per IP address, a cap on waiting applications, the login pause) and answers an application for a taken address exactly like a new one. Google and Facebook create an application only when the visitor started on the Bli medlem page, which `Auth` notes in the session. The `signup_enabled` setting turns applications off.
- Google, Facebook, a password and the development login only prove who owns an email address; the same person gets the same account whichever they use. Unverified Google emails are discarded. Every way of logging in fails with the same answer for an unknown address and a wrong password, so the login does not reveal which addresses have accounts.

And three page visibilities:

| visibility | who can read |
| --- | --- |
| `public` | everyone, including anonymous visitors |
| `users` | any logged-in user |
| `admins` | administrators only (used as the draft state) |

- `PageAccess.canView` is the single read check; all writes go through `Auth.requireAdmin`, which admits `admin` and `root`, and user management is checked further with `Roles`. The client hides admin UI but enforces nothing.
- A page whose front matter has a missing or unknown `visibility` is treated as `admins`, so a malformed file is never published by accident.
- For a page the visitor may not read, the API returns 401 for `users` pages (the client then shows the login form) and 404 for `admins` pages, so drafts are indistinguishable from missing pages.
- The user row is re-read on every request, so a role change takes effect immediately.

### Page rendering and cache

`PageStore.get` renders Markdown with `marked`, sanitizes the HTML with `sanitize-html`, and caches the result in memory per slug. Each read stats the file and re-renders when the mtime changed, which is what lets pages be edited on disk without a restart. The client injects this HTML with `dangerouslySetInnerHTML` (in `react/MarkdownContent.tsx`), so the sanitizing step in `MarkdownRenderer.render` is what makes that safe; widen its `SANITIZE_OPTIONS` with care, and never to allow scripts. Beyond the library defaults it allows images, `<details>`/`<summary>` for collapsible sections, the `intro` and `board` classes on paragraphs (the club's introduction on Om oss, `about-us`, in the headings' serif, and a small board under it, centred), the `shaded` class on table rows, the `next` class on the first row of a tournament in Ranking's Historik (a space above it; that page's tables have no lines between their rows), a fixed set of background-colour classes on table cells (`green`, `yellow` and `percent0` to `percent80`, the old site's names; all used on Poängjakten), the `up`, `down` and `muted` classes on spans for green, red and grey text (the old site's colours, written by the import tool on the ranking pages, PJ statistics and brackets), the `rise` and `fall` classes on spans for the old site's arrows ➚ and ➘ after a rank on the ranking list, `align="center"` on table cells (the ranking list centres its numbers under their headings), the classes of a tournament bracket on `div` and `p` (`bracket`, `bracket-round`, `bracket-heading`, `bracket-match`, `bracket-champion`; the result pages, written by the import tool), a `limit` row across a table (with `colspan` on its cell) for a limit in a ranking, panels side by side (`panels`, `panel`) for the explanations under Poängjakten, a table of seasons (`seasons` on a `div`, Poängjakten's Historik: the client shows it as a choice of year, of Våren or Hösten, and of Slutställning or Turneringar (its Thursday tournaments), with the season's page under it, `react/SeasonBrowser.tsx`), a list of news (`news` on a `div`, as on the page Arkiv: a grey point before each paragraph of text, its `###` headings dividing it into sections shown one at a time, with a row of them at the top of the page to choose from), and in the same way any part of a page in sections (`sections` on a `div`, Ranking's Historik: its sections are months, headed such as "December 2026", so `markdown/MonthSections` makes the row two, a row of years and a row of months, `?ar=2026&manad=dec`, a month without matches greyed), the parts of a player profile (`profile` and the `profile-*` classes, written by `PlayerProfile`), a picture with a caption (`figure`, `caption` on spans: `MarkdownRenderer` writes them for an image with a title, `![alt](src "caption")`, the caption being Markdown so it can hold a link, and pictures in the same paragraph are set side by side), all styled in `react/styles.css`, and task-list checkboxes. The `green` and `yellow` cell classes are now shown as a mark before the name, and the percentage classes as small coloured blocks.

A slug is a file name, or a directory and a file name: `regler` is `content/pages/regler.md` and `pj-statistik/statistik-varen-26` is `content/pages/pj-statistik/statistik-varen-26.md`. One level of sub directory is the limit. `PageStore.isValidSlug` (each part lower-case letters, digits and single hyphens) is what keeps page paths inside the pages directory. Because a slug can contain a slash, the page routes take it as a wildcard: `/api/pages/*slug`, and `/api/page-sources/*slug` for the Markdown source.

### Client (`client/src`)

React code and other code are kept apart:

- `react/`: everything that depends on React: the components, `session.tsx`, the `main.tsx` entry point and `styles.css`.
- `api/`: plain TypeScript with no React imports. `ApiClient` is the typed wrapper around every endpoint (use the shared `api` instance it exports), `ApiError` is what it throws, and `types.ts` mirrors the server's response shapes by hand; the two workspaces share no code.

- `text/`: Swedish display names for API keywords.
- `auth/`: `Permissions`, the client's copy of the server's role rules.
- `menu/`: `Menu`, which splits the visible pages into main and other links.
- `charts/`: `ChartSpec`, which parses and checks the data of a `chart` block.
- `results/`: `TournamentForm`, what the tournament editor knows about a tournament (who won each match, cup or Monrad, unknown players).
- `library/`: `LibraryView`, which books are out, in or missing, and which loans should have been returned.
- `snow/`: `Snowfall`, the falling snow drawn on a canvas; `react/Snow.tsx` lays it over the pages where the town stands, the home page and every page the header links to, views such as Ranking's Diagram included (`App` adds it where `react/useTown.ts` says so), when the `snow_enabled` setting ("Visa snöfall" under Admin → Inställningar) is on. Every flake falls at nearly the same speed and drifts with a weak wind that now and then turns. It falls below the header, which has the app bar's z-index. `snow/SnowSurface` makes the pictures in page text, the footer and the silhouette (`data-snow`) solid: flakes do not show through them, and the silhouette catches every flake that reaches it; those slide slowly down slopes such as the castle's domes, and melt. The snow lying on the silhouette is drawn on a canvas of its own in `Footer`, so it moves with the silhouette when the page bounces at its end. Three seconds after the site is opened a shooting star, and then every 5 to 12 seconds at random a shooting star (two times of three) or a comet (`snow/Comet`), glides across the sky behind the page's content: it is drawn on a second canvas at z-index 0, below `main` and the footer, which `App` and `Footer` lift above it (`main` to z-index 1, the footer to just below the header, in front of the falling snow too). Visitors who ask their device for less motion get snow that stands still.
- `diagram/`: `DiagramPalette`, the twenty colours the rating diagram's lines are chosen from, one per player.
- `markdown/`: `MarkdownLayout`, which decides from a page's HTML whether it needs the wide column, `PictureRow`, which gives pictures side by side the same height, and `NewsSections`, which divides a news list into sections.

New non-React code goes in its own folder beside these, never in `react/`.

`react/session.tsx` provides one context with the current user, enabled login providers, settings and the list of visible pages. Call its `refresh()` after anything that changes them (login, logout, saving a page or settings).

On wide screens everything about the logged-in user is in one button at the right of the header, `react/AccountMenu.tsx` (the avatar, with the user's name beside it only on the widest screens, so the main menu stays on one line): Mitt konto, Ny sida and Administration for administrators (with the count of waiting applications) and Logga ut. Visitors who are not logged in see the link Logga in instead. Narrow screens keep all of it in the drawer.

Navigation comes in two groups. The `main_menu` setting lists the slugs of the most important pages, in order (the home page among them is the link Hem, to `/`, first by default); `react/Header.tsx` shows those in the header, which stays at the top as the page scrolls (sticky). All other visible pages are secondary, first those the `footer_menu` setting names, in order ("Övriga sidor" under Admin; the home page among them is a link to `/`, "Hem"), then the rest in alphabetical order: on wide screens the header shows them in rows of seven under the main menu, smaller and greyer beginning under its first link (without the home page, which the logo leads to), and on narrower screens (below 1200 px, where the full menu would not fit) the header's menu drawer lists both groups with a separator between them. A main menu page's views, Ranking's Lista, Diagram, Historik and Spelare and Poängjakten's Ställning and Historik (the pages in the directory named after it, listed in `VIEWS` in `menu/Menu.ts`, which also names the pages that belong to a view, such as the seasons Historik links to), stand in a row at the top of each of them (`react/PageView.tsx`, with `react/ChoiceRow.tsx`, as Arkiv's years), and the main menu keeps the page owning them marked. Pages the `hidden_pages` setting names ("Dolda i menyn" under Admin) are in neither group, nor are pages in sub directories: they are reached through links on other pages, and `react/PageView.tsx` gives each a link back to the top-level page its directory is named after, when there is one. The setting is edited as "Huvudmeny" under Admin.

Routes: `/` shows the page named by the `home_page` setting, `/p/*` shows a page, `/edit/*` and `/new` are the editor, `/admin` has seven tabs with their own addresses: `/admin/anvandare` (users), `/admin/ansokningar` (applications for membership), `/admin/turneringar` (tournaments, with the editor of one at `/admin/turneringar/<id>` or `ny`), `/admin/spelare` (players), `/admin/diagram` (which players the rating diagram shows and in which colours, with a preview: `react/DiagramAdmin.tsx`), `/admin/bibliotek` (the club's library: lending and returning books) and `/admin/installningar` (settings and the seasons of Poängjakten); `/admin` itself opens the applications when some are waiting, and the users otherwise. The `*` is the slug, with its slash for a page in a sub directory. `/konto` ("Mitt konto") is the user's own account page, with two tabs like Admin: `/konto/uppgifter` (`react/AccountDetails.tsx`) for their name and email address and `/konto/losenord` (`react/AccountPassword.tsx`) for their password (`PATCH /api/me`, `PUT /api/me/password`). A new email address needs the current password, and a user without one must create one first, so they cannot lock themselves out; root users' name and address come from `SUPER_USERS` and cannot be changed there. `/registrera` ("Bli medlem") is where visitors apply for membership.

### UI components and theme

The interface is built with MUI (`@mui/material`, icons from `@mui/icons-material`). Use MUI components for buttons, form fields, dialogs, tables, alerts and layout rather than hand-written HTML and CSS, and style them through the theme or the `sx` prop. Each view wraps its content in `react/Page.tsx`, which sets the column width: a narrow reading column, or a wide one for the admin pages and for pages with a table of five or more columns or a chart (`MarkdownLayout.wantsWideColumn`); the dense standings of Poängjakten keep the reading column, so Ställning and Historik start at the same place.

`react/theme.ts` holds the MUI theme. The site has one look: dark grey with light text, headings in a serif (Source Serif 4) and everything else in a sans (Source Sans 3), both bundled from `@fontsource`. Red is only an accent: the logo, the avatar, what removes something, and errors. Green (the palette's `success`) marks only a library book that can be borrowed. In page text a lighter green, as on the old site, marks a rise (`styles.css`: the `up` and `rise` classes). Primary buttons are light with dark text, and links are underlined text. Its `brand` object has the colours the MUI palette has no name for: the darker band of the header and footer, and the ground under the town on the home page. Take colours from the theme or `brand`, never literal values in components. There is no light mode and no choice of colour mode; `client/index.html` sets the same page background for the moment before the app has loaded.

The header (`react/Header.tsx`) shows the club's logo (`/images/ubgf-logo.png`) with the club's name beside it on two lines, taken from the `site_tagline` setting. The home page shows the latest news, which are written on the page Arkiv: the home page holds only a fenced block with the language `nyheter`, which `PageStore` replaces with the first section of Arkiv's news when it renders the page (and renders again when Arkiv changes); its edit button, "Redigera nyheter", therefore opens Arkiv. The `home_news_until` setting ("Nyheter på startsidan till och med" under Admin → Inställningar, a choice of Arkiv's years) makes it show the sections after the first too, down to that year, each under its heading (`PageStore`, which is given the setting and renders again when it changes); empty shows only the latest. After the news `PageStore` adds a link "Äldre nyheter →" (`older` on its paragraph) to Arkiv with the next section's year chosen (`?ar=2024`), when there is one. Older news is on the page Arkiv (`arkiv`, in the main menu after Bibliotek), one year at a time: its years stand in a row at the top of the page (`react/ChoiceRow.tsx`, wrapping onto more lines on a narrow screen), which stays just under the header as the page scrolls (the header sets `--header-height` for it), the current year first, and the address names the one chosen (`?ar=2024`); `markdown/NewsSections` finds and shows the sections, and `react/PageView.tsx` draws the row. The home page has no hero: `react/PageView.tsx` shows the home page with the class `home`, which sets its text in a column wider than the text pages' (62rem), so that the pictures of a piece of news, written in one paragraph, stand side by side under it, and `react/Footer.tsx` ends that page and every page the header links to (`react/useTown.ts`) with the silhouette of Uppsala (`/images/uppsala-silhouette.svg`); the page ends with the artwork's own ground below the hill. Other pages, such as those in sub directories and the admin pages, have no footer. The design was sketched in FigCraft before it was built.

`react/styles.css` only styles page text (the `.markdown` class; pages in the narrow column also get the class `text`, which gives them the home page's size of text): the rendered Markdown, which arrives as plain HTML and cannot be built from MUI components, and the same text inside the formatted editor. It takes its colours from the theme's CSS variables (`--mui-palette-*`). Besides ordinary text it styles what the results pages are built from: the marks before a name and the win-percentage blocks on Poängjakten, a limit row across a table, the "Visa"/"Dölj" toggle of a player's matches, tournament brackets, and panels side by side.

Images come from two places, and pages reference both with ordinary Markdown image syntax (or an `<img>` tag when a width is needed):

- The site's own artwork is in `client/public/` and is part of the client build (`/images/backgammon-board.svg`, `/images/uppsala-silhouette.svg`, `/images/ubgf-logo.png`, `/favicon.svg`).
- Images that administrators upload in the page editor (`react/ImageDialog.tsx`) go through `POST /api/images` into `ImageStore` and are served from `/media/<name>`, so they appear without a rebuild. The Vite dev server proxies `/media` to Express.

Uploads are restricted on purpose. `ImageStore` accepts PNG, JPEG, GIF and WebP only, recognised by the file's first bytes, never by its name or declared type; SVG is refused because it can carry scripts that would run on this origin. The server chooses the file name (`ImageStore.isValidName` is what keeps paths inside the images directory), never overwrites an existing file, and limits the size to `ImageStore.MAX_BYTES`. `/media` is served with `X-Content-Type-Options: nosniff`. Uploaded images are public whatever the visibility of the page that uses them.

### Charts

A fenced code block with the language `chart` holds a chart as JSON data, and the client draws it: `react/MarkdownContent.tsx` hides the block and renders `react/ChartBlock.tsx` (MUI X Charts) after it, in the page view and the editor preview alike. `charts/ChartSpec.ts` checks the data strictly. This is how pages get charts without scripts; `docs/charts.md` describes the format. In the same way a fenced block with the language `bibliotek` (it needs no content) shows the club's library: `react/LibraryCatalogue.tsx` reads `/api/library/catalogue`, which everyone may read and which never says who has borrowed a book. The page Bibliotek (`klubb-bibliotek`, in the main menu) uses it; the library is kept only on the site, under Admin → Bibliotek. A fenced block with the language `spelarprofil` holds the facts of a player profile, one `Label: value` per line (`Namn`, `Bild`, `Bildtext`, `Kallas vid brädet`, then any facts, such as `Född` or `E-post`); unlike the two above it is drawn by the server, `PlayerProfile` called from `MarkdownRenderer`, as the picture with the name and the facts beside it, leaving out lines without a value. The profiles under `spelarprofiler/` are written that way, with their merits and other text as ordinary Markdown after the block, and `MarkdownLayout` gives them the wide column.

### Page editor

`react/PageEditor.tsx` edits the page text in one of two modes, chosen with a switch and remembered in localStorage (`ubgf.editor`): a formatted editor, or the raw Markdown in a text field. Both edit the same `markdown` state, so switching keeps the text, and what is saved is always Markdown.

The formatted editor is `react/RichTextEditor.tsx`, a wrapper around MDXEditor (`@mdxeditor/editor`). It is loaded with `React.lazy`, because the library is large and only editors need it. Its interface texts are translated in `text/editorTexts.ts`. MDXEditor cannot show every text: raw HTML it does not know, or a fenced code block such as a chart, makes it report an error, and `PageEditor` then switches to the Markdown mode with a notice, so such pages stay editable. Keep that fallback when changing the editor.

The "Förhandsgranska" button still asks the server to render the text, since the server's sanitized HTML is what visitors get.

### Development vs production

In development the browser talks only to Vite (:5173), which proxies `/api` and `/auth` to Express. Express redirects page requests on :3000 to Vite (`DEV_CLIENT_URL`, default `http://localhost:5173`). `PUBLIC_URL` must therefore be the Vite origin, since OAuth callback URLs are built from it and the session cookie belongs to that origin. In production (`NODE_ENV=production`) Express serves `client/dist` itself, with a fallback to `index.html` for client-side routes, and `SESSION_SECRET` is required. An `https://` `PUBLIC_URL` turns on secure cookies and `trust proxy`.

`docs/deployment.md` describes a complete production setup. Keep it in step when a change affects how the site is installed, configured or run, such as a new environment variable, a new directory the server writes to, or a larger upload limit.

CSRF protection for the JSON API is the session cookie's `SameSite=Lax` attribute; there are no CSRF tokens.
