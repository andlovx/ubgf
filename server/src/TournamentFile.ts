import type { Tournament, TournamentMatch, TournamentRound } from './resultsTypes.js';

/** `yyyy-mm-dd-hhmm-name`: lower-case letters and digits, with single hyphens. */
const ID_PATTERN = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID_LENGTH = 90;
const MAX_TEXT = 200;
const MAX_ROUNDS = 30;
const MAX_MATCHES = 200;

/**
 * A tournament file: its id, which is its file name and carries the date and
 * time the tournament was played, and the check of its content. The id decides
 * the order tournaments are rated in, and becomes a file path and a page slug,
 * so `isValidId` is also what keeps the files inside the results directory.
 */
export class TournamentFile {
  static isValidId(id: string): boolean {
    const match = ID_PATTERN.exec(id);
    if (!match || id.length > MAX_ID_LENGTH) return false;
    const [, year, month, day, hour, minute] = match.map(Number);
    const date = new Date(Date.UTC(year!, month! - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month! - 1 &&
      date.getUTCDate() === day &&
      hour! < 24 &&
      minute! < 60
    );
  }

  /** An id from a date (`yyyy-mm-dd`), a time (`hh:mm`) and a name in any letters. */
  static id(date: string, time: string, name: string): string {
    const stem = name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '');
    return `${date}-${time.replace(':', '')}-${stem || 'turnering'}`;
  }

  static year(id: string): number {
    return Number(id.slice(0, 4));
  }

  static date(id: string): string {
    return id.slice(0, 10);
  }

  /** The time as `hh:mm`. */
  static time(id: string): string {
    return `${id.slice(11, 13)}:${id.slice(13, 15)}`;
  }

  /** The slug of the page that shows the tournament. */
  static slug(id: string): string {
    return `turneringar/${TournamentFile.year(id)}-${id}`;
  }

  /**
   * Checks a tournament from a file or a request. Returns the tournament with
   * only the known fields, or a message in Swedish saying what is wrong.
   */
  static parse(value: unknown): Tournament | string {
    if (!TournamentFile.isRecord(value)) return 'Turneringen måste vara ett objekt';
    const name = TournamentFile.text(value.name);
    if (!name) return 'Turneringen måste ha ett namn';
    if (!Array.isArray(value.rounds) || value.rounds.length === 0) {
      return 'Turneringen måste ha minst en omgång';
    }
    if (value.rounds.length > MAX_ROUNDS) return 'Turneringen har för många omgångar';
    const rounds: TournamentRound[] = [];
    for (const item of value.rounds as unknown[]) {
      const round = TournamentFile.parseRound(item);
      if (typeof round === 'string') return round;
      rounds.push(round);
    }
    const tournament: Tournament = { name, poangjakt: value.poangjakt === true, rounds };
    if (value.testformat === true) tournament.testformat = true;
    if (Number.isInteger(value.sbgfId)) tournament.sbgfId = value.sbgfId as number;
    return tournament;
  }

  private static parseRound(value: unknown): TournamentRound | string {
    if (!TournamentFile.isRecord(value)) return 'En omgång måste vara ett objekt';
    const number = value.round;
    if (!Number.isInteger(number) || (number as number) < 1 || (number as number) > MAX_ROUNDS) {
      return 'Varje omgång måste ha ett nummer';
    }
    const length = value.length;
    if (!Number.isInteger(length) || (length as number) < 1 || (length as number) > 99) {
      return `Omgång ${number as number} måste ha en matchlängd`;
    }
    if (!Array.isArray(value.matches) || value.matches.length > MAX_MATCHES) {
      return `Omgång ${number as number} måste ha en lista med matcher`;
    }
    const matches: TournamentMatch[] = [];
    for (const item of value.matches as unknown[]) {
      const match = TournamentFile.parseMatch(item);
      if (typeof match === 'string') return `Omgång ${number as number}: ${match}`;
      matches.push(match);
    }
    const round: TournamentRound = { round: number as number, length: length as number, matches };
    const winner = TournamentFile.text(value.winner);
    if (winner) round.winner = winner;
    if (value.winners !== undefined) {
      if (!Array.isArray(value.winners))
        return `Omgång ${number as number}: vinnarna är fel angivna`;
      const winners = (value.winners as unknown[]).map((item) => TournamentFile.text(item));
      if (winners.some((item) => !item)) {
        return `Omgång ${number as number}: vinnarna är fel angivna`;
      }
      round.winners = winners as string[];
    }
    return round;
  }

  private static parseMatch(value: unknown): TournamentMatch | string {
    if (!TournamentFile.isRecord(value)) return 'en match måste vara ett objekt';
    const p1 = TournamentFile.text(value.p1);
    const p2 = TournamentFile.text(value.p2);
    if (!p1 || !p2) return 'varje match måste ha två spelare';
    const match: TournamentMatch = { p1, p2 };
    if (Number.isInteger(value.s1)) match.s1 = value.s1 as number;
    if (Number.isInteger(value.s2)) match.s2 = value.s2 as number;
    if (value.wo === true) match.wo = true;
    if (value.stream !== undefined && value.stream !== '') {
      const stream = TournamentFile.text(value.stream, 500);
      if (!stream || !/^https?:\/\/\S+$/.test(stream)) {
        return 'länken till den inspelade matchen måste vara en fullständig adress';
      }
      match.stream = stream;
    }
    if (TournamentFile.isRecord(value.xg)) {
      const file = TournamentFile.text(value.xg.file);
      if (!file) return 'XG-matchen måste ha ett filnamn';
      match.xg = { file };
      if (typeof value.xg.pr1 === 'number') match.xg.pr1 = value.xg.pr1;
      if (typeof value.xg.pr2 === 'number') match.xg.pr2 = value.xg.pr2;
    }
    return match;
  }

  /** A trimmed, non-empty text of a reasonable length, or undefined. */
  private static text(value: unknown, max = MAX_TEXT): string | undefined {
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    return text && text.length <= max ? text : undefined;
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
