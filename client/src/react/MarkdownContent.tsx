import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PictureRow } from '../markdown/PictureRow';
import { LibraryCatalogue } from './LibraryCatalogue';

// Loaded only when a page has a chart: the chart library is large and few pages need it.
const ChartBlock = lazy(() =>
  import('./ChartBlock').then((module) => ({ default: module.ChartBlock })),
);

interface Block {
  host: HTMLElement;
  /** The block's language: what it shows. */
  kind: 'chart' | 'bibliotek';
  source: string;
}

/**
 * Page text, as the server rendered and sanitized it. Some fenced code blocks
 * are shown as something the client draws: the language `chart` as a chart
 * of the data in it, and `bibliotek` as the club's books, read from the server.
 * The block is hidden and its content drawn in an element placed after it.
 */
export function MarkdownContent({
  html,
  home,
  text,
}: {
  html: string;
  home?: boolean;
  /** A text page, in the narrow column: its text is as large as the home page's. */
  text?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);

  // Runs whenever React has put new HTML in place. It leaves the hosts it adds
  // in the document, so running twice (as in development) finds them again.
  useLayoutEffect(() => {
    if (container.current) PictureRow.fit(container.current);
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
    setBlocks(found);
  }, [html]);

  return (
    <>
      {/* The server sanitizes rendered markdown (server/src/MarkdownRenderer.ts). */}
      <div
        ref={container}
        // The home page sets its opening paragraph large and the rest in a narrower column;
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
