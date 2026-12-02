import type { CheerioAPI } from 'cheerio';

/** `<font size>` values that the old pages use for headings, and the heading each becomes. */
const HEADING_FOR_FONT_SIZE: Record<number, string> = {
  6: 'h1',
  5: 'h2',
  4: 'h3',
};
const MAX_HEADING_LENGTH = 100;
/** Images declared at most this many pixels wide and high are bullets and icons, not content. */
const MAX_DECORATION_SIZE = 40;
/**
 * The text colours on the old pages that mean something, and the one colour
 * the converter writes for each (see `MarkdownConverter`); all other colours
 * are dropped. Green and red: rises and falls on the ranking pages, high and
 * low percentages in the PJ statistics, the winner's mark in the brackets.
 * Grey ("muted"): in the PJ statistics, players with fewer than ten matches,
 * and the olive middle band of the win percentages.
 */
const MEANINGFUL_COLOURS: Record<string, string> = Object.fromEntries([
  ...['#008000', 'green', '#4cff00', 'rgb(76,255,0)'].map((colour) => [colour, '#008000']),
  ...['#a00000', 'red', '#ff0000'].map((colour) => [colour, '#a00000']),
  ...[
    'gray',
    'grey',
    '#808080',
    '#969696',
    '#a5a5a5',
    '#666666',
    'rgb(102,102,102)',
    '#666699',
    '#4f6228',
  ].map((colour) => [colour, '#808080']),
]);
/** White text on the old pages' white background is hidden on purpose, such as the zeros in the PJ statistics. */
const WHITES = new Set(['white', '#ffffff', '#fff']);

/**
 * Prepares a page of the old site for conversion to Markdown. The old pages
 * were written in a 1990s style, where presentation stands in for structure:
 * a heading is a paragraph in a large bold font, a bullet is a small image.
 * This class turns that back into structure and drops what is only decoration.
 */
export class LegacyHtmlCleaner {
  constructor(private readonly $: CheerioAPI) {}

  clean(): void {
    // Read before the style sheets are removed: some pages colour text through a class.
    const classColours = this.classColours();
    this.$('script, style, noscript, #google_translate_element').remove();
    this.dropDecorativeImages();
    this.promoteHeadings();
    this.markColouredText(classColours);
    this.simplifyEmphasis();
  }

  /** The text colour that each class in the page's style sheets sets, such as `.auto-style8 { color: #4cff00 }`. */
  private classColours(): Map<string, string> {
    const colours = new Map<string, string>();
    const css = this.$('style')
      .toArray()
      .map((element) => this.$(element).text())
      .join('\n');
    for (const rule of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const colour = /(?:^|[;\s])color\s*:\s*([^;]+)/i.exec(rule[2]!)?.[1];
      if (!colour) continue;
      for (const selector of rule[1]!.split(',')) {
        const name = /^\s*[a-z]*\.([\w-]+)\s*$/i.exec(selector)?.[1];
        if (name) colours.set(name, colour);
      }
    }
    return colours;
  }

