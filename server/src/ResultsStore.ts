import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  DiagramPlayer,
  DiagramSettings,
  Player,
  ResultsInput,
  Season,
  StoredTournament,
  Tournament,
} from './resultsTypes.js';
import { TournamentFile } from './TournamentFile.js';

/** The most players the rating diagram shows: one per colour of the palette the administration offers. */
const MAX_DIAGRAM_PLAYERS = 20;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The results directory: `players.json`, one file per tournament under
 * `tournaments/<year>/<id>.json`, and the settings. These files are the only
 * source of the ranking, Poängjakten and the tournament pages; nothing computed
 * is stored here except `status.json`, the summary of the last rebuild.
 */
export class ResultsStore {
  constructor(readonly dir: string) {}

  // --- players ----------------------------------------------------------------

  async players(): Promise<Player[]> {
    const value = await this.read('players.json');
    if (value === undefined) return [];
    const players = ResultsStore.parsePlayers(value);
    if (typeof players === 'string') throw new Error(`players.json: ${players}`);
    return players;
  }

  async savePlayers(players: Player[]): Promise<void> {
    await this.write('players.json', players);
  }

  /** Checks a list of players. Returns it with only the known fields, or a message in Swedish. */
  static parsePlayers(value: unknown): Player[] | string {
    if (!Array.isArray(value)) return 'Spelarlistan måste vara en lista';
    const players: Player[] = [];
    const taken = new Set<string>(['Bye']);
    for (const item of value as unknown[]) {
      const player = ResultsStore.parsePlayer(item);
      if (typeof player === 'string') return player;
      // A name or an alias identifies one player: a match may be written with either.
      for (const key of new Set([player.name, player.alias ?? player.name])) {
        if (taken.has(key)) return `Namnet eller aliaset ”${key}” används av mer än en spelare`;
        taken.add(key);
      }
      players.push(player);
    }
    return players;
  }

  /** Checks one player. Returns it with only the known fields, or a message in Swedish. */
  static parsePlayer(value: unknown): Player | string {
    if (typeof value !== 'object' || value === null) return 'En spelare måste vara ett objekt';
    const record = value as Record<string, unknown>;
    const name = ResultsStore.text(record.name);
    if (!name) return 'Spelaren måste ha ett namn';
    if (name === 'Bye') return 'En spelare kan inte heta Bye';
    const startRating = record.startRating;
    if (typeof startRating !== 'number' || !(startRating >= 500 && startRating <= 3000)) {
      return `Spelaren ${name} måste ha en startrating mellan 500 och 3000`;
    }
    const player: Player = { name, startRating };
    if (record.alias !== undefined && record.alias !== '' && record.alias !== null) {
      const alias = ResultsStore.text(record.alias);
      if (!alias || alias === 'Bye') return `Spelaren ${name} har ett ogiltigt alias`;
      player.alias = alias;
    }
    if (record.sbgf !== undefined && record.sbgf !== null && record.sbgf !== '') {
      if (!Number.isInteger(record.sbgf) || (record.sbgf as number) < 1) {
        return `Spelaren ${name} har ett ogiltigt SBGF-nummer`;
      }
      player.sbgf = record.sbgf as number;
    }
    const profile = ResultsStore.text(record.profile);
    if (profile) player.profile = profile;
    return player;
  }

  // --- tournaments ------------------------------------------------------------

  /** The ids of all tournaments, in the order they were played. */
  async tournamentIds(): Promise<string[]> {
    const root = path.join(this.dir, 'tournaments');
    const ids: string[] = [];
    for (const year of await ResultsStore.names(root)) {
      if (!/^\d{4}$/.test(year)) continue;
      for (const name of await ResultsStore.names(path.join(root, year))) {
        if (!name.endsWith('.json')) continue;
        const id = name.slice(0, -'.json'.length);
        if (TournamentFile.isValidId(id) && id.startsWith(year)) ids.push(id);
      }
    }
    return ids.sort();
  }

  async tournament(id: string): Promise<Tournament | undefined> {
    if (!TournamentFile.isValidId(id)) return undefined;
    const value = await this.read(ResultsStore.tournamentPath(id));
    if (value === undefined) return undefined;
    const tournament = TournamentFile.parse(value);
    if (typeof tournament === 'string') throw new Error(`${id}.json: ${tournament}`);
    return tournament;
  }

  async tournaments(): Promise<StoredTournament[]> {
    const ids = await this.tournamentIds();
    return Promise.all(
      ids.map(async (id) => ({ id, tournament: (await this.tournament(id)) as Tournament })),
    );
  }

  async saveTournament(id: string, tournament: Tournament): Promise<void> {
    if (!TournamentFile.isValidId(id)) throw new Error(`Invalid tournament id: ${id}`);
    await this.write(ResultsStore.tournamentPath(id), tournament);
  }

  async deleteTournament(id: string): Promise<boolean> {
    if (!TournamentFile.isValidId(id)) return false;
    try {
      await fs.unlink(path.join(this.dir, ResultsStore.tournamentPath(id)));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return false;
    }
  }

  private static tournamentPath(id: string): string {
    return path.join('tournaments', String(TournamentFile.year(id)), `${id}.json`);
  }

  // --- settings ---------------------------------------------------------------

  async seasons(): Promise<Season[]> {
    const value = await this.read(path.join('settings', 'seasons.json'));
    if (value === undefined) return [];
    const seasons = ResultsStore.parseSeasons(value);
    if (typeof seasons === 'string') throw new Error(`seasons.json: ${seasons}`);
    return seasons;
  }

  async saveSeasons(seasons: Season[]): Promise<void> {
    await this.write(path.join('settings', 'seasons.json'), seasons);
  }

