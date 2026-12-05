import fs from 'node:fs/promises';
import path from 'node:path';
import { parseEDNString } from 'edn-data';
import { ResultsStore } from '../../server/src/ResultsStore.js';
import type {
  DiagramPlayer,
  Player,
  Season,
  Tournament,
  TournamentMatch,
  TournamentRound,
} from '../../server/src/resultsTypes.js';
import { TournamentFile } from '../../server/src/TournamentFile.js';

type Edn = Record<string, unknown>;

export interface ImportOptions {
  /** The old program's data directory: `Dropbox/UBGF/UBGF-Turneringsresultat`. */
  sourceDir: string;
  /** Where the site keeps its results (`RESULTS_DIR`). */
  resultsDir: string;
  /** Replace files that already exist in the results directory. */
  force: boolean;
  dryRun: boolean;
}

/**
 * Copies the data of the old results program, written in EDN, into the site's
 * results directory as JSON: the players, every tournament and the settings.
 * It reads exactly the files the old program reads, and can be run again:
 * a file that already exists is left alone unless `force` is set, so changes
 * made on the site are not lost.
 */
export class ResultsImporter {
  private readonly store: ResultsStore;
  private written = 0;
  private skipped = 0;

  constructor(private readonly options: ImportOptions) {
    this.store = new ResultsStore(options.resultsDir);
  }

  async run(): Promise<void> {
    const { sourceDir } = this.options;
    await this.importPlayers(path.join(sourceDir, 'players.edn'));
    await this.importSettings(path.join(sourceDir, 'settings'));
    await this.importTournaments(path.join(sourceDir, 'tournaments'));
    console.log(`\n${this.written} files written, ${this.skipped} left as they were.`);
  }

  private async importPlayers(file: string): Promise<void> {
    const players = (await ResultsImporter.readEdn(file)) as Edn[];
    const converted: Player[] = players.map((player) => {
      const result: Player = {
        name: ResultsImporter.name(player.name),
        startRating: Number(player['start-rating']),
      };
      if (typeof player.alias === 'string') result.alias = player.alias.trim();
      if (typeof player.sbgf === 'number') result.sbgf = player.sbgf;
      if (typeof player.profile === 'string') result.profile = player.profile.trim();
      return result;
    });
    const checked = ResultsStore.parsePlayers(converted);
    if (typeof checked === 'string') throw new Error(`players.edn: ${checked}`);
    await this.write('players.json', `${checked.length} players`, () =>
      this.store.savePlayers(checked),
    );
  }

  private async importSettings(dir: string): Promise<void> {
    const seasons = (
      (await ResultsImporter.readEdn(path.join(dir, 'poängjakten.edn'))) as Edn[]
    ).map((season): Season => {
      const match = /^(våren|hösten) (\d{4})$/.exec(String(season.name));
      if (!match)
        throw new Error(`poängjakten.edn: cannot read the season "${String(season.name)}"`);
      return {
        year: Number(match[2]),
        term: match[1] === 'våren' ? 'var' : 'host',
        start: ResultsImporter.date(season.start),
        end: ResultsImporter.date(season.end),
      };
    });
    const checked = ResultsStore.parseSeasons(seasons);
    if (typeof checked === 'string') throw new Error(`poängjakten.edn: ${checked}`);
    await this.write(path.join('settings', 'seasons.json'), `${checked.length} seasons`, () =>
      this.store.saveSeasons(checked),
    );

    const start = (await ResultsImporter.readEdn(path.join(dir, 'diagram.edn'))) as Edn;
    const players = async (file: string): Promise<DiagramPlayer[]> =>
      ((await ResultsImporter.readEdn(path.join(dir, file))) as Edn[]).map((player) => ({
        name: ResultsImporter.name(player.name),
        color: (player.color as number[]).slice(0, 3) as [number, number, number],
      }));
    // The old program drew two diagrams; here they are one, each player once.
    const seen = new Set<string>();
    const diagram = {
      startYear: Number(start['start-year']),
      players: [
        ...(await players('diagram-1599.edn')),
        ...(await players('diagram-1600.edn')),
      ].filter((player) => !seen.has(player.name) && seen.add(player.name)),
    };
    await this.write(path.join('settings', 'diagram.json'), 'the diagram settings', () =>
      this.store.saveDiagram(diagram),
    );
  }

