/** A season's two pages: its standings, and the results of its Thursday tournaments. */
export interface SeasonLinks {
  /** The page's address, such as `/p/pj-statistik/statistik-varen-26`. */
  standings: string;
  results: string | undefined;
}

export interface SeasonYear {
  year: string;
  var: SeasonLinks | undefined;
  host: SeasonLinks | undefined;
}

/**
 * The table of seasons on Poängjakten's Historik (`<div class="seasons">`): a
 * row per year, a cell per term, each with a link to the season's standings and
 * one, "resultat", to its Thursday tournaments. The page shows it as a choice
 * of year and term (SeasonBrowser) instead of the table.
 */
export class SeasonTable {
  static parse(root: Element): SeasonYear[] {
    return Array.from(root.querySelectorAll('tbody tr'))
      .map((row) => {
        const cells = Array.from(row.querySelectorAll('td'));
        return {
          year: cells[0]?.textContent?.trim() ?? '',
          var: SeasonTable.links(cells[1]),
          host: SeasonTable.links(cells[2]),
        };
      })
      .filter((year) => /^\d{4}$/.test(year.year) && (year.var || year.host));
  }

  private static links(cell: Element | undefined): SeasonLinks | undefined {
    const anchors = Array.from(cell?.querySelectorAll('a') ?? []);
    const results = anchors.find((a) => a.textContent?.trim().toLowerCase() === 'resultat');
    const standings = anchors.find((a) => a !== results);
    if (!standings) return undefined;
    return {
      standings: standings.getAttribute('href') ?? '',
      results: results?.getAttribute('href') ?? undefined,
    };
  }
}
