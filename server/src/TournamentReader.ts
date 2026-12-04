import { PlayerList } from './PlayerList.js';
import type { StoredTournament, TournamentRound, XgMatch } from './resultsTypes.js';
import { TournamentFile } from './TournamentFile.js';

export interface PreparedMatch {
  /** Full names, or `Bye`. */
  player1: string;
  player2: string;
  /** One of the two is a bye. */
  bye: boolean;
  wo: boolean;
  stream?: string;
  xg?: XgMatch;
}

export interface PreparedRound {
  round: number;
  length: number;
  matches: PreparedMatch[];
  /** The full names of those who won in this round. */
  winners: Set<string>;
  /** The tournament's winner, on the last round. */
  winner?: string;
}

/** A tournament ready for the computations: names resolved and each round's winners worked out. */
export interface PreparedTournament {
  id: string;
  name: string;
  poangjakt: boolean;
  testformat: boolean;
  year: number;
  /** The ISO week of the date. */
  week: number;
  date: string;
  time: string;
  /** The players of the first round, in the order of its matches. */
  participants: { name: string; sbgf: number }[];
  rounds: PreparedRound[];
}

/** Reads a stored tournament into the form the computations use. */
export class TournamentReader {
  constructor(private readonly players: PlayerList) {}

  prepare({ id, tournament }: StoredTournament): PreparedTournament {
    const date = TournamentFile.date(id);
    return {
      id,
      name: tournament.name,
      poangjakt: tournament.poangjakt,
      testformat: tournament.testformat === true,
      year: TournamentFile.year(id),
      week: TournamentReader.isoWeek(date),
      date,
      time: TournamentFile.time(id),
      participants: (tournament.rounds[0]?.matches ?? [])
        .flatMap((match) => [match.p1, match.p2])
        .map((key) => {
          const name = this.players.name(key);
          return { name, sbgf: this.players.sbgf(name) };
        }),
      rounds: tournament.rounds.map((round) => ({
        round: round.round,
        length: round.length,
        matches: round.matches.map((match) => ({
          player1: this.players.name(match.p1),
          player2: this.players.name(match.p2),
          bye: (match.p1 === PlayerList.BYE) !== (match.p2 === PlayerList.BYE),
          wo: match.wo === true,
          ...(match.stream ? { stream: match.stream } : {}),
          ...(match.xg ? { xg: match.xg } : {}),
        })),
        winners: this.winners(round, tournament.rounds),
        ...(round.winner ? { winner: this.players.name(round.winner) } : {}),
      })),
    };
  }

  /**
   * Who won in a round. A round that lists its winners (Monrad) says so itself.
   * Otherwise it is the tournament's winner if the round names one, and else,
   * as in a cup, everyone who plays in the next round.
   */
  private winners(round: TournamentRound, rounds: TournamentRound[]): Set<string> {
    let keys: string[];
    if (round.winners) {
      keys = round.winners;
    } else {
      // A round can be written as several entries with the same number.
      const same = rounds.filter((other) => other.round === round.round);
      const listed = same.flatMap((other) => other.winners ?? []);
      if (same[0]?.winner) keys = [same[0].winner];
      else if (listed.length > 0) keys = listed;
      else {
        keys = rounds
          .filter((other) => other.round === round.round + 1)
          .flatMap((other) => other.matches.flatMap((match) => [match.p1, match.p2]))
          .filter((key) => key !== PlayerList.BYE);
      }
    }
    return new Set(keys.map((key) => this.players.name(key)));
  }

  /** The ISO 8601 week number of a date written `yyyy-mm-dd`. */
  static isoWeek(date: string): number {
    const day = new Date(`${date}T00:00:00Z`);
    // The week belongs to the year of its Thursday.
    const weekday = (day.getUTCDay() + 6) % 7;
    day.setUTCDate(day.getUTCDate() - weekday + 3);
    const firstThursday = new Date(Date.UTC(day.getUTCFullYear(), 0, 4));
    const firstWeekday = (firstThursday.getUTCDay() + 6) % 7;
    firstThursday.setUTCDate(firstThursday.getUTCDate() - firstWeekday + 3);
    return 1 + Math.round((day.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
  }
}
