import type { PageSource } from './PageFile.js';
import type { PageStore } from './PageStore.js';
import { PlayerList } from './PlayerList.js';
import type { RaceRow, SeasonStandings } from './PointsRace.js';
import type { RatedMatch } from './RatingCalculator.js';
import { RatingFormula } from './RatingFormula.js';
import type { RatingDiagram, Results, TournamentWithMatches } from './ResultsCalculator.js';
import type { Season } from './resultsTypes.js';
import { TournamentFile } from './TournamentFile.js';

/** The heading row of a Poängjakten table. */
const RACE_HEADINGS = [
  'Plats',
  'Namn',
  'Poäng',
  'T',
  'M',
  'V',
  '1:a',
  '2:a',
  'V/T',
  'P/T',
  '%',
  'Matcher',
];
/** The months' names, January first. */
const MONTHS = [
  'januari',
  'februari',
  'mars',
  'april',
  'maj',
  'juni',
  'juli',
  'augusti',
  'september',
  'oktober',
  'november',
  'december',
];

/** The players above this rank qualify for the Uppsala championship. */
const CHAMPIONSHIP_PLACES = 8;
/** The rating diagram is taller than a chart's default, for its many lines. */
const DIAGRAM_HEIGHT = 600;
/** The values on its y-axis: every hundred rating points. */
const DIAGRAM_STEP = 100;
/** The players above this rank go straight to the quarter-final of the play-off. */
const SEEDED_PLACES = 4;
/**
 * In the rows of a player's matches the opponent spans three columns (T, M and V), so
 * that a long name does not widen T, and empty cells carry the rows on to Matcher.
 */
const OPPONENT_SPAN = 3;
const MATCH_FILL = '<td></td>'.repeat(3);
/** The players above this rank reach the play-off of Poängjakten. */
const PLAYOFF_PLACES = 12;

/**
 * Writes the results as pages: the ranking list, its history and diagrams,
 * Poängjakten with the statistics of every season, and one page per
 * tournament. The pages are ordinary pages in the form the import of the old
 * site gave them, so they use only markup `MarkdownRenderer` already allows.
 *
 * Every page is written from the results alone, never from what the page held
 * before, and a page whose text has not changed is left untouched.
 */
export class ResultsPages {
  /** The slug of each player's profile page, for those who have one. */
  private profiles = new Map<string, string>();

  constructor(private readonly pages: PageStore) {}

  /** Writes every page. Returns the slugs of the pages that changed. */
  async write(results: Results): Promise<string[]> {
    await this.findProfiles(results.players);
    const written: string[] = [];
    const save = async (slug: string, title: string, markdown: string): Promise<void> => {
      if (await this.save(slug, { title, visibility: 'public', markdown })) written.push(slug);
    };

    await save('rankinglista', 'Ranking', this.ranking(results));
    await save('rankinglista/ratinghistorik', 'Historik', this.history(results));
    await save('rankinglista/spelare', 'Spelare', this.startRatings(results));
    await save('rankinglista/diagram', 'Diagram', ResultsPages.diagrams(results));
    // The two diagrams once had a page each; the page above replaces them.
    // The rating history moved under the ranking list, beside the diagram, and the
    // statistics and results of Poängjakten under it, as its views.
    for (const slug of [
      'rankinglista/diagram-1599',
      'rankinglista/diagram-1600',
      'ovrigt/rankinghistorik',
      'pj-statistik',
      'ovrigt/jaktresultat',
      'poangjakten/resultat',
    ]) {
      if (await this.pages.delete(slug)) written.push(slug);
    }

    const current = results.seasons[0];
    if (current) await save('poangjakten', 'Poängjakten', this.pointsRace(current));
    const played = results.seasons.filter((standings) => standings.tournaments.length > 0);
    for (const standings of played) {
      const { season } = standings;
      const name = `Poängjakten ${ResultsPages.seasonName(season)}`;
      await save(
        ResultsPages.statisticsSlug(season),
        `${name} - per ${standings.date}`,
        this.statistics(standings, `${name}${ResultsPages.asOf(standings.date)}`),
      );
      await save(
        ResultsPages.seasonIndexSlug(season),
        `Poängjakten ${ResultsPages.seasonName(season)}`,
        ResultsPages.seasonIndex(standings, results.players),
      );
    }
    // Each season leads to its standings, and "resultat" to its Thursday tournaments.
    await this.saveYearTable(
      'poangjakten/historik',
      'Historik',
      // No heading or text: the choices of year and term say what the page is.
      '',
      played.map(({ season }) => season),
      (season) =>
        `[${ResultsPages.seasonShortName(season)}](/p/${ResultsPages.statisticsSlug(season)}) · ` +
        `[resultat](/p/${ResultsPages.seasonIndexSlug(season)})`,
      written,
    );

    for (const tournament of results.tournaments) {
      await save(
        TournamentFile.slug(tournament.id),
        `${tournament.name}, ${tournament.date}`,
        this.tournament(tournament, results.players),
      );
    }
    return written;
  }

