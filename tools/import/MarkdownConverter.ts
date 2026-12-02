import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import { PointHuntTable } from './PointHuntTable.js';
import { TournamentBracket } from './TournamentBracket.js';

/** Elements that cannot be written inside a Markdown table cell. */
const BLOCKS_IN_CELL = new Set([
  'TABLE',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'HR',
]);
const MAX_CELL_TEXT = 300;

/**
 * Converts the old site's HTML to Markdown.
 *
 * The old pages use tables both for data (rankings, results) and for layout.
 * A data table becomes a Markdown table, with its first row as the header,
 * since Markdown tables must have one. A layout table is dissolved: the
 * contents of its cells follow each other as ordinary paragraphs.
 */
export class MarkdownConverter {
  private readonly turndown = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    blankReplacement: (content, node) => this.blank(node),
  });
  private readonly dataTables = new WeakMap<Node, boolean>();

  constructor() {
    this.turndown.remove(['script', 'style', 'noscript', 'head', 'title', 'meta', 'link']);

    // A link around nothing, which the old pages have a few of, would become "[](url)".
    this.turndown.addRule('emptyLink', {
      filter: (node) =>
        node.nodeName === 'A' &&
        !node.textContent?.trim() &&
        MarkdownConverter.descendants(node).every((child) => child.nodeName !== 'IMG'),
      replacement: () => '',
    });

    // Green and red text marks a rise and a fall, such as the arrows and the
    // rating changes on the ranking list; grey text something that counts less,
    // such as a player with too few matches. It becomes a span with the class
    // that the site gives the same meaning (see MarkdownRenderer).
    this.turndown.addRule('trend', {
      filter: (node) =>
        node.nodeName === 'FONT' &&
        MarkdownConverter.trendOf(node) !== undefined &&
        !!node.textContent?.trim(),
      replacement: (content, node) => {
        // Turndown escapes a leading sign, which is not needed inside the span.
        const text = content.trim().replace(/^\\([-+])/, '$1');
        return `<span class="${MarkdownConverter.trendOf(node)}">${text}</span>`;
      },
    });

    this.turndown.addRule('tableCell', {
      filter: ['td', 'th'],
      replacement: (content, node) => {
        if (!this.inDataTable(node)) return `\n\n${content}\n\n`;
        const text = content.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
        // A cell spanning several columns is followed by empty ones, to keep the columns aligned.
        return ` ${text} |${' |'.repeat(MarkdownConverter.span(node) - 1)}`;
      },
    });

    this.turndown.addRule('tableRow', {
      filter: 'tr',
      replacement: (content, node) => {
        const table = MarkdownConverter.tableOf(node);
        if (!table || !this.isDataTable(table)) return content;
        // A spacer row, such as <tr><td>&nbsp;</td></tr>, has nothing to show.
        if (MarkdownConverter.isEmptyRow(node as Element)) return '';
        const columns = MarkdownConverter.columns(table);
        const padding = ' |'.repeat(columns - MarkdownConverter.width(node as Element));
        const row = `|${content}${padding}\n`;
        if (MarkdownConverter.rows(table)[0] !== node) return row;
        // Markdown needs a header row. A first row that is not one gets an empty header above it.
        const separator = `|${' --- |'.repeat(columns)}\n`;
        return MarkdownConverter.isHeaderRow(node as Element)
          ? `${row}${separator}`
          : `|${' |'.repeat(columns)}\n${separator}${row}`;
      },
    });

    this.turndown.addRule('table', {
      filter: ['table', 'thead', 'tbody', 'tfoot'],
      replacement: (content, node) => (node.nodeName === 'TABLE' ? `\n\n${content}\n\n` : content),
    });
  }

  convert(html: string): string {
    // Poängjakten tables and tournament brackets become HTML of their own (see
    // PointHuntTable and TournamentBracket). Each is swapped for a placeholder
    // paragraph while the rest becomes Markdown.
    const $ = cheerio.load(html, null, false);
    const tables: string[] = [];
    for (const bracket of TournamentBracket.find($)) {
      tables.push(TournamentBracket.toMarkdown(bracket));
      const [first, ...rest] = bracket.elements;
      $(rest).remove();
      $(first).replaceWith(`<p>${MarkdownConverter.placeholder(tables.length - 1)}</p>`);
    }
    for (const table of $('table').toArray()) {
      if (!PointHuntTable.matches($, table)) continue;
      tables.push(PointHuntTable.toHtml($, table));
      $(table).replaceWith(`<p>${MarkdownConverter.placeholder(tables.length - 1)}</p>`);
    }
    let markdown = this.markdown(tables.length > 0 ? $.html() : html);
    tables.forEach((table, i) => {
      markdown = markdown.replace(MarkdownConverter.placeholder(i), table);
    });
    return markdown;
  }

  /** Text that survives the conversion unchanged and appears nowhere else. */
  private static placeholder(index: number): string {
    return `POINTHUNTTABLE${index}PLACEHOLDER`;
  }

  /**
   * Tidies the Markdown tables: the old pages' tables come from spreadsheets
   * with spare columns and rows. Columns that are empty in every row, and empty
   * rows at the end, are left out.
   */
  private static tidyTables(markdown: string): string {
    const lines = markdown.split('\n');
    const out: string[] = [];
    for (let i = 0; i < lines.length;) {
      if (!lines[i]!.startsWith('|')) {
        out.push(lines[i++]!);
        continue;
      }
      const block: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('|')) block.push(lines[i++]!);
      const cells = block.map((line) =>
        line
          .split(/(?<!\\)\|/)
          .slice(1, -1)
          .map((cell) => cell.trim()),
      );
      const separator = block.findIndex((line) => /^\|(\s*:?-+:?\s*\|)+$/.test(line));
      if (separator !== 1) {
        // Not a table: a header row, then the separator, is what makes one.
        out.push(...block);
        continue;
      }
      const blank = (row: string[]) => row.every((cell) => cell === '');
      while (cells.length - 1 > separator && blank(cells.at(-1)!)) cells.pop();
      const width = Math.max(...cells.map((row) => row.length));
      const used = Array.from({ length: width }, (_, column) =>
        cells.some((row, r) => r !== separator && (row[column] ?? '') !== ''),
      );
      if (!used.some(Boolean)) {
        out.push(...block);
        continue;
      }
      for (const [r, row] of cells.entries()) {
        const kept = used.flatMap((isUsed, column) =>
          isUsed ? [r === separator ? '---' : (row[column] ?? '')] : [],
        );
        out.push(`| ${kept.join(' | ')} |`.replace(/ {2,}\|/g, ' |'));
      }
    }
    return out.join('\n');
  }

  private markdown(html: string): string {
    return MarkdownConverter.tidyTables(
      this.turndown
        .turndown(html)
        .replace(/\u00a0/g, ' ')
        .replace(/\ufeff/g, '') // a byte order mark left inside a page, where it means nothing
        .replace(/^[ \t]+$/gm, '') // lines of only spaces
        .replace(/[ \t]+\n(?=\n|$)/g, '\n') // a line break at the end of a paragraph does nothing
        .replace(/^ {1,3}(?=\S)/gm, '') // stray indentation; list continuations use four spaces
        .replace(/\*{4}/g, '') // bold closed and reopened at once
        .replace(/\n{3,}/g, '\n\n')
        .trim() + '\n',
    );
  }

  // Turndown parses HTML with its own small DOM, which lacks `closest`,
  // `querySelectorAll` and iterable collections, so these helpers walk the
  // tree with the basic properties only.

  private static descendants(node: Node): Element[] {
    const all = (node as Element).getElementsByTagName('*');
    const result: Element[] = [];
    for (let index = 0; index < all.length; index++) result.push(all[index]!);
    return result;
  }

  /** The nearest table around a row or cell. */
  private static tableOf(node: Node): Element | null {
    for (let parent = node.parentNode; parent; parent = parent.parentNode) {
      if (parent.nodeName === 'TABLE') return parent as Element;
    }
    return null;
  }

  /** The rows of this table itself, not of tables nested inside it, without empty spacer rows. */
  private static rows(table: Element): Element[] {
    return MarkdownConverter.descendants(table).filter(
      (row) =>
        row.nodeName === 'TR' &&
        MarkdownConverter.tableOf(row) === table &&
        !MarkdownConverter.isEmptyRow(row),
    );
  }

  /** A row with no text and no image in any cell. */
  private static isEmptyRow(row: Element): boolean {
    return (
      !(row.textContent ?? '').replace(/\u00a0/g, ' ').trim() &&
      MarkdownConverter.descendants(row).every((child) => child.nodeName !== 'IMG')
    );
  }

  /**
   * What turndown writes for an element with nothing in it. By default a block
   * becomes a paragraph break, but inside a Markdown table a break ends the
   * table. The old pages have rows with no cells at all, from markup such as
   * `<tr><td>&nbsp;</td><tr>`, so those rows must become nothing.
   */
  private blank(node: Node): string {
    if (node.nodeName === 'TR') {
      const table = MarkdownConverter.tableOf(node);
      if (table && this.isDataTable(table)) return '';
    }
    return (node as Node & { isBlock?: boolean }).isBlock ? '\n\n' : '';
  }

  private static cells(row: Element): Element[] {
    const result: Element[] = [];
    for (let child = row.firstChild; child; child = child.nextSibling) {
      if (child.nodeName === 'TD' || child.nodeName === 'TH') result.push(child as Element);
    }
    return result;
  }

  /** A header row is written with `<th>`, or entirely in bold. */
  private static isHeaderRow(row: Element): boolean {
    const cells = MarkdownConverter.cells(row).filter((cell) => cell.textContent?.trim());
    return (
      cells.length > 0 &&
      cells.every((cell) => {
        if (cell.nodeName === 'TH') return true;
        const bold = MarkdownConverter.descendants(cell)
          .filter((child) => child.nodeName === 'B' || child.nodeName === 'STRONG')
          .reduce((length, child) => length + (child.textContent ?? '').trim().length, 0);
        return bold >= (cell.textContent ?? '').trim().length;
      })
    );
  }

  /**
   * The class for a `<font>` in one of the colours LegacyHtmlCleaner keeps:
   * green, red or grey. Undefined for any other colour.
   */
  private static trendOf(font: Node): 'up' | 'down' | 'muted' | undefined {
    const color = (font as Element).getAttribute('color')?.toLowerCase();
    return { '#008000': 'up', '#a00000': 'down', '#808080': 'muted' }[color ?? ''] as
      'up' | 'down' | 'muted' | undefined;
  }

  private static span(cell: Node): number {
    return Math.max(1, Number((cell as Element).getAttribute('colspan')) || 1);
  }

  /** The number of columns a row fills, counting cells that span several. */
  private static width(row: Element): number {
    return MarkdownConverter.cells(row).reduce(
      (sum, cell) => sum + MarkdownConverter.span(cell),
      0,
    );
  }

  private static columns(table: Element): number {
    return Math.max(0, ...MarkdownConverter.rows(table).map((row) => MarkdownConverter.width(row)));
  }

  private inDataTable(cell: Node): boolean {
    const table = MarkdownConverter.tableOf(cell);
    return table !== null && this.isDataTable(table);
  }

  /**
   * A table holds data, rather than laying out the page, when it is a real
   * grid (two rows and two columns or more) of short, simple cells.
   */
  private isDataTable(table: Element): boolean {
    let result = this.dataTables.get(table);
    if (result === undefined) {
      const rows = MarkdownConverter.rows(table);
      const cells = rows.flatMap((row) => MarkdownConverter.cells(row));
      result =
        rows.length >= 2 &&
        MarkdownConverter.columns(table) >= 2 &&
        MarkdownConverter.descendants(table).every(
          (child) => !BLOCKS_IN_CELL.has(child.nodeName),
        ) &&
        cells.every((cell) => (cell.textContent ?? '').trim().length <= MAX_CELL_TEXT);
      this.dataTables.set(table, result);
    }
    return result;
  }
}
