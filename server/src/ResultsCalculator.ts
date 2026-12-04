import { PlayerList } from './PlayerList.js';
import { PointsRace, type SeasonStandings } from './PointsRace.js';
import { RatingCalculator, type RatedMatch, type RatingSnapshot } from './RatingCalculator.js';
import type { DiagramPlayer, Player, ResultsInput } from './resultsTypes.js';
import { TournamentReader, type PreparedTournament } from './TournamentReader.js';

/** One row of the ranking list. */
export interface RankingRow {
  rank: number;
  name: string;
  rating: number;
  /** Change in rating and in rank since the previous week with a tournament. */
  change: number;
  rankChange: number;
}

export interface TournamentWithMatches extends PreparedTournament {
  matches: RatedMatch[];
}

export interface RatingDiagram {
  /** One label per week with a tournament, written `year-week`. */
  periods: string[];
  players: { name: string; color: [number, number, number]; ratings: (number | null)[] }[];
}

/** Everything the results pages show. */
export interface Results {
  players: PlayerList;
  /** The latest tournament first. */
  tournaments: TournamentWithMatches[];
  matches: RatedMatch[];
  lastTournamentDate: string | undefined;
  /** Each player's rating after the last match. */
  ratings: Map<string, number>;
  /** The full names of those who have played a match in the last year. */
  activePlayers: Set<string>;
  ranking: RankingRow[];
  diagramUnder1600: RatingDiagram;
  diagramOver1600: RatingDiagram;
  /** The latest season first; it is the current one. */
  seasons: SeasonStandings[];
  warnings: string[];
}

/**
 * Computes everything from the beginning: the ratings match by match, who is
 * active, the ranking, the rating diagrams and every season of Poängjakten.
 * It reads nothing but its input and keeps no state, so the same files and the
 * same date always give the same results.
 */
export class ResultsCalculator {
  /**
   * `oneYearAgo` (`yyyy-mm-dd`) decides who is active: those whose latest match
   * is after it. Only active players are ranked and counted in Poängjakten.
   */
  static compute(input: ResultsInput, oneYearAgo: string): Results {
    const players = new PlayerList(input.players);
    const reader = new TournamentReader(players);
    const prepared = [...input.tournaments]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((stored) => reader.prepare(stored));

    const rated = new RatingCalculator(players).rate(prepared);
    const byTournament = new Map<PreparedTournament, RatedMatch[]>();
    for (const match of rated.matches) {
      const list = byTournament.get(match.tournament);
      if (list) list.push(match);
      else byTournament.set(match.tournament, [match]);
    }
    const tournaments = prepared
      .map((tournament) => ({ ...tournament, matches: byTournament.get(tournament) ?? [] }))
      .reverse();

    const activePlayers = ResultsCalculator.activePlayers(tournaments, oneYearAgo);
    const snapshots = rated.snapshots.filter((s) => s.year >= input.diagram.startYear);

    const seasons = [...input.seasons].sort((a, b) =>
      a.start < b.start ? 1 : a.start > b.start ? -1 : 0,
    );
    const candidates = [
      ...new Set(
        prepared
          .filter((tournament) => tournament.poangjakt)
          .flatMap((tournament) => tournament.participants.map((p) => p.name)),
      ),
    ].filter((name) => activePlayers.has(name));

    return {
      players,
      tournaments,
      matches: rated.matches,
      lastTournamentDate: prepared.at(-1)?.date,
      ratings: rated.ratings,
      activePlayers,
      ranking: ResultsCalculator.ranking(snapshots, activePlayers, input.players),
      diagramUnder1600: ResultsCalculator.diagram(input.diagram.under1600, snapshots, players),
      diagramOver1600: ResultsCalculator.diagram(input.diagram.over1600, snapshots, players),
      seasons: new PointsRace(players).standings(seasons, prepared, candidates),
      warnings: rated.warnings,
    };
  }

  /** The date one year before `today`, as `yyyy-mm-dd`. */
  static oneYearBefore(today: Date): string {
    const date = new Date(today);
    date.setUTCFullYear(date.getUTCFullYear() - 1);
    return date.toISOString().slice(0, 10);
  }

  /** Those whose latest match, a bye or walk-over included, is after `oneYearAgo`. */
  private static activePlayers(
    tournaments: TournamentWithMatches[],
    oneYearAgo: string,
  ): Set<string> {
    const latest = new Map<string, string>();
    // The latest tournament comes first, so the first date found for a player is their latest.
    for (const tournament of tournaments) {
      for (const match of tournament.matches) {
        for (const name of [match.winner.name, match.loser.name]) {
          if (!latest.has(name)) latest.set(name, tournament.date);
        }
      }
    }
    return new Set(
      [...latest]
        .filter(([name, date]) => name !== PlayerList.BYE && date > oneYearAgo)
        .map(([name]) => name),
    );
  }

  /**
   * The active players by rating after the last week, with the change since
   * the week before it. Both weeks rank the same players, those active now.
   */
  private static ranking(
    snapshots: RatingSnapshot[],
    active: Set<string>,
    players: Player[],
  ): RankingRow[] {
    const ranked = (snapshot: RatingSnapshot): { name: string; rating: number; rank: number }[] =>
      players
        .filter((player) => active.has(player.name))
        .map((player) => ({ name: player.name, rating: snapshot.ratings.get(player.name) ?? 0 }))
        .sort((a, b) => b.rating - a.rating)
        .map((row, index) => ({ ...row, rank: index + 1 }));
    const last = snapshots.at(-1);
    if (!last) return [];
    const previous = new Map(
      (snapshots.length > 1 ? ranked(snapshots.at(-2)!) : []).map((row) => [row.name, row]),
    );
    return ranked(last).map((row) => {
      const before = previous.get(row.name);
      return {
        ...row,
        change: before ? row.rating - before.rating : 0,
        rankChange: before ? row.rank - before.rank : 0,
      };
    });
  }

  private static diagram(
    shown: DiagramPlayer[],
    snapshots: RatingSnapshot[],
    players: PlayerList,
  ): RatingDiagram {
    return {
      periods: snapshots.map((snapshot) => `${snapshot.year}-${snapshot.week}`),
      players: shown.map(({ name, color }) => ({
        name: players.alias(name),
        color,
        ratings: snapshots.map((snapshot) => snapshot.ratings.get(name) ?? null),
      })),
    };
  }
}
