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
  'Ranking',
  'Namn',
  'Poäng',
  'T',
  'M',
  'V',
  '1:a',
  '2:a',
  '%',
  'V/T',
  'P/T',
  'Matcher',
];
/** The players above this rank qualify for the Uppsala championship. */
const CHAMPIONSHIP_PLACES = 8;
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

    await save('rankinglista', 'Rankinglista', this.ranking(results));
    await save('ovrigt/rankinghistorik', 'Rankinghistorik', this.history(results));
    for (const [slug, title, diagram] of [
      [
        'rankinglista/diagram-1599',
        'Spelare under 1600 i ranking (Uppsala)',
        results.diagramUnder1600,
      ],
      [
        'rankinglista/diagram-1600',
        'Spelare över 1600 i ranking (Uppsala)',
        results.diagramOver1600,
      ],
    ] as const) {
      await save(slug, title, ResultsPages.diagram(title, diagram));
    }

    const current = results.seasons[0];
    if (current) await save('poangjakten', 'Poängjakten', this.pointsRace(current));
    const played = results.seasons.filter((standings) => standings.tournaments.length > 0);
    for (const standings of played) {
      const { season } = standings;
      const title = `Statistik från poängjakten ${ResultsPages.seasonName(season)} - per ${standings.date}`;
      await save(ResultsPages.statisticsSlug(season), title, this.statistics(standings, title));
      await save(
        ResultsPages.seasonIndexSlug(season),
        `Poängjakten ${ResultsPages.seasonName(season)}`,
        ResultsPages.seasonIndex(standings, results.players),
      );
    }
    await this.saveYearTable(
      'pj-statistik',
      'PJ-statistik',
      '## Poängjaktens statistik\n\nStatistik från poängjakten, säsong för säsong.',
      played.map(({ season }) => season),
      (season) => ResultsPages.statisticsSlug(season),
      written,
    );
    await this.saveYearTable(
      'ovrigt/jaktresultat',
      'Resultat från poängjakten',
      '## Resultat från poängjakten\n\nResultaten från torsdagsturneringarna, termin för termin.',
      played.map(({ season }) => season),
      (season) => ResultsPages.seasonIndexSlug(season),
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
    const lines = [
      `## Uppsalarankingen${results.lastTournamentDate ? ` (per ${results.lastTournamentDate})` : ''}`,
      '',
      '[Ratinghistorik](/p/ovrigt/rankinghistorik)',
      '',
      '[Diagram < 1600](/p/rankinglista/diagram-1599)',
      '',
      '[Diagram >= 1600](/p/rankinglista/diagram-1600)',
      '',
      '| **Placering** | **Namn** | **Rating** |',
      '| --- | --- | --- |',
    ];
    for (const row of results.ranking) {
      const arrow =
        row.rankChange < 0
          ? ' <span class="up">➚</span>'
          : row.rankChange > 0
            ? ' <span class="down">➘</span>'
            : '';
      // A change too small to show with one decimal is left out.
      const amount = ResultsPages.number(Math.abs(row.change), 1);
      const change =
        amount === '0'
          ? ''
          : ` <span class="${row.change < 0 ? 'down' : 'up'}">${row.change < 0 ? '-' : '+'}${amount}</span>`;
      lines.push(
        `| ${row.rank}${arrow} | ${this.playerLink(row.name, row.name)} | ${Math.floor(row.rating)}${change} |`,
      );
      if (row.rank === CHAMPIONSHIP_PLACES && results.ranking.length > CHAMPIONSHIP_PLACES) {
        lines.push(
          '',
          'Gräns för deltagande i Uppsalamästerskapen.',
          '',
          '| | | |',
          '| --- | --- | --- |',
        );
      }
    }
    return lines.join('\n');
  }

  /** Every rated match, the latest tournament first, and the ratings everyone started from. */
  private history(results: Results): string {
    const lines = [
      `## Rankinghistorik UBGF${results.lastTournamentDate ? ` (per ${results.lastTournamentDate})` : ''}`,
      '',
      'Efter namnet visas den nya rankingen, därefter hur mycket rankingen ändrats (+ om vinst, - om förlust) ' +
        'och sedan en procentsiffra som visar hur många procent av matcherna man måste vinna mot sin motståndare ' +
        'för att bibehålla rankingskillnaden. Om matchen har filmats följer även en länk till den streamade matchen ' +
        'på Youtube. Om matchen har analyserats med [eXtreme Gammon](http://www.extremegammon.com/) följer ' +
        'spelarnas PR (Performance Rating, lägre = bättre), vinnarens först.',
      '',
      '| **Datum** | **Turnering** | **Omgång** | **Längd** | **Vinnare** | **Förlorare** |',
      '| --- | --- | --- | --- | --- | --- |',
    ];
    for (const tournament of results.tournaments) {
      const name = `[${ResultsPages.escapeMarkdown(tournament.name)}](/p/${TournamentFile.slug(tournament.id)})`;
      for (const match of tournament.matches) {
        if (!match.rated) continue;
        lines.push(
          `| ${tournament.date} | ${name} | ${match.round} | ${match.length} | ${this.historyCell(match, true)} | ${this.historyCell(match, false)} |`,
        );
      }
    }
    lines.push(
      '',
      'Spelarnas ranking per 2019-12-31, eller 1500 om de tillkommit senare:',
      '',
      '| **Kortnamn** | **Namn** | **Ranking** | **SBGF** |',
      '| --- | --- | --- | --- |',
    );
    const players = [...results.players.players]
      .map((player) => ({ player, short: player.alias ?? player.name }))
      .sort((a, b) => (a.short < b.short ? -1 : a.short > b.short ? 1 : 0));
    for (const { player, short } of players) {
      lines.push(
        `| ${ResultsPages.escapeMarkdown(short)} | ${this.playerLink(player.name, player.name)} | ${Math.trunc(player.startRating)} | ${player.sbgf ?? '\\-'} |`,
      );
    }
    return lines.join('\n');
  }

  private historyCell(match: RatedMatch, winner: boolean): string {
    const player = winner ? match.winner : match.loser;
    const percent = winner ? match.winningPercent : 100 - match.winningPercent;
    const parts = [
      `${this.playerLink(player.name, player.alias)} ${ResultsPages.number(player.newRating ?? 0, 2)}`,
      `<span class="${winner ? 'up' : 'down'}">${winner ? '+' : '-'}${ResultsPages.number(match.adjustment, 2)}</span>`,
      `(${ResultsPages.number(percent, 0)}%)`,
    ];
    if (winner && match.xg && match.xg.winnerPr !== undefined && match.xg.loserPr !== undefined) {
      parts.push(
        `PR ${ResultsPages.plain(match.xg.winnerPr)} vs ${ResultsPages.plain(match.xg.loserPr)}`,
      );
    }
    if (!winner && match.stream)
      parts.push(`[Stream](${match.stream.replace(/[()\s]/g, encodeURIComponent)})`);
    return parts.join(' ');
  }

  private static diagram(title: string, diagram: RatingDiagram): string {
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
      `## ${title}`,
      '',
      'Rating per vecka (år-vecka). Peka på diagrammet för att se värdena.',
      '',
      '```chart',
      '{',
      '  "type": "line",',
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
    const heading = `## Poängjakten ${ResultsPages.seasonName(standings.season)}${standings.date ? ` - per ${standings.date}` : ''}`;
    return [
      heading,
      '',
      'För detaljer kring format och krav för deltagande i torsdagsturneringarna/poängjakten, [klicka på länken Turneringar](/p/turneringar)',
      '',
      'För grundläggande regler om hur backgammon spelas, se avsnittet om [Grundläggande backgammonregler](/p/regler).',
      '',
      '[Här kan ni se resultaten från de enskilda torsdagsturneringarna.](/p/ovrigt/jaktresultat)',
      '',
      this.raceTable(standings.rows, true),
      '',
      ResultsPages.raceExplanation(standings),
    ].join('\n');
  }

  private statistics(standings: SeasonStandings, title: string): string {
    return [
      `## ${title}`,
      '',
      this.raceTable(standings.rows, false),
      '',
      ResultsPages.raceExplanation(standings),
    ].join('\n');
  }

  /**
   * The standings as an HTML table, one `<tbody>` per player: their row, and
   * below it their matches, which the Matcher column opens. The first four are
   * green and the rest of the play-off places yellow.
   */
  private raceTable(rows: RaceRow[], withPlayoffLine: boolean): string {
    const head = [
      '<table>',
      '<thead>',
      `<tr>${RACE_HEADINGS.map((h) => `<th>${h}</th>`).join('')}</tr>`,
      '</thead>',
    ];
    // Players tied with the last play-off place still qualify (and play off for it).
    const tied =
      rows.length > PLAYOFF_PLACES &&
      rows[PLAYOFF_PLACES - 1]!.points === rows[PLAYOFF_PLACES]!.points;
    let limit = PLAYOFF_PLACES;
    for (let i = rows.length - 1; i >= PLAYOFF_PLACES - 1; i--) {
      if (rows.length > PLAYOFF_PLACES && rows[i]!.points !== rows[PLAYOFF_PLACES - 1]!.points)
        limit = i;
    }

    const lines = [...head];
    let colour: string | undefined = 'green';
    let previousPoints = 0;
    rows.forEach((row, index) => {
      const rank = index + 1;
      const cells = [
        `<td>${row.points === previousPoints ? '' : rank}</td>`,
        `<td${colour ? ` class="${colour}"` : ''}>${this.playerHtml(row.name, row.alias)}</td>`,
        `<td>${row.points}</td>`,
        `<td>${row.tournaments}</td>`,
        `<td>${row.played}</td>`,
        `<td>${row.wins}</td>`,
        `<td>${row.firsts}</td>`,
        `<td>${row.seconds}</td>`,
        `<td class="${ResultsPages.percentClass(row.winningPercent)}">${ResultsPages.number(row.winningPercent, 0)}%</td>`,
        `<td>${ResultsPages.number(row.winsPerTournament, 1)}</td>`,
        `<td>${ResultsPages.number(row.pointsPerTournament, 1)}</td>`,
        '<td><details><summary>...</summary></details></td>',
      ];
      previousPoints = row.points;
      lines.push('<tbody>', `<tr>${cells.join('')}</tr>`);
      lines.push(
        '<tr><td></td><th>Datum</th><th>Rond</th><th>Motståndare</th><th>Poäng</th><th>Vinst?</th><th>Final?</th></tr>',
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
            `<td>${ResultsPages.escape(match.opponent)}</td><td>${match.points}</td>` +
            `<td${match.won ? ' class="percent60"' : ''}>${match.won ? 'Vinst' : ''}</td>` +
            `<td${final ? ' class="percent60"' : ''}>${final ? 'Final' : ''}</td></tr>`,
        );
      }
      lines.push('</tbody>');

      if (rank === 4) colour = 'yellow';
      else if (tied && rank === PLAYOFF_PLACES - 1) colour = undefined;
      else if (rank === limit) colour = undefined;
      if (withPlayoffLine && rank === limit && rank < rows.length) {
        lines.push(
          '</table>',
          '',
          `> Gräns för deltagande i slutspelet${tied ? ', där spelare på delad 12:e plats gör upp om sista slutspelsplatsen' : ''}.`,
          '',
          ...head,
        );
      }
    });
    lines.push('</table>');
    return lines.join('\n');
  }

  private static raceExplanation(standings: SeasonStandings): string {
    return [
      '**Förklaring:**  ',
      `T = Antal spelade torsdagsturneringar, av totalt ${standings.tournaments.length}.  `,
      'M = Antal spelade matcher.  ',
      'V = Antal vunna matcher.  ',
      '1:a = Antal turneringsvinster.  ',
      '2:a = Antal andraplatser.  ',
      '% = Vinstprocent.  ',
      'V/T = Vinster per turnering.  ',
      'P/T = Poäng per turnering.',
      '',
      '**Poängberäkning:**  ',
      'Vinnare 5 p  ',
      'Andra plats 3 p  ',
      'Övrig placering 1 p',
      '',
      'Dessutom får alla +1 p per vunnen match.',
    ].join('\n');
  }

  /** The tournaments of a season, the latest first, each linking to its page. */
  private static seasonIndex(standings: SeasonStandings, players: PlayerList): string {
    const name = ResultsPages.seasonName(standings.season);
    const lines = [
      `## Poängjakten ${name}`,
      '',
      `Resultaten från torsdagsturneringarna ${name}. Välj ett datum för att se hela turneringen. [Alla terminer](/p/ovrigt/jaktresultat)`,
      '',
      '| Datum | Turnering | Spelare | Segrare |',
      '| --- | --- | --- | --- |',
    ];
    for (const tournament of [...standings.tournaments].reverse()) {
      const count = tournament.participants.filter((p) => p.name !== PlayerList.BYE).length;
      const winner = tournament.rounds.at(-1)?.winner;
      lines.push(
        `| [${tournament.date}](/p/${TournamentFile.slug(tournament.id)}) | ${ResultsPages.escapeMarkdown(tournament.name)} | ${count} | ${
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
    target: (season: Season) => string,
    written: string[],
  ): Promise<void> {
    const existing = await this.pages.get(slug);
    const source = existing?.markdown ?? `${intro}\n\n| År | Våren | Hösten |\n| --- | --- | --- |`;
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
    const link = (season: Season | undefined): string =>
      season ? `[${ResultsPages.seasonShortName(season)}](/p/${target(season)})` : '–';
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
          return `${shown}${name === woWinner ? ' - w.o' : ''} (${players.sbgf(name)})`;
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
      `${count} spelare`,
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

  static seasonName(season: Season): string {
    return `${season.term === 'var' ? 'våren' : 'hösten'} ${season.year}`;
  }

  static seasonShortName(season: Season): string {
    return `${season.term === 'var' ? 'Våren' : 'Hösten'} ${String(season.year).slice(2)}`;
  }

  private static statisticsSlug(season: Season): string {
    return `pj-statistik/statistik-${season.term === 'var' ? 'varen' : 'hosten'}-${String(season.year).slice(2)}`;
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
