import YAML from 'yaml';
import { PageAccess, type Visibility } from './PageAccess.js';

export interface PageSource {
  title: string;
  visibility: Visibility;
  markdown: string;
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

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
    };
  }

  static serialize(source: PageSource): string {
    const meta = YAML.stringify({ title: source.title, visibility: source.visibility });
    return `---\n${meta}---\n${source.markdown}`;
  }
}
