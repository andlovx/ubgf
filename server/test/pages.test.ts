import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MarkdownRenderer } from '../src/MarkdownRenderer.js';
import { PageFile } from '../src/PageFile.js';
import { PageStore } from '../src/PageStore.js';

describe('PageStore.isValidSlug', () => {
  it.each(['index', 'about-us', 'page-2', 'pj-statistik/varen-2026'])('accepts %s', (slug) => {
    expect(PageStore.isValidSlug(slug)).toBe(true);
  });

  it.each([
    '',
    '..',
    '../etc',
    'a/b/c',
    'a/',
    '/a',
    'a//b',
    'a/..',
    'a.b',
    'Upper',
    '-a',
    'a--b',
    'a-',
  ])('rejects %j', (slug) => {
    expect(PageStore.isValidSlug(slug)).toBe(false);
  });
});

describe('PageFile.parse', () => {
  it('reads front matter', () => {
    const source = PageFile.parse('---\ntitle: Hello\nvisibility: public\n---\n# Body\n', 'x');
    expect(source).toEqual({ title: 'Hello', visibility: 'public', markdown: '# Body\n' });
  });

  it('keeps pages without a valid visibility private', () => {
    expect(PageFile.parse('# Body', 'x')).toEqual({
      title: 'x',
      visibility: 'admins',
      markdown: '# Body',
    });
    expect(PageFile.parse('---\nvisibility: everyone\n---\n', 'x').visibility).toBe('admins');
  });

  it('reads a redirect to a web address and writes it back', () => {
    const text =
      '---\ntitle: Youtube\nvisibility: public\nredirect: https://www.youtube.com/@ubgf\n---\nText\n';
    const source = PageFile.parse(text, 'youtube');
    expect(source.redirect).toBe('https://www.youtube.com/@ubgf');
    expect(PageFile.serialize(source)).toBe(text);
  });

  it.each([
    'javascript:alert(1)',
    '/p/regler',
    '//evil.example',
    'ftp://x.example',
    ' https://x.example',
    42,
  ])('ignores the redirect %j', (redirect) => {
    const text = `---\ntitle: X\nvisibility: public\nredirect: ${JSON.stringify(redirect)}\n---\n`;
    expect(PageFile.parse(text, 'x').redirect).toBeUndefined();
  });
});

