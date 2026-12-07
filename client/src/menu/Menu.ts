import type { PageSummary, Settings } from '../api/types';
import { VISIBILITY_NAMES } from '../text/labels';

export interface MenuLink {
  /** A page's address, or for a page that redirects, the other site's address. */
  to: string;
  label: string;
  /** The link leads to another site (the page redirects there), and opens in a new tab. */
  external: boolean;
}

/**
 * The site's navigation, split in two. The main links are the pages named by
 * the `main_menu` setting, in that order; they sit in the header. All other
 * pages are secondary: in rows under the main menu on wide screens, and below a separator in
 * the menu drawer on narrow ones. They begin with those the `footer_menu`
 * setting names, in that order (the home page among them, if it is named,
 * leading to the site's root), and the rest follow in alphabetical order.
 * Pages in sub directories are in neither.
 */
/**
 * The main menu pages shown as views under the main menu while they or one of
 * their sub pages is shown: the name the page itself has there, and its sub
 * pages in order. Other sub directories, such as the tournaments under
 * Turneringar, are collections reached through links.
 */
const VIEWS: Record<string, { label: string; pages: string[] }> = {
  rankinglista: { label: 'Lista', pages: ['diagram', 'ratinghistorik'] },
  poangjakten: { label: 'Ställning', pages: ['historik'] },
};

export class Menu {
  readonly main: MenuLink[];
  readonly other: MenuLink[];
  /** The pages the visitor may see, kept for `subpages`. */
  private readonly pages: PageSummary[];

  /** `pages` are the pages the visitor may see; the home page is reached through the logo. */
  constructor(pages: PageSummary[], settings: Settings) {
    this.pages = pages;
    // Pages in sub directories, and those the `hidden_pages` setting names, are reached
    // through links on other pages, not through the menu.
    const hidden = Menu.slugs(settings.hidden_pages ?? '');
    const listed = pages.filter(
      (page) =>
        page.slug !== settings.home_page && !page.slug.includes('/') && !hidden.includes(page.slug),
    );
    // The settings may also name the home page, which leads to the site's root.
    const home = pages.find((page) => page.slug === settings.home_page);
    const homeLink = (page: PageSummary): MenuLink =>
      page === home ? { ...Menu.link(page), to: '/', external: false } : Menu.link(page);
    const find = (slug: string) =>
      slug === settings.home_page ? home : listed.find((page) => page.slug === slug);

    // A slug in the setting that names no visible page is skipped.
    const main = Menu.slugs(settings.main_menu)
      .map(find)
      .filter((page) => page !== undefined);
    this.main = main.map(homeLink);

    const rest = listed.filter((page) => !main.includes(page));
    const first = Menu.slugs(settings.footer_menu)
      .map(find)
      .filter((page): page is PageSummary => page !== undefined && !main.includes(page));
    this.other = [...first, ...rest.filter((page) => !first.includes(page))].map(homeLink);
  }

  /**
   * The views of the main menu page that the page at `path` belongs to (VIEWS),
   * such as Ranking's: the page itself first, as Lista, then Diagram and Historik.
   */
  section(path: string): MenuLink[] {
    const owner = this.main.find(
      (link) => !link.external && (path === link.to || path.startsWith(`${link.to}/`)),
    );
    if (!owner) return [];
    const slug = owner.to.slice('/p/'.length);
    const views = VIEWS[slug];
    if (!views) return [];
    // A sub page the visitor may not see, or that does not exist, is left out.
    const subpages = views.pages
      .map((name) => this.pages.find((page) => page.slug === `${slug}/${name}`))
      .filter((page) => page !== undefined)
      .map(Menu.link);
    return subpages.length === 0 ? [] : [{ ...owner, label: views.label }, ...subpages];
  }

  /** The `main_menu`, `footer_menu` and `hidden_pages` settings are comma-separated lists of page slugs. */
  static slugs(setting: string): string[] {
    return [
      ...new Set(
        setting
          .split(',')
          .map((slug) => slug.trim())
          .filter(Boolean),
      ),
    ];
  }

  private static link(page: PageSummary): MenuLink {
    return {
      to: page.redirect ?? `/p/${page.slug}`,
      external: page.redirect !== undefined,
      // Pages that not everyone can see say so, for those who can.
      label:
        page.visibility === 'public'
          ? page.title
          : `${page.title} (${VISIBILITY_NAMES[page.visibility]})`,
    };
  }
}
