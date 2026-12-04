import { PlayerList } from './PlayerList.js';
import { RatingFormula } from './RatingFormula.js';
import { ResultsError } from './ResultsError.js';
import type { PreparedMatch, PreparedRound, PreparedTournament } from './TournamentReader.js';

export interface RatedPlayer {
  name: string;
  alias: string;
  /** The rating after the match; undefined for a bye. */
  newRating: number | undefined;
}

/** One match with what it did to the ratings. */
export interface RatedMatch {
  tournament: PreparedTournament;
  round: number;
  length: number;
  /** Points moved from the loser to the winner. */
  adjustment: number;
  /** A bye and a walk-over are not rated. */
  rated: boolean;
  winner: RatedPlayer;
  loser: RatedPlayer;
  winningPercent: number;
  stream: string;
  /** The XG analysis, with the performance ratings in the order winner, loser. */
  xg?: { file: string; winnerPr: number | undefined; loserPr: number | undefined };
}

/** The ratings of all players after the last match of a week. */
export interface RatingSnapshot {
  year: number;
  week: number;
  ratings: ReadonlyMap<string, number>;
}

export interface RatingResult {
  /** Every match, in the order they were rated. */
  matches: RatedMatch[];
  /** The ratings after the last match. */
  ratings: Map<string, number>;
  /** One snapshot per week with a match, in order, after the starting point at the end of 2019. */
  snapshots: RatingSnapshot[];
  warnings: string[];
}

/**
 * Rates every match of every tournament, in the order they were played,
 * starting from each player's start rating. Ratings change after each match,
 * so the order of the tournaments, of the rounds and of the matches in a round
 * all matter.
 */
export class RatingCalculator {
  constructor(private readonly players: PlayerList) {}

  /** `tournaments` must be in the order they were played. */
  rate(tournaments: PreparedTournament[]): RatingResult {
    const ratings = new Map(
      this.players.players.map((player) => [player.name, player.startRating]),
    );
    const matches: RatedMatch[] = [];
    const warnings = new Set<string>();
    const snapshots = new Map<string, RatingSnapshot>();
    snapshots.set('2019|52', { year: 2019, week: 52, ratings: new Map(ratings) });

    for (const tournament of tournaments) {
      // Rounds in order; the sort is stable, so two entries for a round keep their order.
      const rounds = [...tournament.rounds].sort((a, b) => a.round - b.round);
      // Find every winner first, so a faulty tournament changes no ratings.
      const pairs = rounds.flatMap((round) =>
        round.matches.map((match) => ({
          round,
          match,
          ...this.result(match, round, tournament, ratings, warnings),
        })),
      );
      for (const { round, match, winner, loser } of pairs) {
        matches.push(
          RatingCalculator.rateMatch(
            tournament,
            round,
            match,
            winner,
            loser,
            ratings,
            this.players,
          ),
        );
      }
      if (pairs.length > 0) {
        snapshots.set(`${tournament.year}|${tournament.week}`, {
          year: tournament.year,
          week: tournament.week,
          ratings: new Map(ratings),
        });
      }
    }
    return {
      matches,
      ratings,
      snapshots: [...snapshots.values()].sort((a, b) => a.year - b.year || a.week - b.week),
      warnings: [...warnings].sort(),
    };
  }

  /** Who won a match, after checking that the match can be rated at all. */
  private result(
    match: PreparedMatch,
    round: PreparedRound,
    tournament: PreparedTournament,
    ratings: Map<string, number>,
    warnings: Set<string>,
  ): { winner: string; loser: string } {
    const { player1, player2 } = match;
    const where = `${tournament.date} ${tournament.name}, omgång ${round.round}`;
    for (const player of [player1, player2]) {
      if (player !== PlayerList.BYE && !ratings.has(player)) {
        throw new ResultsError(`${where}: spelaren ”${player}” finns inte i spelarlistan`);
      }
    }
    const won1 = round.winners.has(player1);
    const won2 = round.winners.has(player2);
    if (won1 && won2) {
      throw new ResultsError(
        `${where}: både ${player1} och ${player2} står som vinnare. Bara en kan vinna matchen.`,
      );
    }
    if (won1) return { winner: player1, loser: player2 };
    if (won2) return { winner: player2, loser: player1 };
    if (player1 === PlayerList.BYE && player2 === PlayerList.BYE) {
      return { winner: player1, loser: player2 };
    }
    if (player1 !== PlayerList.BYE && player2 !== PlayerList.BYE) {
      warnings.add(`${where}: ingen vinnare hittades för ${player1} och ${player2}`);
    }
    throw new ResultsError(
      `${where}: det går inte att se vem som vann mellan ${player1} och ${player2}. ` +
        'Ange vinnarna för omgången, eller rätta spelarna i nästa omgång.',
    );
  }

  private static rateMatch(
    tournament: PreparedTournament,
    round: PreparedRound,
    match: PreparedMatch,
    winner: string,
    loser: string,
    ratings: Map<string, number>,
    players: PlayerList,
  ): RatedMatch {
    const rated = loser !== PlayerList.BYE && !match.wo;
    const winnerRating = ratings.get(winner);
    const loserRating = ratings.get(loser);
    let adjustment = 0;
    if (rated && winnerRating !== undefined && loserRating !== undefined) {
      adjustment = RatingFormula.adjustment(winnerRating, loserRating, round.length);
    }
    const newWinner =
      adjustment === 0 || winnerRating === undefined ? winnerRating : winnerRating + adjustment;
    const newLoser =
      adjustment === 0 || loserRating === undefined ? loserRating : loserRating - adjustment;
    if (newWinner !== undefined) ratings.set(winner, newWinner);
    if (rated && newLoser !== undefined) ratings.set(loser, newLoser);

    const result: RatedMatch = {
      tournament,
      round: round.round,
      length: round.length,
      adjustment,
      rated,
      winner: { name: winner, alias: players.alias(winner), newRating: newWinner },
      loser: { name: loser, alias: players.alias(loser), newRating: newLoser },
      winningPercent:
        rated && newWinner !== undefined && newLoser !== undefined
          ? RatingFormula.winningPercent(newWinner, newLoser, round.length)
          : 100,
      stream: match.stream ?? '',
    };
    if (match.xg) {
      const { file, pr1, pr2 } = match.xg;
      result.xg =
        winner === match.player1
          ? { file, winnerPr: pr1, loserPr: pr2 }
          : { file, winnerPr: pr2, loserPr: pr1 };
    }
    return result;
  }
}
