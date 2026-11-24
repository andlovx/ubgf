import type { CheerioAPI } from "cheerio";

/** `<font size>` values that the old pages use for headings, and the heading each becomes. */
const HEADING_FOR_FONT_SIZE: Record<number, string> = {
  6: "h1",
  5: "h2",
  4: "h3",
};
const MAX_HEADING_LENGTH = 100;
/** Images declared at most this many pixels wide and high are bullets and icons, not content. */
const MAX_DECORATION_SIZE = 40;

/**
 * Prepares a page of the old site for conversion to Markdown. The old pages
 * were written in a 1990s style, where presentation stands in for structure:
 * a heading is a paragraph in a large bold font, a bullet is a small image.
 * This class turns that back into structure and drops what is only decoration.
 */
export class LegacyHtmlCleaner {
  constructor(private readonly $: CheerioAPI) {}

  clean(): void {
    this.$("script, style, noscript, #google_translate_element").remove();
    this.dropDecorativeImages();
    this.promoteHeadings();
    this.simplifyEmphasis();
  }

  private dropDecorativeImages(): void {
    const { $ } = this;
    $("img").each((_index, element) => {
      const width = Number($(element).attr("width"));
      const height = Number($(element).attr("height"));
      if (
        width > 0 &&
        height > 0 &&
        Math.max(width, height) <= MAX_DECORATION_SIZE
      ) {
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
    $("p, div").each((_index, element) => {
      const block = $(element);
      const text = block.text().replace(/\s+/g, " ").trim();
      if (!text || text.length > MAX_HEADING_LENGTH) return;
      if (
        block.find("a[href], table, p, div, ul, ol, h1, h2, h3, h4, h5, h6")
          .length > 0
      )
        return;
      if (block.parents("h1, h2, h3, h4, h5, h6").length > 0) return;

      let size = 0;
      let covered = 0;
      block.find("font[size]").each((_fontIndex, font) => {
        const fontSize = Number($(font).attr("size"));
        if (!(fontSize in HEADING_FOR_FONT_SIZE)) return;
        // A large font nested inside another large one must not be counted twice.
        if (
          $(font)
            .parents("font[size]")
            .filter(
              (_i, outer) =>
                Number($(outer).attr("size")) in HEADING_FOR_FONT_SIZE,
            ).length > 0
        ) {
          return;
        }
        size = Math.max(size, fontSize);
        covered += $(font).text().replace(/\s+/g, " ").trim().length;
      });
      if (size === 0 || covered < text.length * 0.6) return;

      const images = block
        .find("img")
        .toArray()
        .map((image) => $.html(image))
        .join("");
      const tag = HEADING_FOR_FONT_SIZE[size]!;
      // The heading keeps its text only; an emblem beside it follows as its own paragraph.
      block.replaceWith(
        `<${tag}>${$("<div>").text(text).html()}</${tag}>${images ? `<p>${images}</p>` : ""}`,
      );
    });
  }

  /** Removes emphasis that would turn into stray asterisks: around nothing, or doubled. */
  private simplifyEmphasis(): void {
    const { $ } = this;
    const emphasis = "b, strong, i, em, u";
    // Innermost first, so that emptied wrappers are caught in the same pass.
    for (const element of $(emphasis).toArray().reverse()) {
      const node = $(element);
      const isBold = (name: string) => name === "b" || name === "strong";
      const isItalic = (name: string) => name === "i" || name === "em";
      const doubled = node
        .parents(emphasis)
        .toArray()
        .some(
          (outer) =>
            (isBold(outer.tagName) && isBold(element.tagName)) ||
            (isItalic(outer.tagName) && isItalic(element.tagName)),
        );
      if (!node.text().trim() || doubled || element.tagName === "u")
        node.replaceWith(node.contents());
    }
    // Headings are already bold.
    $("h1, h2, h3, h4, h5, h6")
      .find("b, strong")
      .each((_index, element) => {
        $(element).replaceWith($(element).contents());
      });
  }
}