  /** Checks the seasons. Returns them, or a message in Swedish. */
  static parseSeasons(value: unknown): Season[] | string {
    if (!Array.isArray(value)) return 'Säsongerna måste vara en lista';
    const seasons: Season[] = [];
    const seen = new Set<string>();
    for (const item of value as unknown[]) {
      const record = (typeof item === 'object' && item !== null ? item : {}) as Record<
        string,
        unknown
      >;
      const { year, term, start, end } = record;
      if (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > 2200) {
        return 'Varje säsong måste ha ett år';
      }
      if (term !== 'var' && term !== 'host') return 'Varje säsong måste vara vår eller höst';
      if (!ResultsStore.isDate(start) || !ResultsStore.isDate(end) || start > end) {
        return 'Varje säsong måste ha ett giltigt första och sista datum';
      }
      const key = `${year as number}-${term}`;
      if (seen.has(key)) return 'Samma säsong finns två gånger';
      seen.add(key);
      seasons.push({ year: year as number, term, start, end });
    }
    return seasons;
  }

  /**
   * The settings of the rating diagram. A file from before the diagram was one
   * holds two lists, `under1600` and `over1600`; they are read as one, in that
   * order, each player once.
   */
  async diagram(): Promise<DiagramSettings> {
    const value = await this.read(path.join('settings', 'diagram.json'));
    if (value === undefined) return { startYear: 2022, players: [] };
    const record = value as Record<string, unknown>;
    const listed =
      record.players !== undefined
        ? ResultsStore.diagramPlayers(record.players)
        : [
            ...ResultsStore.diagramPlayers(record.under1600),
            ...ResultsStore.diagramPlayers(record.over1600),
          ];
    const seen = new Set<string>();
    return {
      startYear: Number.isInteger(record.startYear) ? (record.startYear as number) : 2022,
      players: listed.filter((player) => !seen.has(player.name) && seen.add(player.name)),
    };
  }

  async saveDiagram(settings: DiagramSettings): Promise<void> {
    await this.write(path.join('settings', 'diagram.json'), settings);
  }

  /**
   * Checks what the rating diagram shows, as the administration sends it.
   * Returns it, or a message in Swedish. The names are checked against the
   * players by the caller.
   */
  static parseDiagram(value: unknown): DiagramSettings | string {
    if (typeof value !== 'object' || value === null) return 'Diagrammets inställningar saknas';
    const record = value as Record<string, unknown>;
    const startYear = record.startYear;
    if (
      !Number.isInteger(startYear) ||
      (startYear as number) < 2000 ||
      (startYear as number) > 2100
    ) {
      return 'Startåret måste vara ett år, till exempel 2022';
    }
    if (!Array.isArray(record.players)) return 'Diagrammets spelare saknas';
    if (record.players.length > MAX_DIAGRAM_PLAYERS) {
      return `Diagrammet kan visa högst ${MAX_DIAGRAM_PLAYERS} spelare`;
    }
    const players: DiagramPlayer[] = [];
    for (const entry of record.players as { name?: unknown; color?: unknown }[]) {
      const color = entry?.color;
      if (typeof entry?.name !== 'string' || entry.name.trim() === '') {
        return 'En spelare i diagrammet saknar namn';
      }
      if (
        !Array.isArray(color) ||
        color.length !== 3 ||
        !color.every((c) => Number.isInteger(c) && c >= 0 && c <= 255)
      ) {
        return `${entry.name} har ingen giltig färg`;
      }
      if (players.some((player) => player.name === entry.name)) {
        return `${entry.name} finns två gånger i diagrammet`;
      }
      players.push({ name: entry.name, color: color as [number, number, number] });
    }
    return { startYear: startYear as number, players };
  }

  private static diagramPlayers(value: unknown): DiagramPlayer[] {
    if (!Array.isArray(value)) return [];
    return (value as { name?: unknown; color?: unknown }[])
      .filter((item) => typeof item?.name === 'string')
      .map((item) => {
        const color = Array.isArray(item.color) ? (item.color as unknown[]).map(Number) : [];
        const channel = (i: number): number =>
          Number.isFinite(color[i]) ? Math.min(255, Math.max(0, Math.round(color[i]!))) : 100;
        return { name: item.name as string, color: [channel(0), channel(1), channel(2)] };
      });
  }

  /** Everything a computation reads. */
  async input(): Promise<ResultsInput> {
    const [players, tournaments, seasons, diagram] = await Promise.all([
      this.players(),
      this.tournaments(),
      this.seasons(),
      this.diagram(),
    ]);
    return { players, tournaments, seasons, diagram };
  }

  // --- the last rebuild ---------------------------------------------------------

  async status<T>(): Promise<T | undefined> {
    return (await this.read('status.json')) as T | undefined;
  }

  async saveStatus(status: unknown): Promise<void> {
    await this.write('status.json', status);
  }

  // --- files --------------------------------------------------------------------

  private async read(relative: string): Promise<unknown> {
    let text: string;
    try {
      text = await fs.readFile(path.join(this.dir, relative), 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return undefined;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(`${relative}: the file is not valid JSON`);
    }
  }

  /** Write-then-rename, so a reader never sees a half-written file. */
  private async write(relative: string, value: unknown): Promise<void> {
    const file = path.join(this.dir, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await fs.rename(temp, file);
  }

  private static async names(dir: string): Promise<string[]> {
    try {
      return await fs.readdir(dir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw err;
      return [];
    }
  }

  private static text(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    return text && text.length <= 200 ? text : undefined;
  }

  private static isDate(value: unknown): value is string {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
    return !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  }
}
