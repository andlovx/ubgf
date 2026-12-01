import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { ImageStore } from '../../server/src/ImageStore.js';
import { PageFile } from '../../server/src/PageFile.js';
import { PageStore } from '../../server/src/PageStore.js';
import { LegacyHtmlCleaner } from './LegacyHtmlCleaner.js';
import { MarkdownConverter } from './MarkdownConverter.js';
import { RatingDiagramConverter } from './RatingDiagramConverter.js';
import { SiteFetcher } from './SiteFetcher.js';

export interface ImportOptions {
  /** The old site's start page. */
  baseUrl: URL;
  pagesDir: string;
  imagesDir: string;
  /** Overwrite page files that already exist. */
  force: boolean;
  /** Report what would be done without writing any file. */
  dryRun: boolean;
}

/** What one run of the link import achieved. */
export interface LinkImportResult {
  /** Pages and documents imported in this run. */
  imported: number;
  /** Links to the old site that are still in the pages. */
  remaining: number;
}

interface MenuEntry {
  /** The link text in the old menu, used as the page title. */
  name: string;
  slug: string;
  url: URL;
}

/** How deep framesets inside framesets are followed. */
const MAX_FRAME_DEPTH = 3;

/**
 * Where the pages of an old-site folder go when they are imported as linked
 * pages, keyed by the folder's slug. A folder not listed here keeps its own
 * name; these ones belong with the menu page that links to them.
 */
const DIRECTORY_FOR_FOLDER: Record<string, string> = {
  statistikhistorik: 'pj-statistik',
  boards: 'braden',
};
/**
 * Old-site folders whose pages are never imported; links to them become plain
 * text. `XGMatches` holds interactive match replays that a script draws in the
 * browser: as Markdown they come out as little more than "Next Game".
 */
const SKIPPED_FOLDERS = new Set(['xgmatches']);
/** The directory for linked pages that lie in the old site's root. */
const ROOT_DIRECTORY = 'ovrigt';
const PAGE_EXTENSIONS = new Set(['', '.htm', '.html']);
/** Linked files, other than images, that are copied as they are. Never HTML or SVG. */
const FILE_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx']);
/** The folder inside the images directory where those files are kept. */
const FILES_FOLDER = 'files';
const MAX_NAME_LENGTH = 90;

/**
 * Imports the old site in two ways.
 *
 * `run` imports the pages in the old site's left-hand menu. Each menu entry
 * becomes one Markdown page named after the entry, and the images on those
 * pages are downloaded to the images directory.
 *
 * `importLinks` then goes one step further out. It scans every Markdown page
 * for links to the old site, imports what they point to (pages into sub
 * directories, documents and images as files) and rewrites the links to the
 * new addresses. What the newly imported pages link to stays on the old site
 * until `importLinks` is run again, so each run reaches one level deeper.
 */
export class SiteImporter {
  private readonly fetcher = new SiteFetcher();
  private readonly converter = new MarkdownConverter();
  /** Old image address to new address, so each image is downloaded once. */
  private readonly images = new Map<string, string>();
  private readonly warnings: string[] = [];
  private menu: MenuEntry[] = [];

  constructor(private readonly options: ImportOptions) {}

