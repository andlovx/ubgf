/**
 * Converts the old site's rating diagrams to pages with a chart block.
 *
 * Each diagram is a page (`diagram-1599/ratingdiagram.html`) whose script
 * draws a Chart.js chart from a data file next to it (`ratingdiagramdata.js`).
 * The data file is a JavaScript object, not JSON, so the values are picked out
 * with patterns rather than by running the old site's code. The result is the
 * data format of the site's `chart` blocks (client/src/charts/ChartSpec.ts).
 */
export class RatingDiagramConverter {
  /** The page that shows a diagram, e.g. `/diagram-1599/ratingdiagram.html`. */
  static matches(url: URL): boolean {
    return /^\/diagram-[^/]+\/ratingdiagram\.html?$/i.test(url.pathname);
  }

  /** Where the diagram's data file is. */
  static dataUrl(pageUrl: URL): URL {
    return new URL('ratingdiagramdata.js', pageUrl);
  }

  /** The page slug for a diagram: a page under Rankinglista named after its folder. */
  static slug(pageUrl: URL): string {
    return `rankinglista/${pageUrl.pathname.split('/').filter(Boolean)[0]!.toLowerCase()}`;
  }

  /** Returns the page's title and Markdown, or throws if the data cannot be read. */
  static convert(data: string): { title: string; markdown: string } {
    const title = /title:\s*\{[^}]*text:\s*"([^"]*)"/.exec(data)?.[1] ?? 'Rankingdiagram';
    const labels = RatingDiagramConverter.strings(/labels:\s*\[([^\]]*)\]/.exec(data)?.[1]);
    if (labels.length === 0) throw new Error('the diagram has no labels');

    const series = [];
    // Each data set starts with its label and ends with its data list.
    const datasets = /label:\s*"([^"]*)"([\s\S]*?)data:\s*\[([^\]]*)\]/g;
    for (const [, label, settings, values] of data.matchAll(datasets)) {
      const color = RatingDiagramConverter.hex(/borderColor:\s*"([^"]*)"/.exec(settings!)?.[1]);
      const points = values!
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => (Number.isFinite(Number(value)) ? Number(value) : null));
      if (points.length !== labels.length) {
        throw new Error(`"${label}" has ${points.length} values for ${labels.length} labels`);
      }
      series.push({ label: label!, data: points, ...(color ? { color } : {}) });
    }
    if (series.length === 0) throw new Error('the diagram has no data');

    // One line per field and per series keeps the block readable in the editor.
    // The title is the page's heading, so the chart itself has none.
    const lines = [
      `  "type": "line",`,
      `  "labels": ${JSON.stringify(labels)},`,
      `  "series": [`,
      series.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n'),
      `  ]`,
    ];
    const chart = ['```chart', '{', ...lines, '}', '```'].join('\n');
    const markdown = [
      `## ${title}`,
      'Rating per vecka (år-vecka). Peka på diagrammet för att se värdena.',
      chart,
    ].join('\n\n');
    return { title, markdown: `${markdown}\n` };
  }

  /** The quoted strings in a list such as `"2022-1" , "2022-6"`. */
  private static strings(list: string | undefined): string[] {
    return [...(list ?? '').matchAll(/"([^"]*)"/g)].map((match) => match[1]!);
  }

  /** `rgb(123,148,192)` as `#7b94c0`; undefined for anything else. */
  private static hex(color: string | undefined): string | undefined {
    const parts = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color ?? '');
    if (!parts) return /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : undefined;
    return `#${parts
      .slice(1, 4)
      .map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0'))
      .join('')}`;
  }
}
