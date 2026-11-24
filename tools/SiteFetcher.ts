/** Fetches documents and files from the old site, politely and with the right text encoding. */
export class SiteFetcher {
  private lastRequest = 0;

  /** `delayMs` is the pause kept between two requests, so the old server is not hammered. */
  constructor(private readonly delayMs = 250) {}

  /**
   * Decodes an HTML file using the charset its own `<meta>` tag declares. The
   * old site mixes Windows-1252 and UTF-8 pages and its server sends no
   * charset, so the page is the only place that says which one it is.
   */
  static decode(data: Buffer): string {
    const declared = /charset\s*=\s*["']?([\w-]+)/i.exec(
      data.toString("latin1", 0, 4096),
    )?.[1];
    try {
      return new TextDecoder(declared ?? "windows-1252").decode(data);
    } catch {
      return new TextDecoder("windows-1252").decode(data);
    }
  }

  async bytes(url: URL): Promise<Buffer> {
    const wait = this.lastRequest + this.delayMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.lastRequest = Date.now();

    const response = await fetch(url, {
      headers: { "User-Agent": "ubgf-site-import" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`${url.href}: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  async html(url: URL): Promise<string> {
    return SiteFetcher.decode(await this.bytes(url));
  }
}
