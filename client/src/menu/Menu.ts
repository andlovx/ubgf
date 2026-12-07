import type { PageSummary, Settings } from '../api/types';
import { VISIBILITY_NAMES } from '../text/labels';

export interface MenuLink {
  /** A page's address, or for a page that redirects, the other site's address. */
  to: string;
  label: string;
  /** The link leads to another site (the page redirects there), and opens in a new tab. */
  external: boolean;
}

interface Views {
  /** The name the main menu page itself has among its views. */
  label: string;
  /** Its sub pages, by their names in its directory, in order. */
  pages: string[];
  /** Other pages that belong to one of the views, by the view's name: they mark it. */
  belongs?: Record<string, RegExp[]>;
}

/**
 * The main menu pages shown as views under the main menu while they, one of
 * their sub pages, or a page that belongs to one is shown. Other sub
 * directories, such as the tournaments under Turneringar, are collections
 * reached through links.
 */
const VIEWS: Record<string, Views> = {
  rankinglista: { label: 'Lista', pages: ['diagram', 'ratinghistorik', 'spelare'] },
  poangjakten: {
    label: 'Ställning',
    pages: ['historik'],
    // The seasons Historik links to: their standings and their Thursday tournaments.
    belongs: {
      historik: [
        /^\/p\/pj-statistik\//,
        /^\/p\/turneringar\/\d{4}-jaktindex-/,
        /^\/p\/pj\/pj\d{4}-jakt[vh]\d{2}index$/,
        /^\/p\/pj-div\/jakt[vh]\d{2}index$/,
      ],
    },
  },
};

/** The views of a main menu page, and the one the page shown is or belongs to. */
export interface Section {
  owner: MenuLink;
  views: MenuLink[];
  /** The address of the view to mark. */
  current: string;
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
   * The views of the main menu page that the page at `path` is, or belongs to
   * (VIEWS), such as Ranking's: the page itself first, as Lista, then Diagram
   * and Historik.
   */
  section(path: string): Section | undefined {
    for (const owner of this.main) {
      const links = this.views(owner);
      if (links.length === 0) continue;
      if (path === owner.to || path.startsWith(`${owner.to}/`)) {
        return { owner, views: links, current: path };
      }
      const belongs = VIEWS[owner.to.slice('/p/'.length)]?.belongs ?? {};
      for (const [name, patterns] of Object.entries(belongs)) {
        if (patterns.some((pattern) => pattern.test(path))) {
          return { owner, views: links, current: `${owner.to}/${name}` };
        }
      }
    }
    return undefined;
  }

  /**
   * The views of a main menu link (VIEWS), the page itself first under the name it
   * has there; none for a page without views.
   */
  views(owner: MenuLink): MenuLink[] {
    const slug = owner.to.slice('/p/'.length);
    const views = VIEWS[slug];
    if (owner.external || !views) return [];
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
