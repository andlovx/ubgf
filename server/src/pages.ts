import fs from 'node:fs/promises';
import path from 'node:path';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import YAML from 'yaml';
import type { User } from './db.js';

/** Who may read a page. `admins` doubles as the draft state. */
export const VISIBILITIES = ['public', 'users', 'admins'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export interface PageSource {
  title: string;
  visibility: Visibility;
  markdown: string;
}

export interface Page extends PageSource {
  slug: string;
  html: string;
  updatedAt: string;
}

/**
 * Slugs are the file names, so this pattern is also what keeps page paths
 * inside the pages directory. Do not loosen it to allow dots or slashes.
 */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidSlug(slug: string): boolean {
  return slug.length <= 100 && SLUG_PATTERN.test(slug);
}

export function isVisibility(value: unknown): value is Visibility {
  return VISIBILITIES.includes(value as Visibility);
}

export function canView(visibility: Visibility, user: User | undefined): boolean {
  if (visibility === 'public') return true;
  if (visibility === 'users') return user !== undefined;
  return user?.role === 'admin';
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'input'],
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    img: ['src', 'alt', 'title', 'width', 'height'],
    input: ['type', 'checked', 'disabled'],
    code: ['class'],
    th: ['align'],
    td: ['align'],
  },
};

/** Markdown to HTML. Output is sanitized, so it is safe to inject into the client. */
export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false, gfm: true });
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** Splits a page file into its YAML front matter and markdown body. */
export function parsePageFile(text: string, slug: string): PageSource {
  let meta: Record<string, unknown> = {};
  let markdown = text;
  const match = FRONT_MATTER.exec(text);
  if (match) {
    const parsed: unknown = YAML.parse(match[1]!);
    if (parsed && typeof parsed === 'object') meta = parsed as Record<string, unknown>;
    markdown = text.slice(match[0].length);
  }
  return {
    title: typeof meta.title === 'string' && meta.title ? meta.title : slug,
    // An unknown or missing visibility must not accidentally publish a page.
    visibility: isVisibility(meta.visibility) ? meta.visibility : 'admins',
    markdown,
  };
}

export function serializePageFile(source: PageSource): string {
  const meta = YAML.stringify({ title: source.title, visibility: source.visibility });
  return `---\n${meta}---\n${source.markdown}`;
}

interface CacheEntry {
  mtimeMs: number;
  page: Page;
}

/**
 * Pages live as `<slug>.md` files. Rendered pages are cached in memory and
 * revalidated against the file's mtime on every read, so files edited outside
 * the application (an editor, git pull) are picked up without a restart.
 */
export class PageStore {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly dir: string) {}

  private file(slug: string): string {
    if (!isValidSlug(slug)) throw new Error(`Invalid page slug: ${slug}`);
    return path.join(this.dir, `${slug}.md`);
  }

  async get(slug: string): Promise<Page | undefined> {
    if (!isValidSlug(slug)) return undefined;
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

    const source = parsePageFile(await fs.readFile(file, 'utf8'), slug);
    const page: Page = {
      slug,
      ...source,
      html: renderMarkdown(source.markdown),
      updatedAt: new Date(mtimeMs).toISOString(),
    };
    this.cache.set(slug, { mtimeMs, page });
    return page;
  }

  async list(): Promise<Page[]> {
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return [];
    }
    const slugs = names
      .filter((name) => name.endsWith('.md'))
      .map((name) => name.slice(0, -'.md'.length))
      .filter(isValidSlug);
    const pages = await Promise.all(slugs.map((slug) => this.get(slug)));
    return pages
      .filter((page) => page !== undefined)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  async save(slug: string, source: PageSource): Promise<Page> {
    const file = this.file(slug);
    await fs.mkdir(this.dir, { recursive: true });
    // Write-then-rename so readers never see a half-written page.
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, serializePageFile(source), 'utf8');
    await fs.rename(temp, file);
    this.cache.delete(slug);
    return (await this.get(slug))!;
  }

  async delete(slug: string): Promise<boolean> {
    if (!isValidSlug(slug)) return false;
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
