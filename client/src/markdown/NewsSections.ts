/**
 * A list of news (`<div class="news">`, as on the page Arkiv), or any part of a
 * page in `<div class="sections">` (Ranking's Historik), divided into
 * sections by its headings (`###`, such as the years). The page shows one of
 * them at a time, with a row of them above it to choose from.
 */
export class NewsSections {
  /** The search parameter that names the section shown, such as `?ar=2024`. */
  static readonly PARAM = 'ar';

  /** The names of the sections of the news list in a page's HTML, in order; none without one. */
  static names(html: string): string[] {
    const start = html.search(/<div class="(news|sections)">/);
    if (start < 0) return [];
    const parser = new DOMParser();
    return [...html.slice(start).matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)]
      .map((match) => parser.parseFromString(match[1]!, 'text/html').body.textContent?.trim() ?? '')
      .filter(Boolean);
  }

  /**
   * Shows only the section `name` of each news list (or `sections`) in `container`: its heading
   * and what follows it up to the next heading. Undefined shows them all.
   */
  static show(container: HTMLElement, name: string | undefined): void {
    container.querySelectorAll('.news, .sections').forEach((news) => {
      let current: string | undefined;
      for (const element of Array.from(news.children)) {
        if (element.tagName === 'H3') current = element.textContent?.trim();
        (element as HTMLElement).hidden = name !== undefined && current !== name;
      }
    });
  }
}
