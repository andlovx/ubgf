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
}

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
    if (cached?.mtimeMs === mtimeMs) return cached.page;

    const source = PageFile.parse(await fs.readFile(file, 'utf8'), slug);
    const page: Page = {
      slug,
      ...source,
      html: this.renderer.render(source.markdown),
      updatedAt: new Date(mtimeMs).toISOString(),
    };
    this.cache.set(slug, { mtimeMs, page });
    return page;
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
