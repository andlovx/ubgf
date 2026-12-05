export type ChartType = 'line' | 'bar';

export interface ChartSeries {
  label: string;
  /** One value per label; `null` leaves a gap. */
  data: (number | null)[];
  /** `#rgb` or `#rrggbb`; the theme picks a colour when it is left out. */
  color?: string;
}

const TYPES: readonly ChartType[] = ['line', 'bar'];
const MAX_SERIES = 30;
const MAX_POINTS = 5000;
const MAX_TEXT = 200;
/** The height a chart may ask for, in pixels; without one it is 380. */
const MIN_HEIGHT = 200;
const MAX_HEIGHT = 1000;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * A chart written in a page as a fenced code block with the language `chart`
 * and a JSON object as its content:
 *
 *     { "type": "line", "title": "…", "labels": ["2022-1", …],
 *       "series": [{ "label": "Albert", "data": [1489, …], "color": "#7b94c0" }] }
 *
 * The block holds data only, never code, so pages need no scripts to show
 * charts. `parse` checks the data strictly, since page text comes from editors
 * and imports; its error messages are shown on the page, so they are Swedish.
 */
export class ChartSpec {
  private constructor(
    readonly type: ChartType,
    readonly title: string | undefined,
    readonly labels: string[],
    readonly series: ChartSeries[],
    /** In pixels; undefined for the default. */
    readonly height: number | undefined,
    /** The distance between the values on the y-axis; undefined lets the chart choose. */
    readonly yStep: number | undefined,
  ) {}

  /** Returns the chart, or throws an Error saying what is wrong with the text. */
  static parse(text: string): ChartSpec {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error('Diagrammets data är inte giltig JSON.');
    }
    if (!ChartSpec.isObject(value)) throw new Error('Diagrammets data måste vara ett JSON-objekt.');

    const type = value.type ?? 'line';
    if (!TYPES.includes(type as ChartType))
      throw new Error('"type" måste vara "line" eller "bar".');

    const title = value.title;
    if (title !== undefined && !ChartSpec.isText(title)) {
      throw new Error(`"title" måste vara en text på högst ${MAX_TEXT} tecken.`);
    }

    const height = value.height;
    if (
      height !== undefined &&
      !(
        Number.isInteger(height) &&
        (height as number) >= MIN_HEIGHT &&
        (height as number) <= MAX_HEIGHT
      )
    ) {
      throw new Error(`"height" måste vara ett heltal mellan ${MIN_HEIGHT} och ${MAX_HEIGHT}.`);
    }

    const yStep = value.yStep;
    if (
      yStep !== undefined &&
      !(typeof yStep === 'number' && Number.isFinite(yStep) && yStep > 0)
    ) {
      throw new Error('"yStep" måste vara ett tal större än noll.');
    }

    const labels = value.labels;
    if (!Array.isArray(labels) || labels.length === 0 || labels.length > MAX_POINTS) {
      throw new Error(`"labels" måste vara en lista med 1–${MAX_POINTS} etiketter.`);
    }
    if (!labels.every((label) => ChartSpec.isText(label) || typeof label === 'number')) {
      throw new Error('Varje etikett i "labels" måste vara en kort text eller ett tal.');
    }

    const series = value.series;
    if (!Array.isArray(series) || series.length === 0 || series.length > MAX_SERIES) {
      throw new Error(`"series" måste vara en lista med 1–${MAX_SERIES} serier.`);
    }
    return new ChartSpec(
      type as ChartType,
      title as string | undefined,
      labels.map(String),
      series.map((entry, index) => ChartSpec.parseSeries(entry, index, labels.length)),
      height as number | undefined,
      yStep as number | undefined,
    );
  }

  private static parseSeries(value: unknown, index: number, length: number): ChartSeries {
    const name = `Serie ${index + 1}`;
    if (!ChartSpec.isObject(value)) throw new Error(`${name} måste vara ett objekt.`);
    if (!ChartSpec.isText(value.label)) throw new Error(`${name} saknar "label".`);
    const { data, color } = value;
    if (!Array.isArray(data) || data.length !== length) {
      throw new Error(`"${value.label}": "data" måste ha ett värde per etikett (${length}).`);
    }
    if (
      !data.every(
        (point) => point === null || (typeof point === 'number' && Number.isFinite(point)),
      )
    ) {
      throw new Error(`"${value.label}": "data" får bara innehålla tal och null.`);
    }
    // Only plain colour codes: anything else could smuggle styling into the page.
    if (color !== undefined && !(typeof color === 'string' && COLOR.test(color))) {
      throw new Error(`"${value.label}": "color" måste skrivas som #rrggbb.`);
    }
    return {
      label: value.label,
      data: data as (number | null)[],
      ...(color === undefined ? {} : { color: color as string }),
    };
  }

  private static isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private static isText(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT;
  }
}
