/** A table with at least this many columns does not fit the reading column. */
const WIDE_TABLE_COLUMNS = 5;

/** Layout decisions that depend on what a page's rendered HTML contains. */
export class MarkdownLayout {
  /**
   * Whether a page needs the wide column: when it has a table of five columns
   * or more, such as the rating history. Text reads best in the narrow column,
   * so pages without such a table keep it.
   *
   * The HTML is the server's sanitized output, which writes each row as
   * `<tr>…</tr>`, so counting cells per row needs no parsing. It stops at the
   * first wide row, which keeps it quick on pages with thousands of rows.
   */
  static wantsWideColumn(html: string): boolean {
    for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      if ((row!.match(/<t[dh][\s>]/g) ?? []).length >= WIDE_TABLE_COLUMNS) return true;
    }
    return false;
  }
}
