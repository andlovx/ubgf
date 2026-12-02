/** Fetches documents and files from the old site, politely and with the right text encoding. */
export class SiteFetcher {
  private lastRequest = 0;
  /**
   * Addresses that cannot be fetched, now or later: the old site answered
   * "forbidden" (403, a folder without an index page), "not found" (404) or
   * "gone" (410).
   */
  readonly missing = new Set<string>();
  /** For each address that was redirected, where it ended up. */
  private readonly finalUrls = new Map<string, URL>();

  /** `delayMs` is the pause kept between two requests, so the old server is not hammered. */
  constructor(private readonly delayMs = 250) {}

  /**
   * Decodes an HTML file. The old site mixes Windows-1252 and UTF-8 pages and
   * its server sends no charset. A file that is valid UTF-8 is read as UTF-8,
   * whatever it declares: some pages declare nothing, and some declare
   * ISO-8859-1 although they are written in UTF-8. Swedish text in Windows-1252
   * is practically never valid UTF-8, so this does not misread those. Any other
   * file is decoded with the charset its `<meta>` tag declares.
   */
  static decode(data: Buffer): string {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
      // Not UTF-8: fall through to the declared charset.
    }
    const declared = /charset\s*=\s*["']?([\w-]+)/i.exec(data.toString('latin1', 0, 4096))?.[1];
    try {
      return new TextDecoder(declared ?? 'windows-1252').decode(data);
    } catch {
      return new TextDecoder('windows-1252').decode(data);
    }
  }

  async bytes(url: URL): Promise<Buffer> {
    const wait = this.lastRequest + this.delayMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.lastRequest = Date.now();

    const response = await fetch(url, {
      headers: { 'User-Agent': 'ubgf-site-import' },
      signal: AbortSignal.timeout(30_000),
    });
    if ([403, 404, 410].includes(response.status)) this.missing.add(url.href);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (response.redirected) this.finalUrls.set(url.href, new URL(response.url));
    return Buffer.from(await response.arrayBuffer());
  }

  async html(url: URL): Promise<string> {
    return SiteFetcher.decode(await this.bytes(url));
  }

  /**
   * Where a fetched address ended up after redirects. Addresses inside the
   * document must be resolved against this: the old server redirects `folder`
   * to `folder/`, and `page.htm` means something else in each.
   */
  finalUrl(url: URL): URL {
    return this.finalUrls.get(url.href) ?? url;
  }
}
