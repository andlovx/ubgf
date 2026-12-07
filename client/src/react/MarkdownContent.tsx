import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NewsSections } from '../markdown/NewsSections';
import { PictureRow } from '../markdown/PictureRow';
import { SeasonTable, type SeasonYear } from '../results/SeasonTable';
import { LibraryCatalogue } from './LibraryCatalogue';
import { SeasonBrowser } from './SeasonBrowser';

// Loaded only when a page has a chart: the chart library is large and few pages need it.
const ChartBlock = lazy(() =>
  import('./ChartBlock').then((module) => ({ default: module.ChartBlock })),
);

interface Block {
  host: HTMLElement;
  /** The block's language: what it shows. */
  kind: 'chart' | 'bibliotek' | 'seasons';
  source: string;
  /** For `seasons`: the table of seasons it stands in place of. */
  years?: SeasonYear[];
}

/**
 * Page text, as the server rendered and sanitized it. Some fenced code blocks
 * are shown as something the client draws: the language `chart` as a chart
 * of the data in it, and `bibliotek` as the club's books, read from the server.
 * The block is hidden and its content drawn in an element placed after it.
 * In the same way a table of seasons (`<div class="seasons">`, Poängjakten's
 * Historik) is shown as a choice of year and term (SeasonBrowser).
 */
export function MarkdownContent({
  html,
  home,
  text,
  section,
}: {
  html: string;
  home?: boolean;
  /** The section of a news list to show (NewsSections); undefined shows all. */
  section?: string;
  /** A text page, in the narrow column: its text is as large as the home page's. */
  text?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);

  // Runs whenever React has put new HTML in place. It leaves the hosts it adds
  // in the document, so running twice (as in development) finds them again.
  useLayoutEffect(() => {
    if (container.current) {
      PictureRow.fit(container.current);
      NewsSections.show(container.current, section);
    }
    const found: Block[] = [];
    container.current
      ?.querySelectorAll('pre > code:is(.language-chart, .language-bibliotek)')
      .forEach((code) => {
        const pre = code.parentElement!;
        let host = pre.nextElementSibling;
        if (!(host instanceof HTMLElement && host.dataset.chartHost !== undefined)) {
          host = document.createElement('div');
          (host as HTMLElement).dataset.chartHost = '';
          pre.after(host);
        }
        pre.hidden = true;
        found.push({
          host: host as HTMLElement,
          kind: code.classList.contains('language-chart') ? 'chart' : 'bibliotek',
          source: code.textContent ?? '',
        });
      });
    container.current?.querySelectorAll<HTMLElement>('div.seasons').forEach((table) => {
      let host = table.nextElementSibling;
      if (!(host instanceof HTMLElement && host.dataset.chartHost !== undefined)) {
        host = document.createElement('div');
        (host as HTMLElement).dataset.chartHost = '';
        table.after(host);
      }
      table.hidden = true;
      found.push({
        host: host as HTMLElement,
        kind: 'seasons',
        source: '',
        years: SeasonTable.parse(table),
      });
    });
    setBlocks(found);
  }, [html, section]);

  return (
    <>
      {/* The server sanitizes rendered markdown (server/src/MarkdownRenderer.ts). */}
      <div
        ref={container}
        // The home page sets its text in a readable column, pictures side by side wider;
        // text pages set their text as large as the home page's.
        className={home ? 'markdown home' : text ? 'markdown text' : 'markdown'}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {blocks.map((block, index) =>
        createPortal(
          block.kind === 'chart' ? (
            <Suspense fallback={null}>
              <ChartBlock source={block.source} />
            </Suspense>
          ) : block.kind === 'seasons' ? (
            <SeasonBrowser years={block.years ?? []} />
          ) : (
            <LibraryCatalogue />
          ),
          block.host,
          index,
        ),
      )}
    </>
  );
}
