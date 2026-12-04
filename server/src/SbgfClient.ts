import { PlayerList } from './PlayerList.js';
import type { Player, Tournament, TournamentMatch, TournamentRound } from './resultsTypes.js';

/** A tournament registered with SBGF, as a search lists it. */
export interface SbgfTournament {
  id: number;
  date: string;
  name: string;
}

/** A tournament fetched from SBGF, ready to be checked and saved by an administrator. */
export interface SbgfDraft {
  sbgfId: number;
  date: string;
  /** The time the matches are registered at, `hh:mm`. */
  time: string;
  tournament: Tournament;
  /** Players in the tournament who are not in the club's list of players. */
  unknownPlayers: { name: string; sbgf: number }[];
}

/** One match as SBGF reports it. */
interface SbgfMatch {
  mat_date?: string;
  tou_descr?: string;
  mat_length?: number;
  /** The round. */
  mat_row?: number;
  player_id_win?: number;
  player_name_win?: string;
  player_id_lose?: number;
  player_name_lose?: string;
}

/** The number SBGF gives a missing opponent. */
const BYE_ID = 11100;
/** Tournaments with this name count in Poängjakten. */
const POINTS_RACE_NAME = 'UBGF torsdagsturnering';
/** The club's own tournaments are registered with this first in their name. */
const CLUB_PREFIX = 'UBGF';
/** How many days are asked for at the same time. */
const SEARCHES_AT_ONCE = 6;

/**
 * Reads tournaments from the Swedish federation's results service, where the
 * club registers its matches. The service is public and needs no key.
 */
export class SbgfClient {
  constructor(
    private readonly baseUrl = 'https://sbgf.se/_ubgf/',
    private readonly timeoutMs = 15_000,
  ) {}

  /** The tournaments registered on a date (`yyyy-mm-dd`). */
  async search(date: string): Promise<SbgfTournament[]> {
    const rows = (await this.get(`tournament/?search=${encodeURIComponent(date)}`)) as {
      tou_id?: number;
      tou_date?: string;
      tou_descr?: string;
    }[];
    return rows
      .filter((row) => Number.isInteger(row.tou_id))
      .map((row) => ({ id: row.tou_id!, date: row.tou_date ?? date, name: row.tou_descr ?? '' }));
  }

  /**
   * The tournaments registered on `today` and the `days` days before it, the
   * latest first. The service only searches one date at a time, so this asks
   * once per day, a few days at a time.
   */
  async searchDays(days: number, today: Date): Promise<SbgfTournament[]> {
    const dates = Array.from({ length: days + 1 }, (_, back) => {
      const date = new Date(today);
      date.setDate(date.getDate() - back);
      return SbgfClient.localDate(date);
    });
    const found = new Map<number, SbgfTournament>();
    for (let start = 0; start < dates.length; start += SEARCHES_AT_ONCE) {
      const group = dates.slice(start, start + SEARCHES_AT_ONCE);
      for (const tournaments of await Promise.all(group.map((date) => this.search(date)))) {
        for (const tournament of tournaments) found.set(tournament.id, tournament);
      }
    }
    return [...found.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }

  /** Whether a tournament of that name is the club's own, and whether it counts in Poängjakten. */
  static classify(name: string): { club: boolean; poangjakt: boolean } {
    const lower = name.trim().toLowerCase();
    return {
      club: lower.startsWith(CLUB_PREFIX.toLowerCase()),
      poangjakt: lower.startsWith(POINTS_RACE_NAME.toLowerCase()),
    };
  }

  /** A date as `yyyy-mm-dd` in the server's own time zone, which is the club's. */
  private static localDate(date: Date): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /**
   * A tournament as a draft in cup form: the winner of each match first, and
   * the players named as in the club's list where their SBGF number is known.
   * SBGF registers a walk-over as a bye, and cannot tell a Monrad tournament
   * from a cup, so both are for the administrator to correct. Undefined when
   * SBGF has no matches for the id.
   */
  async draft(id: number, players: Player[]): Promise<SbgfDraft | undefined> {
    const matches = (await this.get(`tournament/${id}`)) as SbgfMatch[];
    const first = matches[0];
    if (!first?.tou_descr) return undefined;

    const names = new Map(players.filter((p) => p.sbgf).map((p) => [p.sbgf!, p.name]));
    const list = new PlayerList(players);
    const unknown = new Map<number, string>();
    const player = (sbgf: number | undefined, name: string | undefined): string => {
      if (sbgf === BYE_ID) return PlayerList.BYE;
      const known = sbgf === undefined ? undefined : names.get(sbgf);
      if (known) return known;
      const shown = (name ?? '').trim() || `SBGF ${sbgf ?? '?'}`;
      // A player whose SBGF number the club has not noted is still known by name.
      if (list.find(shown)) return list.name(shown);
      if (sbgf !== undefined) unknown.set(sbgf, shown);
      return shown;
    };

    const last = Math.max(0, ...matches.map((match) => match.mat_row ?? 0));
    const rounds: TournamentRound[] = [];
    for (let number = 1; number <= last; number++) {
      // SBGF lists the latest first; turn each round back into the order it was registered.
      const inRound = matches.filter((match) => match.mat_row === number).reverse();
      if (inRound.length === 0) continue;
      const converted = inRound.map((match): TournamentMatch => {
        const result: TournamentMatch = {
          p1: player(match.player_id_win, match.player_name_win),
          p2: player(match.player_id_lose, match.player_name_lose),
        };
        if (match.player_id_win !== undefined) result.s1 = match.player_id_win;
        if (match.player_id_lose !== undefined) result.s2 = match.player_id_lose;
        return result;
      });
      const round: TournamentRound = {
        round: number,
        length: inRound[0]!.mat_length ?? 7,
        matches: converted,
      };
      if (converted.length === 1) round.winner = converted[0]!.p1;
      rounds.push(round);
    }

    const [date = '', time = ''] = (first.mat_date ?? '').split(' ');
    return {
      sbgfId: id,
      date,
      time: /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : '18:30',
      tournament: {
        name: first.tou_descr,
        poangjakt: SbgfClient.classify(first.tou_descr).poangjakt,
        sbgfId: id,
        rounds,
      },
      unknownPlayers: [...unknown].map(([sbgf, name]) => ({ name, sbgf })),
    };
  }

  private async get(path: string): Promise<unknown> {
    const response = await fetch(new URL(path, this.baseUrl), {
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`SBGF answered ${response.status} for ${path}`);
    const data: unknown = await response.json();
    return Array.isArray(data) ? data : [];
  }
}
