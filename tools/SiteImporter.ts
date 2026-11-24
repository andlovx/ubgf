import fs from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { ImageStore } from "../server/src/ImageStore.js";
import { PageFile } from "../server/src/PageFile.js";
import { PageStore } from "../server/src/PageStore.js";
import { LegacyHtmlCleaner } from "./LegacyHtmlCleaner.js";
import { MarkdownConverter } from "./MarkdownConverter.js";
import { SiteFetcher } from "./SiteFetcher.js";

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

interface MenuEntry {
  /** The link text in the old menu, used as the page title. */
  name: string;
  slug: string;
  url: URL;
}

/** How deep framesets inside framesets are followed. */
const MAX_FRAME_DEPTH = 3;

/**
 * Imports the pages in the old site's left-hand menu.
 *
 * Each menu entry becomes one Markdown page named after the entry. The images
 * on those pages are downloaded to the images directory. Links between the
 * imported pages point to the new pages; every other link, and the pages
 * behind it, stays on the old site.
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
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "") // å, ä and ö lose their marks
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  async run(): Promise<void> {
    const { options } = this;
    this.menu = await this.readMenu();
    console.log(
      `Found ${this.menu.length} menu entries on ${options.baseUrl.href}\n`,
    );

    for (const entry of this.menu) {
      const file = path.join(options.pagesDir, `${entry.slug}.md`);
      if (!options.force && (await SiteImporter.exists(file))) {
        console.log(
          `  skip  ${entry.slug}.md (exists; use --force to overwrite)`,
        );
        continue;
      }
      try {
        const markdown = await this.importEntry(entry);
        if (!options.dryRun) {
          await fs.mkdir(options.pagesDir, { recursive: true });
          const source = {
            title: entry.name,
            visibility: "public" as const,
            markdown,
          };
          await fs.writeFile(file, PageFile.serialize(source), "utf8");
        }
        console.log(
          `  page  ${entry.slug}.md  "${entry.name}"  (${markdown.length} characters)`,
        );
      } catch (err) {
        this.warnings.push(`${entry.name}: ${(err as Error).message}`);
        console.log(`  FAIL  ${entry.slug}.md  "${entry.name}"`);
      }
    }

    console.log(
      `\n${this.images.size} images ${options.dryRun ? "found" : "downloaded"}.`,
    );
    if (this.warnings.length > 0) {
      console.log(`\n${this.warnings.length} warnings:`);
      for (const warning of this.warnings) console.log(`  - ${warning}`);
    }
    if (options.dryRun) console.log("\nDry run: no files were written.");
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
    const frame = start('frame[name="left"]').attr("src");
    const menuUrl = frame ? new URL(frame, baseUrl) : baseUrl;
    const $ = frame ? cheerio.load(await this.fetcher.html(menuUrl)) : start;

    const entries = new Map<string, MenuEntry>();
    $("a[href]").each((_index, element) => {
      const name = $(element).text().replace(/\s+/g, " ").trim();
      const slug = SiteImporter.slugify(name);
      // Links without text, and a second link with the same name, are leftovers in the old menu.
      if (!PageStore.isValidSlug(slug) || entries.has(slug)) return;
      entries.set(slug, {
        name,
        slug,
        url: new URL($(element).attr("href")!, menuUrl),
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
    if (!markdown.trim()) throw new Error("the page has no content");
    return markdown;
  }

  private isOldSite(url: URL): boolean {
    return (
      url.host.replace(/^www\./, "") ===
      this.options.baseUrl.host.replace(/^www\./, "")
    );
  }

  /**
   * Returns the document's body as HTML, with links and images already
   * rewritten. A frameset is replaced by its frames' documents, one after the
   * other. A fragment in the address ("main.htm#kontakt") limits the result to
   * the part of the document from that anchor on.
   */
  private async loadDocument(url: URL, depth: number): Promise<string> {
    const $ = cheerio.load(await this.fetcher.html(url));

    const frames = $("frame[src]").toArray();
    if (frames.length > 0) {
      if (depth >= MAX_FRAME_DEPTH)
        throw new Error(`${url.href}: framesets nested too deep`);
      const parts: string[] = [];
      for (const frame of frames) {
        parts.push(
          await this.loadDocument(
            new URL($(frame).attr("src")!, url),
            depth + 1,
          ),
        );
      }
      return parts.join("\n<hr>\n");
    }

    new LegacyHtmlCleaner($).clean();
    // An embedded page (the calendar) cannot live in Markdown: link to it instead.
    $("iframe[src]").each((_index, element) => {
      const src = new URL($(element).attr("src")!, url);
      const link = $("<a>")
        .attr("href", src.href)
        .text(`Öppna innehållet på ${src.host}`);
      $(element).replaceWith($("<p>").append(link));
    });

    for (const element of $("img[src]").toArray()) {
      $(element).attr(
        "src",
        await this.importImage(new URL($(element).attr("src")!, url)),
      );
    }
    $("a[href]").each((_index, element) => {
      const href = this.rewriteLink($(element).attr("href")!, url);
      if (href) $(element).attr("href", href);
      else $(element).replaceWith($(element).contents());
    });

    const anchor = decodeURIComponent(url.hash.slice(1));
    if (anchor) {
      // Everything from the anchor on, in document order: the block holding the
      // anchor, what follows it, then what follows each of its ancestors.
      const target = $(`a[name="${anchor}"], [id="${anchor}"]`).first();
      if (target.length > 0) {
        const block = target.closest("h1, h2, h3, h4, h5, h6, p, div, li, td");
        const parts = [block.length > 0 ? block : target];
        for (
          let node = parts[0]!;
          node.length > 0 && !node.is("body");
          node = node.parent()
        ) {
          parts.push(
            ...node
              .nextAll()
              .toArray()
              .map((element) => $(element)),
          );
        }
        return parts.map((element) => $.html(element)).join("\n");
      }
      this.warnings.push(
        `${url.href}: the anchor "${anchor}" was not found; the whole page was imported`,
      );
    }
    return $("body").html() ?? "";
  }

  /**
   * Where a link on an old page should lead now: to the new page when it
   * points to an imported one, otherwise to its full address on the old site.
   * Returns undefined for links that cannot work on the new site.
   */
  private rewriteLink(href: string, pageUrl: URL): string | undefined {
    if (href.startsWith("#") || /^javascript:/i.test(href)) return undefined;
    let target: URL;
    try {
      target = new URL(href, pageUrl);
    } catch {
      return undefined;
    }
    if (!this.isOldSite(target)) return target.href;

    const same = (a: URL, b: URL) =>
      a.pathname === b.pathname && a.search === b.search;
    const entry =
      this.menu.find(
        (candidate) =>
          same(candidate.url, target) && candidate.url.hash === target.hash,
      ) ??
      this.menu.find(
        (candidate) => same(candidate.url, target) && !candidate.url.hash,
      );
    return entry && this.isOldSite(entry.url)
      ? `/p/${entry.slug}`
      : target.href;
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
      if (!extension) throw new Error("not a PNG, JPEG, GIF or WebP image");
      if (data.length > ImageStore.MAX_BYTES)
        throw new Error("larger than the upload limit");

      // Named after its path on the old site, so importing again gives the same name.
      const { dir, name } = path.posix.parse(decodeURIComponent(url.pathname));
      const stem =
        SiteImporter.slugify(`${dir}/${name}`)
          .slice(0, 90)
          .replace(/-+$/, "") || "bild";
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