  // --- the ranking --------------------------------------------------------------

  private ranking(results: Results): string {
    const rows: string[] = [];
    for (const row of results.ranking) {
      // The old site's arrows, after the rank: up for a better place, down for a worse.
      const arrow =
        row.rankChange < 0
          ? '<span class="rise">➚</span>'
          : row.rankChange > 0
            ? '<span class="fall">➘</span>'
            : '';
      // A change too small to show with one decimal is left out.
      const amount = ResultsPages.number(Math.abs(row.change), 1);
      const change =
        amount === '0'
          ? ''
          : `<span class="${row.change < 0 ? 'down' : 'up'}">${row.change < 0 ? '−' : '+'}${amount}</span>`;
      rows.push(
        `<tr><td align="center">${row.rank}${arrow}</td><td>${this.playerHtml(row.name, row.name)}</td>` +
          `<td align="center"><strong>${Math.floor(row.rating)}</strong></td><td align="center">${change}</td></tr>`,
      );
      if (row.rank === CHAMPIONSHIP_PLACES && results.ranking.length > CHAMPIONSHIP_PLACES) {
        rows.push(
          '<tr class="limit"><td colspan="4">Gräns för deltagande i Uppsalamästerskapen</td></tr>',
        );
      }
    }
    return [
      `## Uppsalarankingen${ResultsPages.asOf(results.lastTournamentDate)}`,
      '',
      '<table>',
      '<thead>',
      '<tr><th align="center">Placering</th><th>Namn</th><th align="center">Rating</th><th align="center">Förändring</th></tr>',
      '</thead>',
      '<tbody>',
      ...rows,
      '</tbody>',
      '</table>',
    ].join('\n');
  }

  /**
   * Every rated match, the latest tournament first, a section per month (`<div class="sections">`,
   * headed such as "December 2026"): the page shows one month at a time, chosen by year and month.
   */
  private history(results: Results): string {
    const lines = [
      `## Rankinghistorik UBGF${ResultsPages.asOf(results.lastTournamentDate)}`,
      '',
      'Efter namnet visas den nya rankingen, därefter hur mycket rankingen ändrats (+ om vinst, - om förlust) ' +
        'och sedan en procentsiffra som visar hur många procent av matcherna man måste vinna mot sin motståndare ' +
        'för att bibehålla rankingskillnaden. Om matchen har filmats följer även en länk till den streamade matchen ' +
        'på Youtube. Om matchen har analyserats med [eXtreme Gammon](http://www.extremegammon.com/) följer ' +
        'spelarnas PR (Performance Rating, lägre = bättre), vinnarens först.',
      '',
      '<div class="sections">',
    ];
    let month: string | undefined;
    for (const tournament of results.tournaments) {
      const name = `<a href="/p/${TournamentFile.slug(tournament.id)}">${ResultsPages.escape(tournament.name)}</a>`;
      // The first match of a tournament after another in the same month has a little space above it.
      let first = true;
      for (const match of tournament.matches) {
        if (!match.rated) continue;
        const next = first && tournament.date.slice(0, 7) === month;
        first = false;
        if (tournament.date.slice(0, 7) !== month) {
          if (month) lines.push('</tbody>', '</table>');
          month = tournament.date.slice(0, 7);
          lines.push(
            '',
            `### ${ResultsPages.monthName(month)}`,
            '',
            '<table>',
            '<thead>',
            '<tr><th>Datum</th><th>Turnering</th><th align="center">Omgång</th><th align="center">Längd</th><th>Vinnare</th><th>Förlorare</th></tr>',
            '</thead>',
            '<tbody>',
          );
        }
        lines.push(
          `<tr${next ? ' class="next"' : ''}><td>${tournament.date}</td><td>${name}</td><td align="center">${match.round}</td>` +
            `<td align="center">${match.length}</td><td>${this.historyCell(match, true)}</td><td>${this.historyCell(match, false)}</td></tr>`,
        );
      }
    }
    if (month) lines.push('</tbody>', '</table>');
    lines.push('', '</div>');
    return lines.join('\n');
  }

