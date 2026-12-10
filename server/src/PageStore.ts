import fs from 'node:fs/promises';
import path from 'node:path';
import { MarkdownRenderer } from './MarkdownRenderer.js';
import { PageFile, type PageSource } from './PageFile.js';

export interface Page extends PageSource {
  slug: string;
  html: string;
  updatedAt: string;
}

interface CacheEntry {
  mtimeMs: number;
  page: Page;
  /** The pages it shows part of (a `nyheter` block), with their mtimes when it was rendered. */
  includes: { slug: string; mtimeMs: number | undefined }[];
  /** The oldest year of news it shows (the setting), when it was rendered. */
  newsUntil: string;
}

/**
 * A fenced block with the language `nyheter` shows the latest news from a list
 * of news in sections (the page Arkiv): the first section, without its heading,
 * and the sections after it down to the one the setting `home_news_until` names,
 * each under its heading.
 * The block may name the page; it is `arkiv` when it is empty. So the home page
 * shows this year's news while they are written in one place, Arkiv.
 */
const NEWS_BLOCK = /^```nyheter[ \t]*\n([\s\S]*?)^```[ \t]*$/m;
const NEWS_PAGE = 'arkiv';

/** One part of a slug: lower-case letters and digits, with single hyphens between them. */
const SEGMENT = '[a-z0-9]+(?:-[a-z0-9]+)*';
const MAX_SEGMENT_LENGTH = 100;

/**
 * A slug is a file name, or a directory and a file name: `regler` or
 * `pj-statistik/varen-2026`. Slugs become file paths, so this pattern is also
 * what keeps pages inside the pages directory. Do not loosen it to allow dots,
 * and do not let it accept more levels without revisiting `list`.
 */
const SLUG_PATTERN = new RegExp(`^${SEGMENT}(?:/${SEGMENT})?$`);

/**
 * Pages live as `<slug>.md` files, directly in the pages directory or one
 * directory down. Rendered pages are cached in memory and
 * revalidated against the file's mtime on every read, so files edited outside
 * the application (an editor, git pull) are picked up without a restart.
 */
