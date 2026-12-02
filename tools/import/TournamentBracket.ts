import type { Cheerio, CheerioAPI } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

/** One knockout or Monrad tournament, as the old result pages show it. */
interface Bracket {
  /** The elements on the old page that the bracket replaces, the first one in place. */
  elements: Element[];
  name: string;
  date: string;
  players: string;
  rounds: { heading: string; matches: string[] }[];
}

/**
 * A tournament result page of the old site: one column per round, each with
 * its matches, two players to a match and the winner marked with a "v", and
 * the winner last. The site's calendar wrote these in two forms over the years:
 *
 * - 2009 to 2012: a table with one cell per round (`td1`, `td2`, …), each
 *   holding a table of players, and the name and date in `lblTurnNamn` and
 *   `LblTurnDate`.
 * - 2013 on: a `resultContainer` with one `div` per round, the first paragraph
 *   the round's name and each further paragraph a match, and the name, date
 *   and number of players in `tournInfo`. Pages from 2016 to 2019 were saved
 *   through an HTML editor that renamed the classes, so they are found by
 *   their ids and structure, not their classes.
 *
 * Markdown cannot set columns side by side, so the bracket is written as HTML
 * with classes the site styles (client/src/react/styles.css): a heading with
 * the name and date, a line with the number of players, then the rounds.
 */
export class TournamentBracket {
  /** The brackets on a page, in document order. */
  static find($: CheerioAPI): Bracket[] {
    const brackets: Bracket[] = [];
    // A page can hold several tournaments (the club championship has a main and
    // a side tournament), each its info box followed by its rounds: pair them in
    // document order.
    let info: Cheerio<Element> = $([]);
    const infoSelector = '[id^="tournInfo"]';
    for (const element of $(
      `${infoSelector}, .resultContainer, [id$="resultContainer"]`,
    ).toArray()) {
      if ($(element).is(infoSelector)) {
        info = $(element);
        continue;
      }
      const container = element;
      const rounds = $(container)
        .children('div')
        .toArray()
        .map((round) => {
          const paragraphs = $(round).children('p').toArray();
          return {
            heading: TournamentBracket.text($(paragraphs[0]!)),
            matches: paragraphs.slice(1).map((p) => TournamentBracket.players($, $(p))),
          };
        })
        .filter((round) => round.heading && round.matches.length > 0);
      if (rounds.length === 0) continue;
      const spans = info
        .find('span')
        .toArray()
        .map((span) => TournamentBracket.text($(span)));
      brackets.push({
        elements: [...info.toArray(), container],
        date: spans.find((text) => /^\d{4}-\d\d-\d\d$/.test(text)) ?? '',
        // The name is the text that is neither the date nor the number of players.
        name:
          spans.find((text) => text && !/^\d{4}-\d\d-\d\d$/.test(text) && !/spelare$/.test(text)) ??
          '',
        players: spans.find((text) => /spelare$/.test(text)) ?? '',
        rounds,
      });
      info = $([]);
    }

    const name = $('#lblTurnNamn');
    if (name.length > 0) {
      const table = name.closest('table');
      const rounds = table
        .find('td[id^="td"]')
        .toArray()
        .map((cell) => {
          const rows = $(cell).find('tr').toArray();
          const heading = TournamentBracket.text($(rows[0]!));
          // Players, in order; a match starts with the cell whose class ends in "ptlr" (top).
          const matches: string[][] = [];
          for (const row of rows.slice(1)) {
            const player = $(row).children('td[class^="t8"]');
            if (player.length === 0) continue;
            const html = TournamentBracket.players($, player);
            if (/ptlr/.test(player.attr('class') ?? '') || matches.length === 0)
              matches.push([html]);
            else matches.at(-1)!.push(html);
          }
          return {
            heading,
            matches: matches.map((match) => match.join('<br>')),
          };
        })
        .filter((round) => round.heading && round.matches.length > 0);
      if (rounds.length > 0) {
        brackets.push({
          elements: table.toArray().slice(0, 1) as Element[],
          name: TournamentBracket.text(name),
          date: TournamentBracket.text($('#LblTurnDate')),
          players: TournamentBracket.text($('#lblAplayers')).replace(/\.$/, ''),
          rounds,
        });
      }
    }
    return brackets;
  }

  /** The bracket as Markdown (heading, number of players) and HTML (the rounds). */
  static toMarkdown(bracket: Bracket): string {
    const heading = [bracket.name, bracket.date].filter(Boolean).join(', ');
    const rounds = bracket.rounds.map((round, index) => {
      // The last round with one player alone is the winner.
      const last = index === bracket.rounds.length - 1;
      const matches = round.matches.map((match) => {
        const champion = last && !match.includes('<br>');
        return `<p class="${champion ? 'bracket-champion' : 'bracket-match'}">${match}</p>`;
      });
      return [
        '<div class="bracket-round">',
        `<p class="bracket-heading">${TournamentBracket.escape(round.heading)}</p>`,
        ...matches,
        '</div>',
      ].join('\n');
    });
    return [
      heading ? `## ${TournamentBracket.escapeMarkdown(heading)}\n` : '',
      bracket.players ? `${bracket.players}\n` : '',
      ['<div class="bracket">', ...rounds, '</div>'].join('\n'),
    ]
      .filter(Boolean)
      .join('\n');
  }

  /**
   * The players of a match as HTML, one per line: their names, with the links
   * the page has (the importer rewrites them later) and the winner's "v" as a
   * green mark.
   */
  private static players($: CheerioAPI, match: Cheerio<Element>): string {
    const lines: string[] = [''];
    const walk = (node: AnyNode): void => {
      if (node.type === 'text') {
        lines[lines.length - 1] += TournamentBracket.escape(node.data);
        return;
      }
      if (node.type !== 'tag') return;
      const element = $(node);
      if (node.tagName === 'br') {
        lines.push('');
      } else if (element.text().trim() === 'v' && element.find('br').length === 0) {
        lines[lines.length - 1] += ' <span class="up">v</span>';
      } else if (node.tagName === 'a' && element.attr('href')) {
        const href = TournamentBracket.escape(element.attr('href')!);
        lines[lines.length - 1] +=
          `<a href="${href}">${TournamentBracket.escape(element.text())}</a>`;
      } else {
        for (const child of node.children) walk(child);
      }
    };
    for (const child of match.contents().toArray()) walk(child);
    return lines
      .map((line) =>
        line
          .replace(/\u00a0/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter(Boolean)
      .join('<br>');
  }

  private static text(element: Cheerio<AnyNode>): string {
    return element.text().replace(/\s+/g, ' ').trim();
  }

  private static escape(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Text for a Markdown heading: a `#` or `*` in a tournament's name must not become formatting. */
  private static escapeMarkdown(text: string): string {
    return text.replace(/([\\`*_[\]#<>])/g, '\\$1');
  }
}
