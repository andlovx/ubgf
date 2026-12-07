/** A table with at least this many columns does not fit the reading column. */
const WIDE_TABLE_COLUMNS = 5;
/** Nor does a tournament bracket with this many rounds side by side. */
const WIDE_BRACKET_ROUNDS = 4;

/** Layout decisions that depend on what a page's rendered HTML contains. */
export class MarkdownLayout {
  /**
   * Whether a page needs the wide column: when it has a table of five columns
   * or more, such as the rating history, or a tournament bracket of four rounds
   * or more, or a player profile, whose facts stand beside its picture, or a
   * chart, such as the rating diagram, whose lines need the width; but not the
   * dense standings of Poängjakten, which fit the reading column. Text
   * reads best in the narrow column, so other pages keep it.
   *
   * The HTML is the server's sanitized output, which writes each row as
   * `<tr>…</tr>`, so counting cells per row needs no parsing. It stops at the
   * first wide row, which keeps it quick on pages with thousands of rows.
   */
  static wantsWideColumn(html: string): boolean {
    if ((html.match(/class="bracket-round"/g) ?? []).length >= WIDE_BRACKET_ROUNDS) return true;
    if (html.includes('<div class="profile">')) return true;
    if (html.includes('class="language-chart"')) return true;
    // The standings of Poängjakten (a table whose rows open with <details>) are dense and fit
    // the reading column, so its pages start where Historik, which shows them too, starts.
    if (html.includes('<details')) return false;
    for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      if ((row!.match(/<t[dh][\s>]/g) ?? []).length >= WIDE_TABLE_COLUMNS) return true;
    }
    return false;
  }
}