export class PageStore {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly dir: string,
    readonly renderer = new MarkdownRenderer(),
    /** The oldest section of news the home page shows (`home_news_until`); empty: only the latest. */
    private readonly newsUntil: () => string = () => '',
  ) {}

  static isValidSlug(slug: string): boolean {
    return (
      SLUG_PATTERN.test(slug) && slug.split('/').every((part) => part.length <= MAX_SEGMENT_LENGTH)
    );
  }

  private file(slug: string): string {
    if (!PageStore.isValidSlug(slug)) throw new Error(`Invalid page slug: ${slug}`);
    return `${path.join(this.dir, ...slug.split('/'))}.md`;
  }

  /** The slugs of the page files directly in `dir`, each prefixed with `prefix`. */
  private static async slugsIn(dir: string, prefix: string): Promise<string[]> {
    let names: string[];
    try {
      names = await fs.readdir(dir);
    } catch (err) {
      // Missing, or (for a sub directory) not a directory after all.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw err;
      return [];
    }
    return names
      .filter((name) => name.endsWith('.md'))
      .map((name) => prefix + name.slice(0, -'.md'.length))
      .filter((slug) => PageStore.isValidSlug(slug));
  }

  async get(slug: string): Promise<Page | undefined> {
    if (!PageStore.isValidSlug(slug)) return undefined;
    const file = this.file(slug);

    let mtimeMs: number;
    try {
      mtimeMs = (await fs.stat(file)).mtimeMs;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      this.cache.delete(slug);
      return undefined;
    }

    const cached = this.cache.get(slug);
    const newsUntil = this.newsUntil();
    if (
      cached?.mtimeMs === mtimeMs &&
      cached.newsUntil === newsUntil &&
      (await this.unchanged(cached.includes))
    ) {
      return cached.page;
    }

    const source = PageFile.parse(await fs.readFile(file, 'utf8'), slug);
    const { markdown, includes } = await this.withNews(source.markdown, newsUntil);
    const page: Page = {
      slug,
      ...source,
      html: this.renderer.render(markdown),
      updatedAt: new Date(mtimeMs).toISOString(),
    };
    this.cache.set(slug, { mtimeMs, page, includes, newsUntil });
    return page;
  }

  private async mtimeOf(slug: string): Promise<number | undefined> {
    try {
      return (await fs.stat(this.file(slug))).mtimeMs;
    } catch {
      return undefined;
    }
  }

  private async unchanged(includes: CacheEntry['includes']): Promise<boolean> {
    for (const include of includes) {
      if ((await this.mtimeOf(include.slug)) !== include.mtimeMs) return false;
    }
    return true;
  }

  /**
   * Replaces a `nyheter` block with the news on the page it names, if that page is
   * public: its first section, then those after it down to the section `until`
   * (if it has one by that name), each under its heading, and then a link to the
   * section after the last shown. Only the Markdown that is rendered changes: the
   * page's own source keeps the block, so the editor shows it as written.
   */
  private async withNews(
    markdown: string,
    until: string,
  ): Promise<{ markdown: string; includes: CacheEntry['includes'] }> {
    const block = NEWS_BLOCK.exec(markdown);
    if (!block) return { markdown, includes: [] };
    const slug = block[1]!.trim() || NEWS_PAGE;
    if (!PageStore.isValidSlug(slug)) return { markdown, includes: [] };
    const mtimeMs = await this.mtimeOf(slug);
    let news = '';
    if (mtimeMs !== undefined) {
      const source = PageFile.parse(await fs.readFile(this.file(slug), 'utf8'), slug);
      if (source.visibility === 'public') news = PageStore.latestNews(slug, source.markdown, until);
    }
    return { markdown: markdown.replace(NEWS_BLOCK, () => news), includes: [{ slug, mtimeMs }] };
  }

  /** The news of the page `slug` the home page shows, as described at `withNews`. */
  static latestNews(slug: string, markdown: string, until: string): string {
    const sections = PageStore.sections(markdown);
    if (sections.length === 0) return '';
    const last = Math.max(
      0,
      sections.findIndex((section) => section.name === until.trim()),
    );
    const parts = sections
      .slice(0, last + 1)
      .map((section, index) =>
        index === 0 ? section.body : `### ${section.name}\n\n${section.body}`,
      );
    // Then a link to the section after, chosen on the page of news (NewsSections' `?ar=`).
    const older = sections[last + 1];
    if (older) {
      const href = `/p/${slug}?ar=${encodeURIComponent(older.name)}`;
      parts.push(`<p class="older"><a href="${href}">Äldre nyheter →</a></p>`);
    }
    return parts.join('\n\n');
  }

  /** The sections of a news list: each `###` heading's text and what follows it, up to the next. */
  static sections(markdown: string): { name: string; body: string }[] {
    const sections: { name: string; lines: string[] }[] = [];
    for (const line of markdown.split('\n')) {
      if (line.trim() === '</div>') break;
      if (line.startsWith('### ')) sections.push({ name: line.slice(4).trim(), lines: [] });
      else sections.at(-1)?.lines.push(line);
    }
    return sections.map(({ name, lines }) => ({ name, body: lines.join('\n').trim() }));
  }

  async list(): Promise<Page[]> {
    const top = await PageStore.slugsIn(this.dir, '');
    // Every other valid name in the pages directory may be a directory of pages.
    let names: string[] = [];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
    const nested = await Promise.all(
      names
        .filter((name) => PageStore.isValidSlug(name))
        .map((name) => PageStore.slugsIn(path.join(this.dir, name), `${name}/`)),
    );
    const pages = await Promise.all([...top, ...nested.flat()].map((slug) => this.get(slug)));
    return pages
      .filter((page) => page !== undefined)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  async save(slug: string, source: PageSource): Promise<Page> {
    const file = this.file(slug);
    await fs.mkdir(path.dirname(file), { recursive: true });
    // Write-then-rename so readers never see a half-written page.
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, PageFile.serialize(source), 'utf8');
    await fs.rename(temp, file);
    this.cache.delete(slug);
    return (await this.get(slug))!;
  }

  async delete(slug: string): Promise<boolean> {
    if (!PageStore.isValidSlug(slug)) return false;
    this.cache.delete(slug);
    try {
      await fs.unlink(this.file(slug));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return false;
    }
  }
}