  /** "Hall of Fame" becomes "hall-of-fame", "Bräden" becomes "braden". */
  static slugify(name: string): string {
    return name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // å, ä and ö lose their marks
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async run(): Promise<void> {
    const { options } = this;
    this.menu = await this.readMenu();
    console.log(`Found ${this.menu.length} menu entries on ${options.baseUrl.href}\n`);

    for (const entry of this.menu) {
      const file = path.join(options.pagesDir, `${entry.slug}.md`);
      if (!options.force && (await SiteImporter.exists(file))) {
        console.log(`  skip  ${entry.slug}.md (exists; use --force to overwrite)`);
        continue;
      }
      try {
        const markdown = await this.importEntry(entry);
        if (!options.dryRun) {
          await fs.mkdir(options.pagesDir, { recursive: true });
          const source = {
            title: entry.name,
            visibility: 'public' as const,
            markdown,
          };
          await fs.writeFile(file, PageFile.serialize(source), 'utf8');
        }
        console.log(`  page  ${entry.slug}.md  "${entry.name}"  (${markdown.length} characters)`);
      } catch (err) {
        this.warnings.push(`${entry.name}: ${(err as Error).message}`);
        console.log(`  FAIL  ${entry.slug}.md  "${entry.name}"`);
      }
    }

    console.log(`\n${this.images.size} images ${options.dryRun ? 'found' : 'downloaded'}.`);
    this.printWarnings();
  }

  /**
   * Imports everything the Markdown pages link to on the old site, and points
   * the links to the imported copies.
   */
  async importLinks(): Promise<LinkImportResult> {
    const { options } = this;
    this.menu = await this.readMenu();

    // 1. Collect the link targets, each once.
    const targets = new Map<string, URL>();
    const scanned = await this.markdownFiles();
    for (const file of scanned) {
      for (const [address] of (await fs.readFile(file, 'utf8')).matchAll(this.linkPattern())) {
        const url = SiteImporter.parse(address);
        if (url) targets.set(SiteImporter.key(url), url);
      }
    }
    console.log(
      `Found ${targets.size} different links to the old site in ${scanned.length} pages\n`,
    );

    // 2. Import each target. `imported` maps a target to its new address.
    const imported = new Map<string, string>();
    const slugs = new Set<string>();
    const count = { pages: 0, kept: 0, files: 0, failed: 0, skipped: 0 };
    for (const [key, url] of [...targets].sort(([a], [b]) => a.localeCompare(b))) {
      if (SiteImporter.isSkipped(url)) {
        count.skipped++;
        continue;
      }
      const entry = this.menuEntryFor(url);
      const extension = path.posix.extname(url.pathname).toLowerCase();
      try {
        if (entry) {
          imported.set(key, `/p/${entry.slug}`);
        } else if (RatingDiagramConverter.matches(url)) {
          imported.set(key, `/p/${await this.importRatingDiagram(url)}`);
          count.pages++;
        } else if (PAGE_EXTENSIONS.has(extension)) {
          const slug = SiteImporter.linkedSlug(url, slugs);
          const file = `${path.join(options.pagesDir, ...slug.split('/'))}.md`;
          if (!options.force && (await SiteImporter.exists(file))) {
            count.kept++;
          } else {
            const markdown = this.converter.convert(
              await this.loadDocument(SiteImporter.plain(url), 0),
            );
            if (!markdown.trim()) throw new Error('the page has no content');
            const title = SiteImporter.titleOf(markdown, slug);
            if (!options.dryRun) {
              await fs.mkdir(path.dirname(file), { recursive: true });
              const source = { title, visibility: 'public' as const, markdown };
              await fs.writeFile(file, PageFile.serialize(source), 'utf8');
            }
            count.pages++;
            console.log(`  page  ${slug}.md  "${title}"`);
          }
          imported.set(key, `/p/${slug}`);
        } else if (FILE_EXTENSIONS.has(extension)) {
          imported.set(key, await this.importFile(url));
          count.files++;
        } else {
          const address = await this.importImage(url);
          if (address !== url.href) imported.set(key, address);
          else count.failed++;
        }
      } catch (err) {
        count.failed++;
        // A missing page is not worth a warning: its links are removed below.
        if (!this.fetcher.missing.has(SiteImporter.plain(url).href)) {
          this.warnings.push(`${url.href}: ${(err as Error).message}`);
        }
      }
    }

    // 3. Point the links to the imported copies, in the old pages and the new ones.
    // A link whose target no longer exists on the old site cannot be imported:
    // it is dead there too, so it is turned into plain text. So is a link into
    // a skipped folder.
    const isDead = (address: string) => {
      const url = SiteImporter.parse(address);
      return (
        url !== undefined &&
        this.isOldSite(url) &&
        (SiteImporter.isSkipped(url) || this.fetcher.missing.has(SiteImporter.plain(url).href))
      );
    };
    let rewritten = 0;
    let remaining = 0;
    let unlinked = 0;
    for (const file of options.dryRun ? scanned : await this.markdownFiles()) {
      const text = await fs.readFile(file, 'utf8');
      const updated = SiteImporter.unlink(text, isDead, () => unlinked++).replace(
        this.linkPattern(),
        (address) => {
          const url = SiteImporter.parse(address);
          const replacement = url && imported.get(SiteImporter.key(url));
          if (replacement) rewritten++;
          else remaining++;
          return replacement ?? address;
        },
      );
      if (updated !== text && !options.dryRun) await fs.writeFile(file, updated, 'utf8');
    }

    console.log(
      `\n${count.pages} pages imported, ${count.kept} already there, ${count.files} documents and ` +
        `${this.images.size} images copied, ${count.failed} failed, ${count.skipped} skipped.`,
    );
    console.log(`${rewritten} links now point to this site.`);
    if (unlinked > 0) {
      console.log(
        `${unlinked} links to missing or skipped pages on the old site were turned into text.`,
      );
    }
    if (!options.dryRun) {
      console.log(
        `${remaining} links to the old site remain` +
          (remaining > 0 ? ': those on the newly imported pages, and failed ones.' : '.'),
      );
    }
    this.printWarnings();
    this.warnings.length = 0;
    return { imported: count.pages + count.files, remaining };
  }

  /**
   * Removes the links for which `isDead` says so, keeping their text: Markdown
   * `[text](address)` and HTML `<a href="address">text</a>`. A dead image is
   * removed altogether, and so is a link left with nothing to click on.
   */
  private static unlink(
    text: string,
    isDead: (address: string) => boolean,
    onUnlink: () => void,
  ): string {
    const title = String.raw`(?:\s+"[^"]*")?`;
    const image = String.raw`!\[[^\]]*\]\([^)\s]*${title}\)`;
    const drop = (all: string, address: string, keep: string) => {
      if (!isDead(address)) return all;
      onUnlink();
      return keep;
    };
    return (
      text
        // A linked image, [![alt](picture)](address): the picture stays when the link goes.
        .replace(
          new RegExp(String.raw`\[(${image})\]\(([^)\s]+)${title}\)`, 'g'),
          (all, picture: string, address: string) => drop(all, address, picture),
        )
        .replace(
          new RegExp(String.raw`(!?)\[([^\][]*)\]\(([^)\s]+)${title}\)`, 'g'),
          (all, bang: string, label: string, address: string) =>
            drop(all, address, bang ? '' : label),
        )
        .replace(
          /<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g,
          (all, address: string, label: string) => drop(all, address, label),
        )
        .replace(/<img\s[^>]*?src="([^"]+)"[^>]*>/g, (all, address: string) =>
          drop(all, address, ''),
        )
        // A link whose picture was removed has nothing left to click on.
        // `(?<!!)` keeps it from matching inside an image without a description, `![](picture)`.
        .replace(/(?<!!)\[\]\([^)\s]*\)/g, '')
    );
  }

  /**
   * Removes every link to the old site that is still in the pages, keeping the
   * link text and dropping images. Meant as the last step, once `importLinks`
   * has imported all it can: what is left cannot be imported.
   */
  async unlinkRemaining(): Promise<void> {
    const removed = new Map<string, number>();
    const isOld = (address: string) => {
      const url = SiteImporter.parse(address);
      if (!url || !this.isOldSite(url)) return false;
      const key = SiteImporter.key(url);
      removed.set(key, (removed.get(key) ?? 0) + 1);
      return true;
    };
    let pages = 0;
    for (const file of await this.markdownFiles()) {
      const text = await fs.readFile(file, 'utf8');
      const updated = SiteImporter.unlink(text, isOld, () => undefined);
      if (updated === text) continue;
      pages++;
      if (!this.options.dryRun) await fs.writeFile(file, updated, 'utf8');
    }
    const total = [...removed.values()].reduce((sum, count) => sum + count, 0);
    console.log(
      `Removed ${total} links to ${removed.size} addresses on the old site, in ${pages} pages.`,
    );
    // Grouped by folder, so a long list stays readable.
    const folders = new Map<string, number>();
    for (const key of removed.keys()) {
      const parts = key.split('/').filter(Boolean);
      const folder =
        parts.length > 1 ? `${parts.slice(0, Math.min(2, parts.length - 1)).join('/')}/…` : key;
      folders.set(folder, (folders.get(folder) ?? 0) + 1);
    }
    for (const [folder, count] of [...folders].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(count).padStart(4)}  ${folder}`);
    }
  }

  /**
   * A link target in page text that leads to the old site: in Markdown
   * `](address)`, or in HTML `href="address"` and `src="address"`. Addresses
   * that are only mentioned in the text are left alone.
   */
  private linkPattern(): RegExp {
    const host = this.options.baseUrl.host.replace(/^www\./, '').replace(/[.]/g, '\\.');
    return new RegExp(`(?<=\\]\\(|href="|src=")https?://(?:www\\.)?${host}/[^)\\s"'<>]*`, 'g');
  }

  private static parse(address: string): URL | undefined {
    try {
      return new URL(address);
    } catch {
      return undefined;
    }
  }

  /** Whether the address lies in one of the `SKIPPED_FOLDERS`. */
  private static isSkipped(url: URL): boolean {
    const folder = SiteImporter.key(url).split('/').filter(Boolean)[0] ?? '';
    return SKIPPED_FOLDERS.has(folder.toLowerCase());
  }

  /** The address without its query and fragment: the old pages ignore both. */
  private static plain(url: URL): URL {
    return new URL(url.pathname, url);
  }

  /** What identifies a link target: two addresses with the same key are the same file. */
  private static key(url: URL): string {
    try {
      return decodeURIComponent(url.pathname);
    } catch {
      return url.pathname;
    }
  }

  /**
   * The slug for a linked page: its folder on the old site becomes the sub
   * directory, and the rest of its path the name. `Statistikhistorik/Statistik_varen_26.htm`
   * becomes `pj-statistik/statistik-varen-26`. `taken` keeps two pages from getting the same slug.
   */
  private static linkedSlug(url: URL, taken: Set<string>): string {
    const parts = SiteImporter.key(url).split('/').filter(Boolean);
    const last = parts.pop() ?? '';
    const name = [...parts.slice(1), path.posix.parse(last).name].join('-');
    const folder = parts.length > 0 ? SiteImporter.slugify(parts[0]!) : '';
    const directory = (DIRECTORY_FOR_FOLDER[folder] ?? folder) || ROOT_DIRECTORY;
    const stem = SiteImporter.slugify(name).slice(0, MAX_NAME_LENGTH).replace(/-+$/, '') || 'sida';

    let slug = `${directory}/${stem}`;
    for (let attempt = 2; taken.has(slug); attempt++) slug = `${directory}/${stem}-${attempt}`;
    taken.add(slug);
    if (!PageStore.isValidSlug(slug))
      throw new Error(`cannot make a page name from ${url.pathname}`);
    return slug;
  }

  /** A page's first heading, or failing that its file name, as its title. */
  private static titleOf(markdown: string, slug: string): string {
    const heading = /^#{1,3} +(.+)$/m.exec(markdown)?.[1] ?? '';
    const text = heading
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links and images: keep their text
      .replace(/[*_`\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) return text.slice(0, 120);
    const name = slug.split('/').pop()!.replace(/-/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  /** Every Markdown file in the pages directory and its sub directories. */
  private async markdownFiles(): Promise<string[]> {
    const { pagesDir } = this.options;
    const names = await fs.readdir(pagesDir, { recursive: true });
    return names
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => path.join(pagesDir, name));
  }

  private menuEntryFor(target: URL): MenuEntry | undefined {
    const same = (a: URL, b: URL) => a.pathname === b.pathname && a.search === b.search;
    const entry =
      this.menu.find(
        (candidate) => same(candidate.url, target) && candidate.url.hash === target.hash,
      ) ?? this.menu.find((candidate) => same(candidate.url, target) && !candidate.url.hash);
    return entry && this.isOldSite(entry.url) ? entry : undefined;
  }

  /** Imports a rating diagram as a page with a chart block, and returns its slug. */
  private async importRatingDiagram(url: URL): Promise<string> {
    const slug = RatingDiagramConverter.slug(url);
    const file = `${path.join(this.options.pagesDir, ...slug.split('/'))}.md`;
    if (!this.options.force && (await SiteImporter.exists(file))) return slug;
    // The data file is UTF-8, as the diagram page declares, and has no charset of its own.
    const bytes = await this.fetcher.bytes(RatingDiagramConverter.dataUrl(SiteImporter.plain(url)));
    const { title, markdown } = RatingDiagramConverter.convert(
      new TextDecoder('utf-8').decode(bytes),
    );
    if (!this.options.dryRun) {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(
        file,
        PageFile.serialize({ title, visibility: 'public', markdown }),
        'utf8',
      );
    }
    console.log(`  page  ${slug}.md  "${title}" (chart)`);
    return slug;
  }

  /** Copies a linked document from the old site and returns its new address. */
  private async importFile(url: URL): Promise<string> {
    const data = await this.fetcher.bytes(SiteImporter.plain(url));
    if (data.length > ImageStore.MAX_BYTES) throw new Error('larger than the upload limit');
    const { dir, name, ext } = path.posix.parse(SiteImporter.key(url));
    const stem = SiteImporter.slugify(`${dir}/${name}`)
      .slice(0, MAX_NAME_LENGTH)
      .replace(/-+$/, '');
    const file = `${stem || 'dokument'}${ext.toLowerCase()}`;
    if (!this.options.dryRun) {
      const folder = path.join(this.options.imagesDir, FILES_FOLDER);
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, file), data);
    }
    return `${ImageStore.URL_PREFIX}/${FILES_FOLDER}/${file}`;
  }

  private printWarnings(): void {
    if (this.warnings.length === 0) return;
    console.log(`\n${this.warnings.length} warnings:`);
    for (const warning of this.warnings) console.log(`  - ${warning}`);
  }

  private static async exists(file: string): Promise<boolean> {
    return fs.access(file).then(
      () => true,
      () => false,
    );
  }

  /** The old site is a frameset: its menu is the document in the frame named "left". */
  private async readMenu(): Promise<MenuEntry[]> {
    const { baseUrl } = this.options;
    const start = cheerio.load(await this.fetcher.html(baseUrl));
    const frame = start('frame[name="left"]').attr('src');
    const menuUrl = frame ? new URL(frame, baseUrl) : baseUrl;
    const $ = frame ? cheerio.load(await this.fetcher.html(menuUrl)) : start;

    const entries = new Map<string, MenuEntry>();
    $('a[href]').each((_index, element) => {
      const name = $(element).text().replace(/\s+/g, ' ').trim();
      const slug = SiteImporter.slugify(name);
      // Links without text, and a second link with the same name, are leftovers in the old menu.
      if (!PageStore.isValidSlug(slug) || entries.has(slug)) return;
      entries.set(slug, {
        name,
        slug,
        url: new URL($(element).attr('href')!, menuUrl),
      });
    });
    return [...entries.values()];
  }

  private async importEntry(entry: MenuEntry): Promise<string> {
    // Facebook, YouTube and the like: a page that just leads there.
    if (!this.isOldSite(entry.url)) {
      return `${entry.name} finns på en annan webbplats: [${entry.url.href}](${entry.url.href})\n`;
    }
    const html = await this.loadDocument(entry.url, 0);
    const markdown = this.converter.convert(html);
    if (!markdown.trim()) throw new Error('the page has no content');
    return markdown;
  }

  private isOldSite(url: URL): boolean {
    return url.host.replace(/^www\./, '') === this.options.baseUrl.host.replace(/^www\./, '');
  }

  /**
   * Returns the document's body as HTML, with links and images already
   * rewritten. A frameset is replaced by its frames' documents, one after the
   * other. A fragment in the address ("main.htm#kontakt") limits the result to
   * the part of the document from that anchor on.
   */
  private async loadDocument(requested: URL, depth: number): Promise<string> {
    const $ = cheerio.load(await this.fetcher.html(requested));
    // Addresses in the document are relative to where it really is.
    const url = new URL(this.fetcher.finalUrl(requested));
    url.hash = requested.hash;

    const frames = $('frame[src]').toArray();
    if (frames.length > 0) {
      if (depth >= MAX_FRAME_DEPTH) throw new Error(`${url.href}: framesets nested too deep`);
      const parts: string[] = [];
      for (const frame of frames) {
        parts.push(await this.loadDocument(new URL($(frame).attr('src')!, url), depth + 1));
      }
      return parts.join('\n<hr>\n');
    }

    new LegacyHtmlCleaner($).clean();
    // An embedded page (the calendar) cannot live in Markdown: link to it instead.
    $('iframe[src]').each((_index, element) => {
      const src = new URL($(element).attr('src')!, url);
      const link = $('<a>').attr('href', src.href).text(`Öppna innehållet på ${src.host}`);
      $(element).replaceWith($('<p>').append(link));
    });

    for (const element of $('img[src]').toArray()) {
      $(element).attr('src', await this.importImage(new URL($(element).attr('src')!, url)));
    }
    $('a[href]').each((_index, element) => {
      const href = this.rewriteLink($(element).attr('href')!, url);
      if (href) $(element).attr('href', href);
      else $(element).replaceWith($(element).contents());
    });

    const anchor = decodeURIComponent(url.hash.slice(1));
    if (anchor) {
      // Everything from the anchor on, in document order: the block holding the
      // anchor, what follows it, then what follows each of its ancestors.
      const target = $(`a[name="${anchor}"], [id="${anchor}"]`).first();
      if (target.length > 0) {
        const block = target.closest('h1, h2, h3, h4, h5, h6, p, div, li, td');
        const parts = [block.length > 0 ? block : target];
        for (let node = parts[0]!; node.length > 0 && !node.is('body'); node = node.parent()) {
          parts.push(
            ...node
              .nextAll()
              .toArray()
              .map((element) => $(element)),
          );
        }
        return parts.map((element) => $.html(element)).join('\n');
      }
      this.warnings.push(
        `${url.href}: the anchor "${anchor}" was not found; the whole page was imported`,
      );
    }
    return $('body').html() ?? '';
  }

  /**
   * Where a link on an old page should lead now: to the new page when it
   * points to an imported one, otherwise to its full address on the old site.
   * Returns undefined for links that cannot work on the new site.
   */
  private rewriteLink(href: string, pageUrl: URL): string | undefined {
    if (href.startsWith('#') || /^javascript:/i.test(href)) return undefined;
    let target: URL;
    try {
      target = new URL(href, pageUrl);
    } catch {
      return undefined;
    }
    if (!this.isOldSite(target)) return target.href;

    const entry = this.menuEntryFor(target);
    return entry ? `/p/${entry.slug}` : target.href;
  }

  /**
   * Downloads an image from the old site and returns its new address. An
   * image that cannot be imported keeps its old address and is reported.
   */
  private async importImage(url: URL): Promise<string> {
    if (!this.isOldSite(url)) return url.href;
    const known = this.images.get(url.href);
    if (known) return known;

    try {
      const data = await this.fetcher.bytes(url);
      const extension = ImageStore.extensionOf(data);
      if (!extension) throw new Error('not a PNG, JPEG, GIF or WebP image');
      if (data.length > ImageStore.MAX_BYTES) throw new Error('larger than the upload limit');

      // Named after its path on the old site, so importing again gives the same name.
      const { dir, name } = path.posix.parse(decodeURIComponent(url.pathname));
      const stem = SiteImporter.slugify(`${dir}/${name}`).slice(0, 90).replace(/-+$/, '') || 'bild';
      const file = `${stem}.${extension}`;
      if (!this.options.dryRun) {
        await fs.mkdir(this.options.imagesDir, { recursive: true });
        await fs.writeFile(path.join(this.options.imagesDir, file), data);
      }
      const address = `${ImageStore.URL_PREFIX}/${file}`;
      this.images.set(url.href, address);
      return address;
    } catch (err) {
      this.warnings.push(`image ${url.href}: ${(err as Error).message}`);
      return url.href;
    }
  }
}
