import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

/**
 * The cell classes the site gives a colour (see `MarkdownRenderer` and
 * styles.css); the old pages use the same names. Any other class is dropped.
 */
const CELL_CLASSES = new Set([
  "green",
  "yellow",
  ...[0, 10, 20, 30, 40, 50, 60, 70, 80].map((p) => `percent${p}`),
]);

/**
 * A Poängjakten standings table, as the old site's generator writes it for
 * the current season (`jakten.htm`) and the archived ones
 * (`Statistikhistorik/Statistik_hosten_23.htm` and later). Each player has a
 * row with a "..." button that shows their matches, which are hidden rows
 * below it (`id="Name_1"`, `class="hide"`), opened by a script.
 *
 * Markdown cannot express this, and the site allows no scripts, so the table
 * is written as HTML in the form `poangjakten.md` uses: one `<tbody>` per
 * player, the match rows opened by a `<details>` toggle in the Matcher column
 * (the CSS for it is in client/src/react/styles.css), the old site's colour
 * classes kept, and the grey dates as `shaded` rows.
 */
export class PointHuntTable {
  /** Whether `table` is such a table: its rows open with the old site's `toggleshow` script. */
  static matches($: CheerioAPI, table: Element): boolean {
    return $(table).find('button[onclick*="toggleshow"]').length > 0;
  }

  /** The table as HTML for a page. Links are kept as they are; the importer rewrites them later. */
  static toHtml($: CheerioAPI, table: Element): string {
    const rows = $(table).children("tbody").length
      ? $(table).children("tbody").children("tr")
      : $(table).children("tr");
    const header = rows.first();
    // Columns with an empty heading (a spacer before Matcher) are left out.
    const keep = header
      .children("td, th")
      .toArray()
      .map((cell) => PointHuntTable.text($, $(cell)) !== "");
    const heading = header
      .children("td, th")
      .toArray()
      .filter((_cell, i) => keep[i])
      .map(
        (cell) =>
          `<th>${PointHuntTable.escape(PointHuntTable.text($, $(cell)))}</th>`,
      )
      .join("");

    const bodies: string[][] = [];
    for (const element of rows.toArray().slice(1)) {
      const row = $(element);
      const cells = row.children("td, th").toArray();
      if (row.find("button").length > 0) {
        // A player: a new tbody, with the button as a toggle.
        const html = cells
          .filter((_cell, i) => keep[i])
          .map((cell) =>
            $(cell).find("button").length > 0
              ? "<td><details><summary>...</summary></details></td>"
              : PointHuntTable.cell($, $(cell), "td"),
          )
          .join("");
        bodies.push([`<tr>${html}</tr>`]);
      } else if (bodies.length > 0 && /_\d+$/.test(row.attr("id") ?? "")) {
        // A match row, or the heading of the matches (`Name_0`). The first cell is an indent.
        const isHeading = row.attr("id")!.endsWith("_0");
        const rest = cells
          .slice(1)
          .map((cell) =>
            PointHuntTable.cell($, $(cell), isHeading ? "th" : "td"),
          )
          .join("");
        const shaded =
          !isHeading &&
          cells.some((cell) =>
            ($(cell).attr("class") ?? "").split(/\s+/).includes("grey"),
          );
        bodies
          .at(-1)!
          .push(`<tr${shaded ? ' class="shaded"' : ""}><td></td>${rest}</tr>`);
      }
    }

    return [
      "<table>",
      "<thead>",
      `<tr>${heading}</tr>`,
      "</thead>",
      ...bodies.flatMap((body) => ["<tbody>", ...body, "</tbody>"]),
      "</table>",
    ].join("\n");
  }

  /** One cell: its text, a link if it has one, and a colour class if it has a known one. */
  private static cell(
    $: CheerioAPI,
    cell: Cheerio<Element>,
    tag: "td" | "th",
  ): string {
    const colour = (cell.attr("class") ?? "")
      .split(/\s+/)
      .find((name) => CELL_CLASSES.has(name));
    const text = PointHuntTable.escape(PointHuntTable.text($, cell));
    const href = cell.find("a[href]").first().attr("href");
    const content = href
      ? `<a href="${PointHuntTable.escape(href)}">${text}</a>`
      : text;
    return `<${tag}${colour ? ` class="${colour}"` : ""}>${content}</${tag}>`;
  }

  /** The text of a cell, with its spacing (`&nbsp;` padding, line breaks) tidied. */
  private static text(_$: CheerioAPI, cell: Cheerio<Element>): string {
    return cell.text().replace(/\s+/g, " ").trim();
  }

  private static escape(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
