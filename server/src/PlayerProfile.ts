import { marked } from 'marked';

/**
 * The facts of a player profile: a fenced block with the language `spelarprofil`,
 * one `Label: value` per line, rendered as the picture with the name, the
 * nickname and the facts beside it. A value is Markdown, so it can hold a link.
 *
 * ```spelarprofil
 * Namn: Robert Ricciuti
 * Bild: /media/bilder-robertr.jpg
 * Kallas vid brädet: Vargen
 * Född: 1963
 * E-post: robert@example.com
 * ```
 *
 * `Namn`, `Bild`, `Bildtext` (a line under the picture) and `Kallas vid brädet`
 * have their own places; every other line is a fact, shown in the order written.
 * Lines without a value are left out. The merits and other text of a profile are
 * ordinary Markdown after the block. The output is sanitized with the rest of the
 * page (MarkdownRenderer).
 */
export class PlayerProfile {
  static readonly LANGUAGE = 'spelarprofil';

  private constructor(private readonly fields: [string, string][]) {}

  static parse(source: string): PlayerProfile {
    const fields: [string, string][] = [];
    for (const line of source.split('\n')) {
      const colon = line.indexOf(':');
      if (colon < 0) continue;
      const label = line.slice(0, colon).trim();
      const value = line.slice(colon + 1).trim();
      if (label && value) fields.push([label, value]);
    }
    return new PlayerProfile(fields);
  }

  private get(label: string): string | undefined {
    return this.fields.find(([key]) => key === label)?.[1];
  }

  html(): string {
    const name = this.get('Namn');
    const picture = this.get('Bild');
    const caption = this.get('Bildtext');
    const nickname = this.get('Kallas vid brädet');
    const facts = this.fields.filter(
      ([label]) => !['Namn', 'Bild', 'Bildtext', 'Kallas vid brädet'].includes(label),
    );
    const parts = ['<div class="profile">'];
    if (picture) {
      parts.push(
        `<div class="profile-photo"><img src="${PlayerProfile.escape(picture)}" alt="${PlayerProfile.escape(name ?? '')}">`,
        caption ? `<p class="profile-caption">${PlayerProfile.inline(caption)}</p>` : '',
        '</div>',
      );
    }
    parts.push('<div class="profile-head">', '<p class="profile-kicker">Spelarprofil</p>');
    if (name) parts.push(`<h1>${PlayerProfile.inline(name)}</h1>`);
    if (nickname) {
      // A nickname already in quotes keeps them; others get the Swedish ones.
      const quoted = /["”“]/.test(nickname) ? nickname : `”${nickname}”`;
      parts.push(
        `<p class="profile-nickname">Kallas vid brädet ${PlayerProfile.inline(quoted)}</p>`,
      );
    }
    if (facts.length) {
      parts.push('<div class="profile-facts">');
      for (const [label, value] of facts) {
        parts.push(
          `<div class="profile-fact"><span class="profile-label">${PlayerProfile.escape(label)}</span>` +
            `<span class="profile-value">${PlayerProfile.inline(value)}</span></div>`,
        );
      }
      parts.push('</div>');
    }
    parts.push('</div>', '</div>');
    return parts.join('');
  }

  private static inline(markdown: string): string {
    return marked.parseInline(markdown, { async: false, gfm: true });
  }

  private static escape(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
