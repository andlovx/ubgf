// The files of the results directory (`RESULTS_DIR`), as they are stored: the
// players, one file per tournament, and the settings. Everything shown on the
// ranking, Poängjakten and tournament pages is computed from these.

/** A player in the club's list. `name` is the identity; matches may also use `alias`. */
export interface Player {
  name: string;
  alias?: string;
  /** The rating the player had before their first match here: 1500 for a new player. */
  startRating: number;
  /** The player's number with the Swedish federation, SBGF. */
  sbgf?: number;
  /** The file name of the player's profile on the old site, such as `johan.htm`. */
  profile?: string;
}

/** An eXtreme Gammon analysis of a match: its file and each player's performance rating. */
export interface XgMatch {
  file: string;
  pr1?: number;
  pr2?: number;
}

/** One match. The players are written by name or alias; `Bye` is a player with no opponent. */
export interface TournamentMatch {
  p1: string;
  p2: string;
  s1?: number;
  s2?: number;
  /** Won on walk-over: counted as a win, but not rated. */
  wo?: boolean;
  /** A link to the recorded match. */
  stream?: string;
  xg?: XgMatch;
}

export interface TournamentRound {
  round: number;
  /** The match length, in points. */
  length: number;
  matches: TournamentMatch[];
  /** The tournament's winner, on its last round. */
  winner?: string;
  /** Monrad: who won in this round. A cup leaves it out: the winners are those in the next round. */
  winners?: string[];
}

export interface Tournament {
  name: string;
  /** Whether the tournament counts in Poängjakten. */
  poangjakt: boolean;
  /** The points format tried in four tournaments in early 2025. */
  testformat?: boolean;
  /** The tournament's id with SBGF, when it was fetched from there. */
  sbgfId?: number;
  rounds: TournamentRound[];
}

/** A tournament with the id its file name gives it, such as `2026-11-19-1830-torsdagsturnering`. */
export interface StoredTournament {
  id: string;
  tournament: Tournament;
}

/** One season of Poängjakten: the tournaments from `start` to `end` that count in it. */
export interface Season {
  year: number;
  term: 'var' | 'host';
  /** First and last date, `yyyy-mm-dd`. */
  start: string;
  end: string;
}

export interface DiagramPlayer {
  name: string;
  /** Red, green and blue, 0 to 255. */
  color: [number, number, number];
}

/** What the two rating diagrams show: from which year, and which players in which colours. */
export interface DiagramSettings {
  startYear: number;
  under1600: DiagramPlayer[];
  over1600: DiagramPlayer[];
}

/** Everything a computation reads. */
export interface ResultsInput {
  players: Player[];
  tournaments: StoredTournament[];
  seasons: Season[];
  diagram: DiagramSettings;
}