describe('MarkdownRenderer', () => {
  const renderer = new MarkdownRenderer();

  it('renders markdown', () => {
    expect(renderer.render('# Hi\n\n**bold**')).toContain('<strong>bold</strong>');
  });

  it('strips scripts and event handlers', () => {
    const html = renderer.render(
      '<script>alert(1)</script><a href="javascript:x" onclick="y">l</a>',
    );
    expect(html).not.toContain('script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('javascript:');
  });

  it('keeps collapsible sections without their event handlers', () => {
    const html = renderer.render(
      '<details ontoggle="x"><summary onclick="y">More</summary>Text</details>',
    );
    expect(html).toContain('<details><summary>More</summary>Text</details>');
    expect(html).not.toContain('ontoggle');
    expect(html).not.toContain('onclick');
  });

  it('keeps the language of a chart block, which the client draws as a chart', () => {
    const html = renderer.render('```chart\n{"labels": ["a"], "series": []}\n```');
    expect(html).toContain('<code class="language-chart">');
    expect(html).toContain('{"labels": ["a"], "series": []}');
  });

  it('keeps only the known table row classes', () => {
    const html = renderer.render(
      '<table><tr class="shaded other"><td>a</td></tr><tr class="x"><td>b</td></tr></table>',
    );
    expect(html).toContain('<tr class="shaded">');
    expect(html).not.toContain('other');
    expect(html).not.toContain('class="x"');
  });

  it('keeps a limit row across the table, and panels', () => {
    const html = renderer.render(
      '<table><tr class="limit"><td colspan="3" onclick="x()">Gräns</td></tr></table>' +
        '<div class="panels"><div class="panel wide"><h3>Förklaring</h3></div></div>',
    );
    expect(html).toContain('<tr class="limit"><td colspan="3">Gräns</td></tr>');
    expect(html).toContain(
      '<div class="panels"><div class="panel"><h3>Förklaring</h3></div></div>',
    );
  });

  it('keeps only the known table cell classes', () => {
    const html = renderer.render(
      '<table><tr><td class="green">a</td><td class="percent60 x">b</td><td class="percent90">c</td></tr></table>',
    );
    expect(html).toContain('<td class="green">a</td>');
    expect(html).toContain('<td class="percent60">b</td>');
    expect(html).toContain('<td>c</td>');
  });

  it('keeps the classes of a tournament bracket, and no others', () => {
    const html = renderer.render(
      '<div class="bracket x"><div class="bracket-round"><p class="bracket-heading">Final</p>' +
        '<p class="bracket-match" style="color:red">A<br>B</p><p class="bracket-champion">A</p></div></div>' +
        '<div class="other"><p class="lead">C</p></div>',
    );
    expect(html).toContain('<div class="bracket"><div class="bracket-round">');
    expect(html).toContain('<p class="bracket-match">A<br />B</p>');
    expect(html).toContain('<p class="bracket-champion">A</p>');
    expect(html).toContain('<div><p>C</p></div>');
  });

  it('keeps only the trend classes on spans', () => {
    const html = renderer.render(
      '1 <span class="up">➚</span> <span class="down x">-3,1</span> <span class="muted">38%</span> <span class="red" style="color:red">a</span>',
    );
    expect(html).toContain('<span class="up">➚</span>');
    expect(html).toContain('<span class="down">-3,1</span>');
    expect(html).toContain('<span class="muted">38%</span>');
    expect(html).toContain('<span>a</span>');
  });

  it('gives a picture with a title its caption, which may hold a link', () => {
    const html = renderer.render(
      '![Robert](/media/a.jpg "Vinnaren 2026, [Robert Karlsson](/p/robert)") ' +
        '![Albert](/media/b.jpg "<script>x</script>Albert") ![C](/media/c.jpg)',
    );
    expect(html).toContain(
      '<span class="figure"><img src="/media/a.jpg" alt="Robert" />' +
        '<span class="caption">Vinnaren 2026, <a href="/p/robert">Robert Karlsson</a></span></span>',
    );
    expect(html).toContain('<span class="caption">Albert</span>');
    expect(html).toContain('<img src="/media/c.jpg" alt="C" />');
  });
});

describe('PlayerProfile', () => {
  const renderer = new MarkdownRenderer();

  it('renders a spelarprofil block as the picture, the name and the facts', () => {
    const html = renderer.render(
      [
        '```spelarprofil',
        'Namn: Robert Ricciuti',
        'Bild: /media/robertr.jpg',
        'Kallas vid brädet: Vargen',
        'Född: 1963',
        'Yrke:',
        'Spelar på internet: [Heroes](https://heroes.example) <script>x</script>',
        '```',
        '',
        '## Meriter',
      ].join('\n'),
    );
    expect(html).toContain(
      '<div class="profile-photo"><img src="/media/robertr.jpg" alt="Robert Ricciuti" />',
    );
    expect(html).toContain('<h1>Robert Ricciuti</h1>');
    expect(html).toContain('<p class="profile-nickname">Kallas vid brädet ”Vargen”</p>');
    expect(html).toContain(
      '<span class="profile-label">Född</span><span class="profile-value">1963</span>',
    );
    expect(html).not.toContain('Yrke');
    expect(html).toContain('<a href="https://heroes.example">Heroes</a>');
    expect(html).not.toContain('<script');
    expect(html).toContain('<h2>Meriter</h2>');
  });
});

describe('PageStore', () => {
  let dir: string;
  let store: PageStore;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-pages-'));
    store = new PageStore(dir);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('saves, reads, lists and deletes pages', async () => {
    await store.save('about', { title: 'About', visibility: 'public', markdown: '*hi*' });

    const page = await store.get('about');
    expect(page).toMatchObject({ slug: 'about', title: 'About', visibility: 'public' });
    expect(page!.html).toContain('<em>hi</em>');
    expect((await store.list()).map((entry) => entry.slug)).toEqual(['about']);

    expect(await store.delete('about')).toBe(true);
    expect(await store.get('about')).toBeUndefined();
    expect(await store.delete('about')).toBe(false);
  });

  it('shows the latest news from Arkiv in a nyheter block, and follows changes to it', async () => {
    const news = (latest: string) =>
      `<div class="news">\n\n### 2026\n\n${latest}\n\n### 2025\n\nOld news\n\n</div>`;
    await store.save('arkiv', { title: 'Arkiv', visibility: 'public', markdown: news('First') });
    await store.save('index', { title: 'Hem', visibility: 'public', markdown: '```nyheter\n```' });

    const home = await store.get('index');
    expect(home!.html).toContain('First');
    expect(home!.html).not.toContain('Old news');
    expect(home!.html).not.toContain('2026');
    expect(home!.html).toContain(
      '<p class="older"><a href="/p/arkiv?ar=2025">Äldre nyheter →</a></p>',
    );
    expect(home!.markdown).toBe('```nyheter\n```');

    // A later change to Arkiv shows on the home page too.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await store.save('arkiv', { title: 'Arkiv', visibility: 'public', markdown: news('Second') });
    expect((await store.get('index'))!.html).toContain('Second');

    // With a single year there is no older news to link to.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await store.save('arkiv', {
      title: 'Arkiv',
      visibility: 'public',
      markdown: '<div class="news">\n\n### 2026\n\nOnly\n\n</div>',
    });
    expect((await store.get('index'))!.html).not.toContain('Äldre nyheter');

    // News from a page not everyone may read is not shown.
    await store.save('arkiv', { title: 'Arkiv', visibility: 'users', markdown: news('Secret') });
    expect((await store.get('index'))!.html).not.toContain('Secret');
  });

  it('shows the news down to the year the setting names, each year after the first under its heading', async () => {
    let until = '2025';
    const pages = new PageStore(dir, undefined, () => until);
    const markdown =
      '<div class="news">\n\n### 2026\n\nNew\n\n### 2025\n\nLast year\n\n### 2024\n\nOld\n\n</div>';
    await pages.save('arkiv', { title: 'Arkiv', visibility: 'public', markdown });
    await pages.save('index', { title: 'Hem', visibility: 'public', markdown: '```nyheter\n```' });

    let html = (await pages.get('index'))!.html;
    expect(html).toContain('New');
    expect(html).toMatch(/<h3[^>]*>2025<\/h3>/);
    expect(html).toContain('Last year');
    expect(html).not.toContain('Old');
    expect(html).toContain('href="/p/arkiv?ar=2024"');

    // A year Arkiv does not have shows only the latest; a changed setting renders the page again.
    until = '1999';
    html = (await pages.get('index'))!.html;
    expect(html).not.toContain('Last year');
    expect(html).toContain('href="/p/arkiv?ar=2025"');
  });

  it('keeps pages in sub directories', async () => {
    await store.save('top', { title: 'Top', visibility: 'public', markdown: 't' });
    await store.save('archive/old', { title: 'Old', visibility: 'public', markdown: 'o' });
    await fs.mkdir(path.join(dir, 'archive', 'deeper'));
    await fs.writeFile(path.join(dir, 'archive', 'deeper', 'x.md'), 'too deep');

    expect((await store.get('archive/old'))!.html).toContain('o');
    expect((await store.list()).map((page) => page.slug).sort()).toEqual(['archive/old', 'top']);
    expect(await store.delete('archive/old')).toBe(true);
    expect(await store.get('archive/old')).toBeUndefined();
  });

  it('serves the cached page until the file changes', async () => {
    await store.save('a', { title: 'A', visibility: 'public', markdown: 'one' });
    const first = await store.get('a');
    expect(await store.get('a')).toBe(first);

    const file = path.join(dir, 'a.md');
    await fs.writeFile(file, '---\ntitle: A\nvisibility: public\n---\ntwo');
    await fs.utimes(file, new Date(), new Date(Date.now() + 5000));

    expect((await store.get('a'))!.html).toContain('two');
  });

  it('never reads outside the pages directory', async () => {
    await fs.writeFile(path.join(dir, '..', 'ubgf-outside.md'), 'secret');
    try {
      expect(await store.get('../ubgf-outside')).toBeUndefined();
      await expect(
        store.save('../x', { title: 'x', visibility: 'public', markdown: '' }),
      ).rejects.toThrow(/Invalid page slug/);
    } finally {
      await fs.rm(path.join(dir, '..', 'ubgf-outside.md'), { force: true });
    }
  });
});
