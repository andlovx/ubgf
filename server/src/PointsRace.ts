import { PlayerList } from './PlayerList.js';
import type { Season } from './resultsTypes.js';
import type { PreparedTournament } from './TournamentReader.js';

/** One match of a player in Poängjakten, as their list of matches shows it. */
export interface RaceMatch {
  date: string;
  round: number;
  /** Played in the tournament's last round. */
  final: boolean;
  won: boolean;
  bye: boolean;
  /** The opponent's short name. */
  opponent: string;
  /** The points the match gave, as shown: empty for none. */
  points: string;
  testformat: boolean;
}

/** One player's row in a season's standings. */
export interface RaceRow {
  name: string;
  alias: string;
  points: number;
  /** Tournaments played, of which `firsts` won and `seconds` lost in the final. */
  tournaments: number;
  firsts: number;
  seconds: number;
  /** Matches played, byes not counted, and how many of them were won. */
  played: number;
  wins: number;
  winsPerTournament: number;
  pointsPerTournament: number;
  winningPercent: number;
  /** The latest tournament first, and the rounds of a tournament in order. */
  matches: RaceMatch[];
}

export interface SeasonStandings {
  season: Season;
  /** The date of the season's last tournament so far. */
  date: string | undefined;
  /** The season's tournaments, in the order they were played. */
  tournaments: PreparedTournament[];
  rows: RaceRow[];
}

/** What one tournament gave one player. */
interface TournamentResult {
  firsts: number;
  seconds: number;
  others: number;
  wins: number;
  points: number;
  played: number;
  matches: RaceMatch[];
}

/**
 * Poängjakten: the standings of a season, counted over the tournaments that
 * are marked as part of it. A tournament gives 5 points to its winner, 3 to
 * the other finalist and 1 to everyone else who played, plus 1 for every match
 * won. A bye is not a win; a walk-over is.
 */
export class PointsRace {
  constructor(private readonly players: PlayerList) {}

  /**
   * The standings of each season. `tournaments` in the order they were played;
   * `candidates` are the full names of the players to count.
   */
  standings(
    seasons: Season[],
    tournaments: PreparedTournament[],
    candidates: string[],
  ): SeasonStandings[] {
    return seasons.map((season) => {
      const start = PointsRace.dateNumber(season.start);
      const end = PointsRace.dateNumber(season.end);
      const played = tournaments.filter((tournament) => {
        const date = PointsRace.dateNumber(tournament.date);
        return tournament.poangjakt && start <= date && date <= end;
      });
      const rows = candidates
        .map((name) => this.row(name, played))
        .filter((row) => row.points !== 0)
        .map((row) => ({ row, key: PointsRace.sortKey(row) }))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .map(({ row }) => row);
      return { season, date: played.at(-1)?.date, tournaments: played, rows };
    });
  }

  private row(name: string, tournaments: PreparedTournament[]): RaceRow {
    const total = { firsts: 0, seconds: 0, others: 0, wins: 0, points: 0, played: 0 };
    const perTournament: RaceMatch[][] = [];
    for (const tournament of tournaments) {
      const result = this.tournamentResult(tournament, name);
      total.firsts += result.firsts;
      total.seconds += result.seconds;
      total.others += result.others;
      total.wins += result.wins;
      total.points += result.points;
      total.played += result.played;
      perTournament.push(result.matches);
    }
    const count = total.firsts + total.seconds + total.others;
    return {
      name,
      alias: this.players.alias(name),
      points: total.points,
      tournaments: count,
      firsts: total.firsts,
      seconds: total.seconds,
      played: total.played,
      wins: total.wins,
      winsPerTournament: total.wins === 0 || count === 0 ? 0 : total.wins / count,
      pointsPerTournament: total.points === 0 || count === 0 ? 0 : total.points / count,
      winningPercent: total.wins === 0 ? 0 : 100 * (total.wins / total.played),
      // Each tournament has its last round first; turning the whole list round
      // puts the latest tournament first and its rounds in order.
      matches: perTournament.flat().reverse(),
    };
  }

  private tournamentResult(tournament: PreparedTournament, name: string): TournamentResult {
    const rounds = tournament.rounds;
    // The player's match in each round, the last round first.
    const matches: Omit<RaceMatch, 'points' | 'testformat'>[] = [];
    for (const round of rounds) {
      const match = round.matches.find(
        (candidate) =>
          !(candidate.player1 === PlayerList.BYE && candidate.player2 === PlayerList.BYE) &&
          (candidate.player1 === name || candidate.player2 === name),
      );
      if (!match) continue;
      const opponent = match.player1 === name ? match.player2 : match.player1;
      matches.unshift({
        date: tournament.date,
        round: round.round,
        final: round.round === rounds.length,
        won: !match.bye && round.winners.has(name),
        bye: match.bye,
        opponent: this.players.alias(opponent),
      });
    }
    const byes = rounds
      .flatMap((round) => round.matches)
      .filter((match) => match.bye && (match.player1 === name || match.player2 === name)).length;
    const wins = matches.filter((match) => match.won).length;
    const last = matches[0];
    const inFinal = last !== undefined && rounds.length === last.round;
    const wonFinal = last?.won === true;
    const participation = matches.length > 0 ? 1 : 0;
    const played = matches.filter((match) => !match.bye).length;

    if (tournament.testformat) {
      return {
        firsts: 0,
        seconds: 0,
        others: participation,
        wins,
        // 1 point for taking part, 2 for a win and 1 for a bye.
        points: participation + byes + 2 * wins,
        played,
        matches: matches.map((match, index) => {
          const points = (index === 0 ? 1 : 0) + (match.won ? 2 : match.bye ? 1 : 0);
          return { ...match, points: points === 0 ? '' : String(points), testformat: true };
        }),
      };
    }
    const firsts = inFinal && wonFinal ? 1 : 0;
    const seconds = inFinal && !wonFinal ? 1 : 0;
    const others = inFinal ? 0 : participation;
    // The last match also carries the points for the placing.
    const lastPoints = inFinal ? (wonFinal ? '6' : '3') : wonFinal ? '2' : '1';
    return {
      firsts,
      seconds,
      others,
      wins,
      points: 5 * firsts + 3 * seconds + others + wins,
      played,
      matches: matches.map((match, index) => ({
        ...match,
        points: index === 0 ? lastPoints : match.won ? '1' : '',
        testformat: false,
      })),
    };
  }

  /**
   * Standings are sorted by points, then by tournaments played, then by the
   * percentage of matches won, all highest first, and last by short name.
   */
  private static sortKey(row: RaceRow): string {
    const pad = (value: number, width: number): string => {
      const text = String(Math.abs(value)).padStart(width, '0');
      return value < 0 ? `-${text}` : text;
    };
    return [
      pad(99 - row.points, 2),
      pad(99 - row.tournaments, 2),
      pad(Math.trunc((100.0 - row.winningPercent) * 100000000000), 14),
      row.alias,
    ].join('|');
  }

  private static dateNumber(date: string): number {
    return Number(date.replaceAll('-', ''));
  }
}
