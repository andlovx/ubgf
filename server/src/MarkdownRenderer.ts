import { Marked, marked, type Tokens } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { PlayerProfile } from './PlayerProfile.js';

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
      // A link may open in a new tab, as the links to SBGF's results do.
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      input: ['type', 'checked', 'disabled'],
      code: ['class'],
      th: ['align', 'colspan'],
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
      tr: ['shaded', 'limit', 'next'],
      td: MarkdownRenderer.CELL_CLASSES,
      // Green or red text for a rise or a fall, such as the changes on the ranking list,
      // and grey text for what counts less, such as a player with too few matches.
      // And the arrows after a rank on the ranking list, for a better or worse place.
      // And a picture with its caption (see `figure`).
      // And the label and value of a fact in a player profile (PlayerProfile).
      span: [
        'up',
        'down',
        'rise',
        'fall',
        'muted',
        'figure',
        'caption',
        'profile-label',
        'profile-value',
      ],
      // Tournament brackets: one column per round, each with its matches.
      // And panels side by side, such as the explanations under Poängjakten.
      // And the parts of a player profile.
      // And a list of news, each paragraph marked with a point (the page Arkiv).
      // And a table of seasons, shown as a choice of year and term (Poängjakten's Historik).
      // And a page in sections shown one at a time, as Ranking's Historik by year.
      div: [
        'bracket',
        'bracket-round',
        'panels',
        'panel',
        'seasons',
        'news',
        'sections',
        'profile',
        'profile-photo',
        'profile-head',
        'profile-facts',
        'profile-fact',
      ],
      p: [
        'bracket-heading',
        'bracket-match',
        'bracket-champion',
        'profile-kicker',
        'profile-nickname',
        'profile-caption',
        // The club's introduction on Om oss, and the small board under it.
        'intro',
        'board',
        // The link to older news at the end of the home page (PageStore).
        'older',
      ],
    },
  };

  /**
   * A picture with a title, `![alt](src "title")`, gets the title as a caption
   * below it. The caption is Markdown, so it can hold a link:
   * `![Robert](/media/a.jpg "Vinnare, [Robert Karlsson](/p/spelare)")`.
   * Spans rather than `<figure>`, since the picture is inside a paragraph.
   * Pictures in the same paragraph are set side by side (styles.css).
   */
  private static figure({ href, title, text }: Tokens.Image): string | false {
    if (!title) return false;
    const escape = MarkdownRenderer.escape;
    const caption = marked.parseInline(title, { async: false, gfm: true });
    return (
      `<span class="figure"><img src="${escape(href)}" alt="${escape(text)}">` +
      `<span class="caption">${caption}</span></span>`
    );
  }

  /** A `spelarprofil` block becomes the facts of a player profile (PlayerProfile). */
  private static profile({ lang, text }: Tokens.Code): string | false {
    return lang?.trim() === PlayerProfile.LANGUAGE ? PlayerProfile.parse(text).html() : false;
  }

  private static escape(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private readonly marked = new Marked({
    async: false,
    gfm: true,
    renderer: { image: MarkdownRenderer.figure, code: MarkdownRenderer.profile },
  });

  /** Markdown to HTML. Output is sanitized, so it is safe to inject into the client. */
  render(markdown: string): string {
    const html = this.marked.parse(markdown, { async: false });
    return sanitizeHtml(html, MarkdownRenderer.SANITIZE_OPTIONS);
  }
}
