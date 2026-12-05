# Charts in pages

A page can show a line or bar chart. The chart is written in the page's Markdown as data, in a fenced code block with the language `chart`, and the client draws it. Pages never contain scripts, so charts need no change to how page HTML is sanitized.

## Writing a chart

Edit the page in the Markdown mode and add a block like this:

````md
```chart
{
  "type": "line",
  "title": "Rating hösten 2026",
  "labels": ["v. 35", "v. 36", "v. 37", "v. 38"],
  "series": [
    { "label": "Johan", "data": [1701, 1712, 1709, 1715], "color": "#00dc00" },
    { "label": "Patrick", "data": [1664, 1659, null, 1670] }
  ]
}
```
````

| field | required | meaning |
| --- | --- | --- |
| `type` | no | `"line"` (the default) or `"bar"`. |
| `title` | no | Shown above the chart. Leave it out when a heading on the page already says the same. |
| `labels` | yes | The points along the x-axis, as texts or numbers: 1 to 5000 of them. |
| `series` | yes | 1 to 30 data series. |
| `series[].label` | yes | The series' name, shown in the legend and the tooltip. |
| `series[].data` | yes | One number per label, in the same order. `null` leaves a gap; a line joins the points on either side. |
| `series[].color` | no | `#rrggbb` or `#rgb`. Without it the theme picks a colour. |
| `height` | no | The chart's height in pixels, 200 to 1000. Without it, 380. |
| `yStep` | no | The distance between the values on the y-axis, such as `100`. Without it the chart chooses. |

The content must be valid JSON: double quotes, no trailing commas, no comments. Texts are at most 200 characters.

The preview in the editor shows the chart, or a message saying what is wrong with the data: "Diagrammet kunde inte visas", followed by the reason. Visitors see the same message, so check the preview before saving.

A page with a chart opens in the Markdown mode, because the formatted editor cannot show a chart. It says so in a notice.

The charts follow the site's colours and fit the width of the screen. A page with a chart is shown in the wide column. On a chart with many labels, such as one point per week, the x-axis shows only some of them, spaced evenly. Pointing at a line chart shows the values of the lines near the pointer, or of the nearest line, not of every line (`react/NearestTooltip.tsx`): with many lines, such as the rating diagram, a list of them all would cover the chart. A bar chart shows every value.

## How it works

- The server renders the block as `<pre><code class="language-chart">…</code></pre>`, like any fenced code block. The sanitizer keeps the `class` attribute of `code`, which is how the client finds it. A test in `server/test/pages.test.ts` guards this.
- `client/src/react/MarkdownContent.tsx` shows the page HTML. After React puts it in place, it hides each chart block and draws a chart in an element after it. The page view and the editor preview both use it.
- `client/src/charts/ChartSpec.ts` parses and checks the JSON. It is strict on purpose, since page text comes from editors and imports: unknown types, wrong lengths, non-numbers and anything but plain colour codes are refused with a Swedish message.
- `client/src/react/ChartBlock.tsx` draws the chart with MUI X Charts (`@mui/x-charts`), which takes its colours from the MUI theme.

The import tool writes this format for the old site's rating diagrams; see `importing-the-old-site.md`.

## Why not scripts in pages

The old site drew its diagrams with a script on the page. Allowing that here would mean letting `<script>` through the sanitizer. The sanitizer is the only thing that makes inserting page HTML safe, so any administrator, or anyone who got hold of an administrator's login, could then run code for every visitor. It would also not work by itself, since browsers do not run scripts inserted as HTML this way. A chart block carries data only, and all the code that draws charts is part of the client.
