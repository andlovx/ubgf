/** A section of a page named after a month, such as "December 2026". */
export interface MonthSection {
  /** The section's name: its heading. */
  name: string;
  year: string;
  /** 0 for January. */
  month: number;
}

const NAMES = [
  'januari',
  'februari',
  'mars',
  'april',
  'maj',
  'juni',
  'juli',
  'augusti',
  'september',
  'oktober',
  'november',
  'december',
];

/**
 * Sections named after months (NewsSections), as on Ranking's Historik: chosen by
 * a year and then a month, `?ar=2026&manad=dec`, rather than one at a time in one row.
 */
export class MonthSections {
  /** The search parameter that names the month shown, by its short name. */
  static readonly PARAM = 'manad';
  /** The months' short names, January first. */
  static readonly SHORT = NAMES.map((name) => name.slice(0, 3));

  /** The sections as months, when every one is named as one; undefined otherwise. */
  static parse(names: string[]): MonthSection[] | undefined {
    const months = names.map((name) => {
      const match = /^(\p{L}+) (\d{4})$/u.exec(name);
      const month = match ? NAMES.indexOf(match[1]!.toLowerCase()) : -1;
      return match && month >= 0 ? { name, year: match[2]!, month } : undefined;
    });
    return months.length > 0 && months.every((month) => month !== undefined)
      ? (months as MonthSection[])
      : undefined;
  }

  /**
   * The month the address names: its year and month, or else the latest month of
   * the year, or else the latest month of all. The months come latest first.
   */
  static choose(months: MonthSection[], year: string | null, month: string | null): MonthSection {
    const ofYear = months.filter((entry) => entry.year === year);
    if (ofYear.length === 0) return months[0]!;
    return ofYear.find((entry) => MonthSections.SHORT[entry.month] === month) ?? ofYear[0]!;
  }
}