  /**
   * Text in a colour that means something (`MEANINGFUL_COLOURS`), whether set
   * with `<font color>`, a `style` attribute or a class, becomes `<font>` in
   * the one colour the converter keeps for it. White text, which the old pages
   * use to hide values, is emptied. Only elements holding text alone are
   * marked, never ones with blocks inside, nor ones where an element inside
   * sets a colour of its own.
   */
  private markColouredText(classColours: Map<string, string>): void {
    const { $ } = this;
    const colourOf = (element: Parameters<CheerioAPI>[0]): string | undefined => {
      const node = $(element);
      const style = /(?:^|[;\s])color\s*:\s*([^;]+)/i.exec(node.attr('style') ?? '')?.[1];
      const fromClass = (node.attr('class') ?? '')
        .split(/\s+/)
        .map((name) => classColours.get(name))
        .find((colour) => colour !== undefined);
      return (node.attr('color') ?? style ?? fromClass)?.toLowerCase().replace(/\s+/g, '');
    };
    for (const element of $('body *').toArray()) {
      const node = $(element);
      const colour = colourOf(element);
      if (!colour || !node.text().trim()) continue;
      if (node.find('p, div, table, ul, ol, li, h1, h2, h3, h4, h5, h6, blockquote').length > 0) {
        continue;
      }
      const inner = node
        .find('*')
        .toArray()
        .map((child) => colourOf(child))
        .filter((own) => own !== undefined && own !== colour);
      if (inner.length > 0) continue;

      if (WHITES.has(colour)) {
        // Hidden, unless it stands on a coloured background of its own (the
        // page's own background, on <body>, is the white it disappears into).
        const background = node
          .parents(':not(body, html)')
          .addBack()
          .toArray()
          .some(
            (el) =>
              $(el).is('[bgcolor]') ||
              /(?:^|[;\s])background(?:-color)?\s*:\s*(?!(?:white|#fff(?:fff)?|transparent|none|auto)\b)/i.test(
                $(el).attr('style') ?? '',
              ),
          );
        if (!background) node.empty();
        continue;
      }
      const kept = MEANINGFUL_COLOURS[colour];
      if (!kept) continue;
      if (element.tagName === 'font') node.attr('color', kept);
      else node.wrapInner(`<font color="${kept}"></font>`);
    }
  }

  private dropDecorativeImages(): void {
    const { $ } = this;
    $('img').each((_index, element) => {
      const width = Number($(element).attr('width'));
      const height = Number($(element).attr('height'));
      if (width > 0 && height > 0 && Math.max(width, height) <= MAX_DECORATION_SIZE) {
        $(element).remove();
      }
    });
  }

  /**
   * A short paragraph set mostly in a large font is a heading. Paragraphs with
   * links are left alone: on the old pages those are navigation, not headings.
   */
  private promoteHeadings(): void {
    const { $ } = this;
    $('p, div').each((_index, element) => {
      const block = $(element);
      const text = block.text().replace(/\s+/g, ' ').trim();
      if (!text || text.length > MAX_HEADING_LENGTH) return;
      if (block.find('a[href], table, p, div, ul, ol, h1, h2, h3, h4, h5, h6').length > 0) return;
      if (block.parents('h1, h2, h3, h4, h5, h6').length > 0) return;

      let size = 0;
      let covered = 0;
      block.find('font[size]').each((_fontIndex, font) => {
        const fontSize = Number($(font).attr('size'));
        if (!(fontSize in HEADING_FOR_FONT_SIZE)) return;
        // A large font nested inside another large one must not be counted twice.
        if (
          $(font)
            .parents('font[size]')
            .filter((_i, outer) => Number($(outer).attr('size')) in HEADING_FOR_FONT_SIZE).length >
          0
        ) {
          return;
        }
        size = Math.max(size, fontSize);
        covered += $(font).text().replace(/\s+/g, ' ').trim().length;
      });
      if (size === 0 || covered < text.length * 0.6) return;

      const images = block
        .find('img')
        .toArray()
        .map((image) => $.html(image))
        .join('');
      const tag = HEADING_FOR_FONT_SIZE[size]!;
      // The heading keeps its text only; an emblem beside it follows as its own paragraph.
      block.replaceWith(
        `<${tag}>${$('<div>').text(text).html()}</${tag}>${images ? `<p>${images}</p>` : ''}`,
      );
    });
  }

  /** Removes emphasis that would turn into stray asterisks: around nothing, or doubled. */
  private simplifyEmphasis(): void {
    const { $ } = this;
    const emphasis = 'b, strong, i, em, u';
    // Innermost first, so that emptied wrappers are caught in the same pass.
    for (const element of $(emphasis).toArray().reverse()) {
      const node = $(element);
      const isBold = (name: string) => name === 'b' || name === 'strong';
      const isItalic = (name: string) => name === 'i' || name === 'em';
      const doubled = node
        .parents(emphasis)
        .toArray()
        .some(
          (outer) =>
            (isBold(outer.tagName) && isBold(element.tagName)) ||
            (isItalic(outer.tagName) && isItalic(element.tagName)),
        );
      if (!node.text().trim() || doubled || element.tagName === 'u')
        node.replaceWith(node.contents());
    }
    // Headings are already bold.
    $('h1, h2, h3, h4, h5, h6')
      .find('b, strong')
      .each((_index, element) => {
        $(element).replaceWith($(element).contents());
      });
  }
}
