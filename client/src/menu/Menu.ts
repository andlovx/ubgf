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
export class Menu {
  readonly main: MenuLink[];
  readonly other: MenuLink[];

  /** `pages` are the pages the visitor may see; the home page is reached through the logo. */
  constructor(pages: PageSummary[], settings: Settings) {
    // Pages in sub directories are reached through links on other pages, not through the menu.
    const listed = pages.filter(
      (page) => page.slug !== settings.home_page && !page.slug.includes('/'),
    );
    const order = Menu.slugs(settings.main_menu);
    // A slug in the setting that names no visible page is skipped.
    const main = order
      .map((slug) => listed.find((page) => page.slug === slug))
      .filter((page) => page !== undefined);

    this.main = main.map(Menu.link);
    const rest = listed.filter((page) => !main.includes(page));
    // The setting may also name the home page, which leads to the site's root.
    const home = pages.find((page) => page.slug === settings.home_page);
    const first = Menu.slugs(settings.footer_menu)
      .map((slug) => (slug === settings.home_page ? home : rest.find((page) => page.slug === slug)))
      .filter((page) => page !== undefined);
    this.other = [...first, ...rest.filter((page) => !first.includes(page))].map((page) =>
      page === home ? { ...Menu.link(page), to: '/', external: false } : Menu.link(page),
    );
  }

  /** The `main_menu` and `footer_menu` settings are comma-separated lists of page slugs. */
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
