import type { Player, Season, Tournament, TournamentRound } from '../api/types';

/**
 * What the tournament editor needs to know about a tournament: who has won
 * each match, which players are unknown, and how to turn a cup into a Monrad
 * tournament and back. It mirrors how the server reads a tournament.
 */
export class TournamentForm {
  static readonly BYE = 'Bye';

  /** A Monrad tournament says who won each round; a cup leaves it to the next round. */
  static isMonrad(tournament: Tournament): boolean {
    return tournament.rounds.some((round) => round.winners !== undefined);
  }

  /**
   * Who won in the round at `index`: those the round lists, else the
   * tournament's winner if the round names one, else everyone in the next round.
   */
  static winners(tournament: Tournament, index: number): Set<string> {
    const round = tournament.rounds[index];
    if (!round) return new Set();
    if (round.winners) return new Set(round.winners);
    if (round.winner) return new Set([round.winner]);
    const next = tournament.rounds.filter((other) => other.round === round.round + 1);
    return new Set(
      next
        .flatMap((other) => other.matches.flatMap((match) => [match.p1, match.p2]))
        .filter((name) => name && name !== TournamentForm.BYE),
    );
  }

  /** The same tournament with every round listing its winners, as they follow from the cup. */
  static toMonrad(tournament: Tournament): Tournament {
    return {
      ...tournament,
      rounds: tournament.rounds.map((round, index): TournamentRound => {
        const last = index === tournament.rounds.length - 1;
        if (last && round.matches.length <= 1) return round;
        const playing = new Set(round.matches.flatMap((match) => [match.p1, match.p2]));
        const winners = [...TournamentForm.winners(tournament, index)].filter((name) =>
          playing.has(name),
        );
        return { ...round, winners };
      }),
    };
  }

  /** The same tournament without the listed winners: the next round then decides them. */
  static toCup(tournament: Tournament): Tournament {
    return {
      ...tournament,
      rounds: tournament.rounds.map((round) => {
        const { winners: _winners, ...rest } = round;
        return rest;
      }),
    };
  }

  /** The names in the tournament that are neither a player's name nor an alias. */
  static unknownPlayers(tournament: Tournament, players: Player[]): string[] {
    const known = new Set<string>([TournamentForm.BYE]);
    for (const player of players) {
      known.add(player.name);
      if (player.alias) known.add(player.alias);
    }
    const names = tournament.rounds.flatMap((round) =>
      round.matches.flatMap((match) => [match.p1, match.p2]),
    );
    return [
      ...new Set(names.map((name) => name.trim()).filter((name) => name && !known.has(name))),
    ];
  }

  /** The SBGF number a tournament gives a name, when one of its matches carries it. */
  static sbgfOf(tournament: Tournament, name: string): number | undefined {
    for (const round of tournament.rounds) {
      for (const match of round.matches) {
        if (match.p1 === name && match.s1) return match.s1;
        if (match.p2 === name && match.s2) return match.s2;
      }
    }
    return undefined;
  }

  /**
   * The address of the editor for a tournament fetched from SBGF. `next` are
   * the tournaments to review after it, each with whether it is marked for
   * Poängjakten, and `position` and `total` say where in the review this one is.
   */
  static reviewPath(
    queue: { id: number; poangjakt: boolean }[],
    position = 1,
    total = queue.length,
  ): string {
    const [first, ...next] = queue;
    if (!first) return '/admin/turneringar';
    const params = new URLSearchParams({ sbgf: String(first.id), pj: first.poangjakt ? '1' : '0' });
    if (total > 1) {
      params.set('ko', next.map((entry) => `${entry.id}:${entry.poangjakt ? 1 : 0}`).join(','));
      params.set('nr', `${position}-${total}`);
    }
    return `/admin/turneringar/ny?${params}`;
  }

  /** The review an editor address carries: what comes next, and where in the review it is. */
  static review(params: URLSearchParams): {
    next: { id: number; poangjakt: boolean }[];
    position: number;
    total: number;
  } {
    const next = (params.get('ko') ?? '')
      .split(',')
      .map((entry) => entry.split(':'))
      .filter(([id]) => /^\d+$/.test(id ?? ''))
      .map(([id, poangjakt]) => ({ id: Number(id), poangjakt: poangjakt === '1' }));
    const [position = 1, total = 1] = (params.get('nr') ?? '').split('-').map(Number);
    return { next, position: position || 1, total: total || 1 };
  }

  /** A tournament with one empty round, for entering one by hand. */
  static empty(): Tournament {
    return {
      name: '',
      poangjakt: true,
      rounds: [{ round: 1, length: 7, matches: [{ p1: '', p2: '' }] }],
    };
  }

  static seasonName(season: Season): string {
    return `${season.term === 'var' ? 'Våren' : 'Hösten'} ${season.year}`;
  }

  /** The season a date (`yyyy-mm-dd`) falls in, if any. */
  static seasonOf(date: string, seasons: Season[]): Season | undefined {
    return seasons.find((season) => season.start <= date && date <= season.end);
  }
}
