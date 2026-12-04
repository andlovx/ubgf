import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Loaded only when a page has a chart: the chart library is large and few pages need it.
const ChartBlock = lazy(() =>
  import('./ChartBlock').then((module) => ({ default: module.ChartBlock })),
);

interface Chart {
  host: HTMLElement;
  source: string;
}

/**
 * Page text, as the server rendered and sanitized it. A fenced code block with
 * the language `chart` is shown as a chart: the block is hidden and the chart
 * is drawn in an element placed after it.
 */
export function MarkdownContent({ html, home }: { html: string; home?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [charts, setCharts] = useState<Chart[]>([]);

  // Runs whenever React has put new HTML in place. It leaves the hosts it adds
  // in the document, so running twice (as in development) finds them again.
  useLayoutEffect(() => {
    const found: Chart[] = [];
    container.current?.querySelectorAll('pre > code.language-chart').forEach((code) => {
      const pre = code.parentElement!;
      let host = pre.nextElementSibling;
      if (!(host instanceof HTMLElement && host.dataset.chartHost !== undefined)) {
        host = document.createElement('div');
        (host as HTMLElement).dataset.chartHost = '';
        pre.after(host);
      }
      pre.hidden = true;
      found.push({ host: host as HTMLElement, source: code.textContent ?? '' });
    });
    setCharts(found);
  }, [html]);

  return (
    <>
      {/* The server sanitizes rendered markdown (server/src/MarkdownRenderer.ts). */}
      <div
        ref={container}
        // The home page sets its opening paragraph large and its picture beside the text.
        className={home ? 'markdown home' : 'markdown'}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {charts.map((chart, index) =>
        createPortal(
          <Suspense fallback={null}>
            <ChartBlock source={chart.source} />
          </Suspense>,
          chart.host,
          index,
        ),
      )}
    </>
  );
}