  /** A month (`2026-12`) as a heading: "December 2026". */
  private static monthName(month: string): string {
    const name = MONTHS[Number(month.slice(5, 7)) - 1]!;
    return `${name[0]!.toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
  }

  /** The ratings everyone started from, each player by the short name the history uses. */
  private startRatings(results: Results): string {
    const lines = [
      '## Spelare',
      '',
      'Spelarnas ranking per 2019-12-31, eller 1500 om de tillkommit senare:',
      '',
      '| **Kortnamn** | **Namn** | **Ranking** | **SBGF** |',
      '| --- | --- | :---: | --- |',
    ];
    const players = [...results.players.players]
      .map((player) => ({ player, short: player.alias ?? player.name }))
      .sort((a, b) => (a.short < b.short ? -1 : a.short > b.short ? 1 : 0));
    for (const { player, short } of players) {
      lines.push(
        `| ${ResultsPages.escapeMarkdown(short)} | ${this.playerLink(player.name, player.name)} | ${Math.trunc(player.startRating)} | ${player.sbgf === undefined ? '\\-' : ResultsPages.sbgfPlayer(player.sbgf)} |`,
      );
    }
    return lines.join('\n');
  }

  private historyCell(match: RatedMatch, winner: boolean): string {
    const player = winner ? match.winner : match.loser;
    const percent = winner ? match.winningPercent : 100 - match.winningPercent;
    const parts = [
      `${this.playerHtml(player.name, player.alias)} ${ResultsPages.number(player.newRating ?? 0, 2)}`,
      `<span class="${winner ? 'up' : 'down'}">${winner ? '+' : '-'}${ResultsPages.number(match.adjustment, 2)}</span>`,
      `(${ResultsPages.number(percent, 0)}%)`,
    ];
    if (winner && match.xg && match.xg.winnerPr !== undefined && match.xg.loserPr !== undefined) {
      parts.push(
        `PR ${ResultsPages.plain(match.xg.winnerPr)} vs ${ResultsPages.plain(match.xg.loserPr)}`,
      );
    }
    if (!winner && match.stream)
      parts.push(
        `<a href="${ResultsPages.escape(match.stream.replace(/\s/g, encodeURIComponent))}">Stream</a>`,
      );
    return parts.join(' ');
  }

  /** The rating diagram: every chosen player in one chart. */
  private static diagrams(results: Results): string {
    return [
      '## Ratingdiagram',
      '',
      'Rankingutveckling (peka på kurvorna för att se värdena)',
      '',
      ResultsPages.diagram(results.diagram),
    ].join('\n');
  }

  private static diagram(diagram: RatingDiagram): string {
    const hex = (color: number[]): string =>
      `#${color.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    const series = diagram.players.map(
      (player) =>
        `    ${JSON.stringify({
          label: player.name,
          color: hex(player.color),
          data: player.ratings.map((rating) =>
            rating === null ? null : RatingFormula.rint(rating),
          ),
        })}`,
    );
    return [
      '```chart',
      '{',
      '  "type": "line",',
      `  "height": ${DIAGRAM_HEIGHT},`,
      `  "yStep": ${DIAGRAM_STEP},`,
      `  "labels": ${JSON.stringify(diagram.periods)},`,
      '  "series": [',
      series.join(',\n'),
      '  ]',
      '}',
      '```',
    ].join('\n');
  }

  // --- Poängjakten --------------------------------------------------------------

  /** The current season, with the line that marks who reaches the play-off. */
  private pointsRace(standings: SeasonStandings): string {
    const heading = `## Poängjakten ${ResultsPages.seasonName(standings.season)}${ResultsPages.asOf(standings.date)}`;
    return [
      heading,
      '',
      this.raceTable(standings.rows, true),
      '',
      ResultsPages.raceExplanation(standings),
    ].join('\n');
  }

  private statistics(standings: SeasonStandings, heading: string): string {
    return [
      `## ${heading}`,
      '',
      this.raceTable(standings.rows, false),
      '',
      ResultsPages.raceExplanation(standings),
    ].join('\n');
  }

  /**
   * The standings as an HTML table, one `<tbody>` per player: their row, and
   * below it their matches, which the Matcher column opens. The first four are
   * marked `green` and the rest of the play-off places `yellow`; a band after
   * the fourth place and after the last play-off place says what they mean.
   */
  private raceTable(rows: RaceRow[], withPlayoffLine: boolean): string {
    // Players tied with the last play-off place still qualify (and play off for it).
    const tied =
      rows.length > PLAYOFF_PLACES &&
      rows[PLAYOFF_PLACES - 1]!.points === rows[PLAYOFF_PLACES]!.points;
    let limit = PLAYOFF_PLACES;
    for (let i = rows.length - 1; i >= PLAYOFF_PLACES - 1; i--) {
      if (rows.length > PLAYOFF_PLACES && rows[i]!.points !== rows[PLAYOFF_PLACES - 1]!.points) {
        limit = i;
      }
    }

    const lines = [
      '<table>',
      '<thead>',
      `<tr>${RACE_HEADINGS.map((h) => `<th>${h}</th>`).join('')}</tr>`,
      '</thead>',
    ];
    let mark: string | undefined = 'green';
    let previousPoints = 0;
    rows.forEach((row, index) => {
      const rank = index + 1;
      const cells = [
        `<td>${row.points === previousPoints ? '' : rank}</td>`,
        `<td${mark ? ` class="${mark}"` : ''}>${this.playerHtml(row.name, row.alias)}</td>`,
        `<td><strong>${row.points}</strong></td>`,
        `<td>${row.tournaments}</td>`,
        `<td>${row.played}</td>`,
        `<td>${row.wins}</td>`,
        `<td>${row.firsts}</td>`,
        `<td>${row.seconds}</td>`,
        `<td>${ResultsPages.number(row.winsPerTournament, 1)}</td>`,
        `<td>${ResultsPages.number(row.pointsPerTournament, 1)}</td>`,
        `<td class="${ResultsPages.percentClass(row.winningPercent)}">${ResultsPages.number(row.winningPercent, 0)}%</td>`,
        '<td><details><summary>Matcher</summary></details></td>',
      ];
      previousPoints = row.points;
      lines.push('<tbody>', `<tr>${cells.join('')}</tr>`);
      lines.push(
        `<tr><td></td><th>Datum</th><th>Rond</th><th colspan="${OPPONENT_SPAN}">Motståndare</th><th>Poäng</th><th>Vinst</th><th>Final</th>${MATCH_FILL}</tr>`,
      );
      let shaded = false;
      let date = '';
      for (const match of row.matches) {
        if (match.date !== date) {
          date = match.date;
          shaded = !shaded;
        }
        const final = match.final && !match.testformat;
        lines.push(
          `<tr${shaded ? ' class="shaded"' : ''}><td></td><td>${match.date}</td><td>${match.round}</td>` +
            `<td colspan="${OPPONENT_SPAN}">${ResultsPages.escape(match.opponent)}</td><td>${match.points}</td>` +
            `<td>${match.won ? '<strong>Vinst</strong>' : ''}</td>` +
            `<td>${final ? '<strong>Final</strong>' : ''}</td>${MATCH_FILL}</tr>`,
        );
      }
      lines.push('</tbody>');

      if (rank === SEEDED_PLACES) mark = 'yellow';
      else if (tied && rank === PLAYOFF_PLACES - 1) mark = undefined;
      else if (rank === limit) mark = undefined;
      if (withPlayoffLine && rank === SEEDED_PLACES && rows.length > SEEDED_PLACES) {
        lines.push(
          ResultsPages.raceLimit('Plats 1–4 går direkt till kvartsfinal i Poängjaktsslutspelet'),
        );
      }
      if (withPlayoffLine && rank === limit && rank < rows.length) {
        lines.push(
          ResultsPages.raceLimit(
            `Gräns för deltagande i Poängjaktsslutspelet${
              tied ? ', där spelare på delad 12:e plats gör upp om sista slutspelsplatsen' : ''
            }`,
          ),
        );
      }
    });
    lines.push('</table>');
    return lines.join('\n');
  }

  /**
   * A line across the standings: a band over the whole width of the table.
   */
  private static raceLimit(text: string): string {
    return `<tbody>\n<tr class="limit"><td colspan="${RACE_HEADINGS.length}">${text}</td></tr>\n</tbody>`;
  }

  /** What the columns mean and how the points are counted, as two panels. */
  private static raceExplanation(standings: SeasonStandings): string {
    const row = (...cells: string[]): string =>
      `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
    const total = standings.tournaments.length;
    return [
      '<div class="panels">',
      '<div class="panel">',
      '<h3>Förklaring</h3>',
      '<table>',
      row('T', `Spelade torsdagsturneringar, av totalt ${total}`, '2:a', 'Antal andraplatser'),
      row('M', 'Antal spelade matcher', '%', 'Vinstprocent'),
      row('V', 'Antal vunna matcher', 'V/T', 'Vinster per turnering'),
      row('1:a', 'Antal turneringsvinster', 'P/T', 'Poäng per turnering'),
      '</table>',
      '</div>',
      '<div class="panel">',
      '<h3>Poängberäkning</h3>',
      '<table>',
      row('5 p', 'Vinnaren får 5 poäng'),
      row('3 p', 'Tvåan får 3 poäng'),
      row('1 p', 'Övriga placeringar får 1 poäng'),
      '</table>',
      '<p>Dessutom får alla +1 poäng per vunnen match</p>',
      '</div>',
      '</div>',
    ].join('\n');
  }

  /** The tournaments of a season, the latest first, each linking to its page. */
  private static seasonIndex(standings: SeasonStandings, players: PlayerList): string {
    const name = ResultsPages.seasonName(standings.season);
    const lines = [
      `## Poängjakten ${name}`,
      '',
      '| Datum | Turnering | Spelare | Segrare |',
      // The number of players centred under its heading.
      '| --- | --- | :---: | --- |',
    ];
    for (const tournament of [...standings.tournaments].reverse()) {
      const count = tournament.participants.filter((p) => p.name !== PlayerList.BYE).length;
      const winner = tournament.rounds.at(-1)?.winner;
      lines.push(
        // The name leads to the tournament's page, which links to SBGF's results for the day.
        `| ${tournament.date} | [${ResultsPages.escapeMarkdown(tournament.name)}](/p/${TournamentFile.slug(tournament.id)}) | ${count} | ${
          winner ? `${ResultsPages.escapeMarkdown(winner)} (${players.sbgf(winner)})` : '–'
        } |`,
      );
    }
    return lines.join('\n');
  }

  /**
   * A page with a table of years, each with a link for the spring and the
   * autumn season. The rows of the seasons given are written anew; the other
   * rows of the existing page (the years before these results) are kept.
   */
  private async saveYearTable(
    slug: string,
    title: string,
    intro: string,
    seasons: Season[],
    cell: (season: Season) => string,
    written: string[],
  ): Promise<void> {
    const existing = await this.pages.get(slug);
    // The table in a `seasons` div, which the client shows as a choice of year and term.
    const source =
      existing?.markdown ??
      `${intro}\n\n<div class="seasons">\n\n| År | Våren | Hösten |\n| --- | --- | --- |\n\n</div>`;
    const rows = new Map<number, string>();
    const before: string[] = [];
    const after: string[] = [];
    let inTable = false;
    for (const line of source.split('\n')) {
      const year = /^\|\s*(\d{4})\s*\|/.exec(line);
      if (year) {
        rows.set(Number(year[1]), line);
        inTable = true;
      } else (inTable ? after : before).push(line);
    }
    const link = (season: Season | undefined): string => (season ? cell(season) : '–');
    for (const year of new Set(seasons.map((season) => season.year))) {
      const of = (term: Season['term']): Season | undefined =>
        seasons.find((season) => season.year === year && season.term === term);
      rows.set(year, `| ${year} | ${link(of('var'))} | ${link(of('host'))} |`);
    }
    const table = [...rows].sort(([a], [b]) => b - a).map(([, line]) => line);
    const markdown = [...before, ...table, ...after].join('\n').trimEnd();
    if (
      await this.save(slug, { title: existing?.title ?? title, visibility: 'public', markdown })
    ) {
      written.push(slug);
    }
  }

  // --- one tournament -------------------------------------------------------------

  /** The rounds side by side, each with its matches, and the winner last. */
  private tournament(tournament: TournamentWithMatches, players: PlayerList): string {
    const count = tournament.participants.filter((p) => p.name !== PlayerList.BYE).length;
    const rounds = tournament.rounds.map((round) => {
      const left = tournament.rounds.length - round.round;
      const heading = `${left === 1 ? 'Semifinal' : left === 0 ? 'Final' : `Omgång ${round.round}`} till ${round.length}`;
      const matches = round.matches.map((match) => {
        const woWinner = match.wo
          ? [match.player1, match.player2].find((name) => round.winners.has(name))
          : undefined;
        const line = (name: string): string => {
          // Only the first round links to the profiles, as on the old site.
          const shown = round.round === 1 ? this.playerHtml(name, name) : ResultsPages.escape(name);
          const text = `${shown}${name === woWinner ? ' - w.o' : ''} (${players.sbgf(name)})`;
          // The winner of the match in bold, when the round says who won.
          const opponent = name === match.player1 ? match.player2 : match.player1;
          return round.winners.has(name) && !round.winners.has(opponent)
            ? `<strong>${text}</strong>`
            : text;
        };
        return `<p class="bracket-match">${line(match.player1)}<br>${line(match.player2)}</p>`;
      });
      return [
        '<div class="bracket-round">',
        `<p class="bracket-heading">${heading}</p>`,
        ...matches,
        '</div>',
      ];
    });
    const winner = tournament.rounds.at(-1)?.winner;
    return [
      `## ${ResultsPages.escapeHeading(`${tournament.name}, ${tournament.date}`)}`,
      '',
      `${count} spelare · ${ResultsPages.sbgfLink(tournament.date, 'Resultat hos SBGF')}`,
      '',
      '<div class="bracket">',
      ...rounds.flat(),
      '<div class="bracket-round">',
      '<p class="bracket-heading">Segrare</p>',
      `<p class="bracket-champion">${winner ? `${ResultsPages.escape(winner)} (${players.sbgf(winner)})` : '- (0)'}</p>`,
      '</div>',
      '</div>',
    ].join('\n');
  }

  // --- helpers ------------------------------------------------------------------

  /** Saves a page if its text differs from what is there. Returns whether it was written. */
  private async save(slug: string, source: PageSource): Promise<boolean> {
    const existing = await this.pages.get(slug);
    if (
      existing &&
      existing.markdown.trimEnd() === source.markdown.trimEnd() &&
      existing.title === source.title &&
      existing.visibility === source.visibility &&
      !existing.redirect
    ) {
      return false;
    }
    await this.pages.save(slug, { ...source, markdown: `${source.markdown.trimEnd()}\n` });
    return true;
  }

  private async findProfiles(players: PlayerList): Promise<void> {
    this.profiles = new Map();
    for (const player of players.players) {
      const slug = players.profileSlug(player.name);
      if (slug && (await this.pages.get(slug))) this.profiles.set(player.name, slug);
    }
  }

  /** `text` as Markdown, linked to the player's profile when they have one. */
  private playerLink(name: string, text: string): string {
    const slug = this.profiles.get(name);
    const escaped = ResultsPages.escapeMarkdown(text);
    return slug ? `[${escaped}](/p/${slug})` : escaped;
  }

  /** `text` as HTML, linked to the player's profile when they have one. */
  private playerHtml(name: string, text: string): string {
    const slug = this.profiles.get(name);
    const escaped = ResultsPages.escape(text);
    return slug ? `<a href="/p/${slug}">${escaped}</a>` : escaped;
  }

  /** The date a page's figures are from, written small after its heading. */
  private static asOf(date: string | undefined): string {
    return date ? ` <span class="muted">per ${date}</span>` : '';
  }

  static seasonName(season: Season): string {
    return `${season.term === 'var' ? 'våren' : 'hösten'} ${season.year}`;
  }

  static seasonShortName(season: Season): string {
    return `${season.term === 'var' ? 'Våren' : 'Hösten'} ${String(season.year).slice(2)}`;
  }

  private static statisticsSlug(season: Season): string {
    return `pj-statistik/statistik-${season.term === 'var' ? 'varen' : 'hosten'}-${String(season.year).slice(2)}`;
  }

  /**
   * SBGF's results for a date (`yyyy-mm-dd`): their calendar opened on that day,
   * where the day is clicked to show its matches. SBGF has no page of its own for
   * one tournament, only the data its service gives.
   */
  private static sbgfResults(date: string): string {
    return `https://sbgf.se/indexSbgf.php?func=results&date=${date}`;
  }

  /** A link to SBGF's results for a date, opening in a new tab, with `html` as its text. */
  private static sbgfLink(date: string, html: string): string {
    return `<a href="${ResultsPages.sbgfResults(date)}" target="_blank" rel="noopener noreferrer">${html}</a>`;
  }

  /** The player's number, a link to their page at SBGF (its `pid` is the number), opening in a new tab. */
  private static sbgfPlayer(sbgf: number): string {
    return `<a href="https://sbgf.se/indexSbgf.php?func=player&pid=${sbgf}" target="_blank" rel="noopener noreferrer">${sbgf}</a>`;
  }

  private static seasonIndexSlug(season: Season): string {
    return `turneringar/${season.year}-jaktindex-${season.term}`;
  }

  private static percentClass(percent: number): string {
    return `percent${Math.min(80, Math.max(0, Math.floor(percent / 10) * 10))}`;
  }

  /**
   * A number with at most `digits` decimals, written the Swedish way with a
   * comma. A tie is rounded to the even digit and trailing zeros are dropped.
   */
  static number(value: number, digits: number): string {
    const factor = 10 ** digits;
    const scaled = value * factor;
    const tie = Math.abs(scaled - Math.trunc(scaled)) === 0.5;
    const text = tie
      ? (RatingFormula.rint(scaled) / factor).toFixed(digits)
      : value.toFixed(digits);
    return (digits > 0 ? text.replace(/\.?0+$/, '') : text).replace('.', ',');
  }

  private static plain(value: number): string {
    return String(value).replace('.', ',');
  }

  private static escape(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Text for a Markdown heading: a `#` or `*` in a name must not become formatting. */
  private static escapeHeading(text: string): string {
    return text.replace(/([\\`*_[\]#<>])/g, '\\$1');
  }

  /** Text inside a line of Markdown or a table cell, where a `#` is harmless but a `|` is not. */
  private static escapeMarkdown(text: string): string {
    return text.replace(/([\\`*_[\]<>|])/g, '\\$1');
  }
}
