# Results: ranking, Poängjakten and tournaments

The ranking list, Poängjakten, its statistics, the rating diagram and the tournament pages are computed by the server from the club's tournaments. This replaces the club's earlier results program (Clojure, `uppsalabg`), which read the same data from a Dropbox folder, wrote HTML and uploaded it to the old site.

## The principle: everything is computed from the beginning

The only source is the files in the results directory. Nothing computed is stored and read back: a rebuild ("Räkna om allt") reads every player and every tournament, rates the matches one by one from each player's start rating, and writes every page again. The same files and the same date therefore always give the same pages, and a rebuild can be run at any time.

A rebuild runs when an administrator saves or removes a tournament, a player or a season, from the "Räkna om allt" button under Admin → Turneringar, and from `npm run results:rebuild`.

If the files hold an error (a match with a player who is not in the list, a match nobody won) nothing is written: the pages stay as they were, and the error is shown under "Att åtgärda". The administration checks a change by computing the results with it before storing it, so such errors normally only come from files changed by hand.

## The files

`content/results/` (`RESULTS_DIR`):

| file                           | holds                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `players.json`                 | The players: `name`, `alias`, `startRating`, `sbgf`, `profile`.                    |
| `tournaments/<year>/<id>.json` | One tournament: `name`, `poangjakt`, the rounds with their matches.                |
| `settings/seasons.json`        | The seasons of Poängjakten: year, term and the first and last date.                |
| `settings/diagram.json`        | Which players the rating diagram shows, in which colours, and from which year. Edited under Admin → Diagram. |
| `status.json`                  | What the last rebuild did. The only file that is not a source.                     |

A tournament's id is its file name, `yyyy-mm-dd-hhmm-name`. It carries the date and time, and the tournaments are rated in the order of their ids, so the time matters when two are played on one day. The types are in `server/src/resultsTypes.ts`.

A match names its players by name or alias; `Bye` is a missing opponent. In a cup the winners of a round are those who play in the next round, and the last round names the tournament's `winner`. A Monrad tournament lists each round's `winners` instead. `wo` marks a walk-over: a win in Poängjakten, but not rated.

On the live site every change to these files, and to the pages a rebuild writes, is committed and pushed to GitHub (`docs/deployment.md`). Change tournaments and players on the live site only: a rebuild rewrites many pages, so tournaments added both there and in a developer's clone almost always conflict, and the exchange then stops until someone has merged them by hand. Changes to these files that arrive from GitHub do not start a rebuild; commit the rebuilt pages with them, or press "Räkna om allt" on the site.

## The rules

- **Rating** is the FIBS formula (`RatingFormula`): a match of length L moves up to `4 * sqrt(L)` points. Ratings change after every match. A bye and a walk-over are not rated.
- **Active** players are those whose latest match is less than a year old. Only they are ranked, and only they are counted in Poängjakten, in every season. Who is active depends on today's date, so old seasons' tables lose players over time, exactly as with the earlier program.
- **Poängjakten** (`PointsRace`): 5 points to the winner of a tournament, 3 to the other finalist, 1 to everyone else, plus 1 for each match won. A bye is not a win. The standings are sorted by points, tournaments played, percentage won and short name. Four tournaments in early 2025 used another count (`testformat`).

## Keeping the numbers equal to the earlier program's

The arithmetic follows the earlier program step by step, including where it rounds to the nearest even digit and where it truncates. `server/test/results.test.ts` runs the real tournaments of 2020 to 2025 (copied to `server/test/fixtures/results`) and expects that program's own figures: every rating to the last decimal, the order of the ranking, and each season's standings. Do not change those expectations to make a test pass.

## The pages

`ResultsPages` writes ordinary pages, in the form the import of the old site gave them, so they need no markup beyond what `MarkdownRenderer` already allows:

| page                                                 | content                                                                |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `rankinglista`, `rankinglista/diagram`               | The ranking, and the rating diagram (it replaces the pages `diagram-1599` and `-1600`, which a rebuild removes). |
| `rankinglista/ratinghistorik`                        | Every rated match, a section per month, chosen by year and month, (it replaces `ovrigt/rankinghistorik`, which a rebuild removes).            |
| `rankinglista/spelare`                               | The players' start ratings and SBGF numbers.                           |
| `poangjakten`                                        | The current season, with the play-off line.                            |
| `pj-statistik/statistik-<varen                       | hosten>-<yy>`                                                          | Each season's standings.   |
| `turneringar/<year>-jaktindex-<var                   | host>`                                                                 | Each season's tournaments. |
| `turneringar/<year>-<id>`                            | One tournament.                                                        |
| `poangjakten/historik`                               | Each season's standings and its Thursday tournaments; only the rows of the seasons above are rewritten, older rows are kept. (It replaces `pj-statistik` and `ovrigt/jaktresultat`, which a rebuild removes.) |

A page whose text has not changed is not written. Pages for the years before 2020 came from the old site and are never touched. These pages must not be edited by hand, since a rebuild overwrites them.

## The rating diagram

The page Diagram (`rankinglista/diagram`) shows one diagram: each chosen player's rating week by week from the start year, in the wide column and taller than a chart's default, with a value on the y-axis every hundred points. Which players, in which order (the order of the legend) and in which colours is chosen by hand under Admin → Diagram (`react/DiagramAdmin.tsx`). The tab shows the diagram as it would be, computed by the server (`POST /api/results/diagram/preview`) from the settings not yet saved; "Spara och räkna om" stores `settings/diagram.json` and rebuilds the pages.

The colours are chosen from a palette of twenty that show on the dark background (`client/src/diagram/DiagramPalette.ts`), one per player; a player added gets the first colour nobody has. The file stores the colour as red, green and blue, so a colour outside the palette, written by hand, still works.

The earlier program drew two diagrams, under and over 1600, and a file from then holds two lists, `under1600` and `over1600`. `ResultsStore` reads such a file as one list, in that order, each player once, and saving writes the new form, `players`.

## SBGF

The club registers its matches with the Swedish federation, and `SbgfClient` reads them from `https://sbgf.se/_ubgf/` (public, no key).

The service has limits that shape the administration. It only searches one exact date at a time, by the date a tournament is registered on, and it answers with the tournaments of every club. So the panel under Admin → Turneringar asks for a number of days back (one request per day, at most 60 days), leaves out what is already stored, and proposes the rest: tournaments whose name starts with "UBGF" are the club's own and chosen from the start, and those starting with "UBGF torsdagsturnering" are proposed for Poängjakten. A stored tournament is recognised by its SBGF number (`sbgfId`), or, for those imported from the earlier program without one, by the same date and name.

Nothing is saved from that list. The chosen tournaments are reviewed one at a time in the editor, as drafts, because SBGF registers a walk-over as a bye and cannot tell a Monrad tournament from a cup: the administrator corrects those before saving. The editor proposes the time 18:30; when several tournaments were played on one day their times must be set by hand, since the tournaments are rated in the order of date and time.

## Not done yet

XG matches: the tournament files keep each match's XG file and performance ratings, and the history page shows the ratings, but the match files themselves are not uploaded or linked.