  private async importTournaments(dir: string): Promise<void> {
    // The old program reads every .edn file below `tournaments`, except the templates.
    const files = (await fs.readdir(dir, { recursive: true }))
      .filter((file) => file.endsWith('.edn') && !file.includes('templates'))
      .sort();
    const ids = new Set<string>();
    for (const file of files) {
      const stem = path.basename(file, '.edn');
      const id = TournamentFile.id(stem.slice(0, 10), stem.slice(11, 15), stem.slice(16));
      if (!TournamentFile.isValidId(id)) {
        throw new Error(`${file}: the name must start with the date and time, yyyy-mm-dd-hhmm`);
      }
      if (ids.has(id)) throw new Error(`${file}: two files get the id ${id}`);
      ids.add(id);
      const tournament = ResultsImporter.tournament(
        (await ResultsImporter.readEdn(path.join(dir, file))) as Edn,
      );
      const checked = TournamentFile.parse(tournament);
      if (typeof checked === 'string') throw new Error(`${file}: ${checked}`);
      await this.write(
        path.join('tournaments', String(TournamentFile.year(id)), `${id}.json`),
        checked.name,
        () => this.store.saveTournament(id, checked),
      );
    }
  }

  private static tournament(edn: Edn): Tournament {
    const tournament: Tournament = {
      name: String(edn.name).trim(),
      poangjakt: edn['poängjakt?'] === true,
      rounds: (edn.rounds as Edn[]).map((round): TournamentRound => {
        const result: TournamentRound = {
          round: Number(round.round),
          length: Number(round.length),
          matches: (round.matches as Edn[]).map((match) => ResultsImporter.match(match)),
        };
        if (typeof round.winner === 'string') result.winner = ResultsImporter.name(round.winner);
        if (Array.isArray(round.winners)) {
          result.winners = (round.winners as unknown[]).map((name) => ResultsImporter.name(name));
        }
        return result;
      }),
    };
    if (edn.turneringstyp === 'test') tournament.testformat = true;
    return tournament;
  }

  private static match(edn: Edn): TournamentMatch {
    const match: TournamentMatch = {
      p1: ResultsImporter.name(edn.p1),
      p2: ResultsImporter.name(edn.p2),
    };
    if (typeof edn.s1 === 'number') match.s1 = edn.s1;
    if (typeof edn.s2 === 'number') match.s2 = edn.s2;
    if (edn.wo === true) match.wo = true;
    if (typeof edn.stream === 'string' && edn.stream.trim()) match.stream = edn.stream.trim();
    const xg = edn.xg as Edn | undefined;
    if (xg && typeof xg.file === 'string') {
      match.xg = { file: xg.file.trim() };
      if (typeof xg.pr1 === 'number') match.xg.pr1 = xg.pr1;
      if (typeof xg.pr2 === 'number') match.xg.pr2 = xg.pr2;
    }
    return match;
  }

  /** A player's name or alias. A few names in the old files end with a space. */
  private static name(value: unknown): string {
    if (typeof value !== 'string') throw new Error(`Expected a name, but found ${String(value)}`);
    return value.trim();
  }

  /** A date, with a day past the end of its month (the old file has 06-31) moved to the last day. */
  private static date(value: unknown): string {
    const [year, month, day] = String(value).split('-').map(Number);
    const last = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${year}-${pad(month!)}-${pad(Math.min(day!, last))}`;
  }

  private static async readEdn(file: string): Promise<unknown> {
    try {
      return parseEDNString(await fs.readFile(file, 'utf8'), {
        mapAs: 'object',
        keywordAs: 'string',
        setAs: 'array',
      });
    } catch (err) {
      throw new Error(`${file}: ${(err as Error).message}`, { cause: err });
    }
  }

  private async write(relative: string, what: string, save: () => Promise<void>): Promise<void> {
    const exists = await fs
      .stat(path.join(this.options.resultsDir, relative))
      .then(() => true)
      .catch(() => false);
    if (exists && !this.options.force) {
      this.skipped++;
      return;
    }
    this.written++;
    console.log(`${this.options.dryRun ? 'Would write' : 'Wrote'} ${relative} (${what})`);
    if (!this.options.dryRun) await save();
  }
}
