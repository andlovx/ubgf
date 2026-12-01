import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** Renders Markdown to sanitized HTML. */
export class MarkdownRenderer {
  private static readonly SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'input', 'details', 'summary'],
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ['src', 'alt', 'title', 'width', 'height'],
      input: ['type', 'checked', 'disabled'],
      code: ['class'],
      th: ['align'],
      td: ['align'],
      tr: ['class'],
    },
    // Only the classes that styles.css gives a meaning to; any other class is removed.
    allowedClasses: {
      tr: ['shaded'],
    },
  };

  /** Markdown to HTML. Output is sanitized, so it is safe to inject into the client. */
  render(markdown: string): string {
    const html = marked.parse(markdown, { async: false, gfm: true });
    return sanitizeHtml(html, MarkdownRenderer.SANITIZE_OPTIONS);
  }
}
