import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** Renders Markdown to sanitized HTML. */
export class MarkdownRenderer {
  /**
   * Background colours for table cells, with the old site's class names so its
   * tables can be copied as they are: `green` and `yellow`, and a scale from
   * `percent0` (red) to `percent80` (green) in steps of ten.
   */
  private static readonly CELL_CLASSES = [
    'green',
    'yellow',
    ...[0, 10, 20, 30, 40, 50, 60, 70, 80].map((p) => `percent${p}`),
  ];

  private static readonly SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'del',
      'input',
      'details',
      'summary',
    ],
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ['src', 'alt', 'title', 'width', 'height'],
      input: ['type', 'checked', 'disabled'],
      code: ['class'],
      th: ['align'],
      // `colspan` lets a row hold one line across the table, such as a limit in a ranking.
      td: ['align', 'class', 'colspan'],
      tr: ['class'],
      span: ['class'],
      div: ['class'],
      p: ['class'],
    },
    // Only the classes that styles.css gives a meaning to; any other class is removed.
    allowedClasses: {
      // A row shaded to set a date apart, and a row that marks a limit in a ranking.
      tr: ['shaded', 'limit'],
      td: MarkdownRenderer.CELL_CLASSES,
      // Green or red text for a rise or a fall, such as the changes on the ranking list,
      // and grey text for what counts less, such as a player with too few matches.
      span: ['up', 'down', 'muted'],
      // Tournament brackets: one column per round, each with its matches.
      // And panels side by side, such as the explanations under Poängjakten.
      div: ['bracket', 'bracket-round', 'panels', 'panel'],
      p: ['bracket-heading', 'bracket-match', 'bracket-champion'],
    },
  };

  /** Markdown to HTML. Output is sanitized, so it is safe to inject into the client. */
  render(markdown: string): string {
    const html = marked.parse(markdown, { async: false, gfm: true });
    return sanitizeHtml(html, MarkdownRenderer.SANITIZE_OPTIONS);
  }
}
