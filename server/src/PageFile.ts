import YAML from 'yaml';
import { PageAccess, type Visibility } from './PageAccess.js';

export interface PageSource {
  title: string;
  visibility: Visibility;
  markdown: string;
  /**
   * An address on another site. Links to the page then lead straight there,
   * and visitors who open the page are sent on; see `PageFile.isRedirect`.
   */
  redirect?: string;
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const MAX_REDIRECT_LENGTH = 2000;

/** The on-disk format of a page: YAML front matter followed by the markdown body. */
export class PageFile {
  /** Splits a page file into its YAML front matter and markdown body. */
  static parse(text: string, slug: string): PageSource {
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
      visibility: PageAccess.isVisibility(meta.visibility) ? meta.visibility : 'admins',
      markdown,
      // An address that is not a plain web address is ignored, never followed.
      ...(PageFile.isRedirect(meta.redirect) ? { redirect: meta.redirect } : {}),
    };
  }

  static serialize(source: PageSource): string {
    const meta = YAML.stringify({
      title: source.title,
      visibility: source.visibility,
      ...(source.redirect ? { redirect: source.redirect } : {}),
    });
    return `---\n${meta}---\n${source.markdown}`;
  }

  /**
   * A redirect must be a complete http or https address. Anything else, such
   * as a `javascript:` address, would run on this site when followed.
   */
  static isRedirect(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > MAX_REDIRECT_LENGTH) return false;
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && value.startsWith(url.protocol);
    } catch {
      return false;
    }
  }
}
