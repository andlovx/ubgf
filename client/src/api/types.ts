// Response and request shapes of the server's API, mirrored by hand.

/** `root` is a supervisor listed in the server's `SUPER_USERS`; it cannot be assigned. */
export type Role = 'user' | 'admin' | 'root';
export type Visibility = 'public' | 'users' | 'admins';

export interface User {
  id: number;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  lastLoginAt: string | null;
  /** Whether the user can log in with a password. */
  hasPassword: boolean;
}

export interface UserInput {
  name: string;
  email: string;
  role: Exclude<Role, 'root'>;
}

export interface Me {
  user: User | null;
  providers: string[];
  /** Whether visitors may apply for membership. */
  signupOpen: boolean;
  /** Applications waiting for approval; only sent to administrators. */
  applications?: number;
}

/** An application for membership, as administrators see it. */
export interface Application extends User {
  /** What the applicant wrote to the board, if anything. */
  note: string | null;
  /** When the application was made (UTC, as SQLite writes it). */
  createdAt: string;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  note: string;
}

export interface Settings {
  /** '1' when visitors may apply for membership, '0' when not. */
  signup_enabled: string;
  /** '1' when snow falls over the home page ("Visa snöfall"), '0' when not. */
  snow_enabled: string;
  site_title: string;
  site_tagline: string;
  home_page: string;
  /** Slugs of the pages in the header's main menu, in order, comma-separated. */
  main_menu: string;
  /** Slugs of the pages listed first under the main menu, in order, comma-separated. */
  footer_menu: string;
  /** Slugs of pages left out of the menus, comma-separated. */
  hidden_pages: string;
  /** The oldest year of Arkiv's news the home page shows; empty: only the latest. */
  home_news_until: string;
}

export interface PageSummary {
  slug: string;
  title: string;
  visibility: Visibility;
  updatedAt: string;
  /** An address on another site: links to the page lead straight there. */
  redirect?: string;
}

export interface RenderedPage extends PageSummary {
  html: string;
}

export interface PageSourceDocument extends PageSummary {
  markdown: string;
}

/** An image uploaded in the page editor. `url` is what goes into the page's Markdown. */
export interface UploadedImage {
  name: string;
  url: string;
  size: number;
  updatedAt: string;
}

export interface PageInput {
  title: string;
  visibility: Visibility;
  markdown: string;
  /** Empty for a page shown as usual. */
  redirect: string;
}

// --- results: players, tournaments and Poängjakten ------------------------------

/** A player in the club's list. A match names a player by `name` or `alias`. */
export interface Player {
  name: string;
  alias?: string;
  startRating: number;
  sbgf?: number;
  profile?: string;
}

/** A player with what the results say about them. */
export interface PlayerRow extends Player {
  rating: number;
  lastMatch: string | null;
  /** Has played a match in the last year. */
  active: boolean;
}

export interface TournamentMatch {
  p1: string;
  p2: string;
  s1?: number;
  s2?: number;
  /** Won on walk-over. */
  wo?: boolean;
  stream?: string;
  xg?: { file: string; pr1?: number; pr2?: number };
}

export interface TournamentRound {
  round: number;
  length: number;
  matches: TournamentMatch[];
  /** The tournament's winner, on its last round. */
  winner?: string;
  /** Monrad: who won in this round. A cup leaves it out. */
  winners?: string[];
}

export interface Tournament {
  name: string;
  poangjakt: boolean;
  testformat?: boolean;
  sbgfId?: number;
  rounds: TournamentRound[];
}

/** A tournament in the list under Admin. */
export interface TournamentSummary {
  id: string;
  date: string;
  time: string;
  name: string;
  poangjakt: boolean;
  monrad: boolean;
  players: number;
  winner: string | null;
}

export interface TournamentDocument {
  id: string;
  date: string;
  time: string;
  tournament: Tournament;
}

export interface TournamentInput {
  date: string;
  time: string;
  tournament: Tournament;
}

export interface Season {
  year: number;
  term: 'var' | 'host';
  start: string;
  end: string;
}

/** A player in a rating diagram, with the colour of their line. */
export interface DiagramPlayer {
  name: string;
  /** Red, green and blue, 0 to 255. */
  color: [number, number, number];
}

/** What the rating diagram shows: from which year, and which players in which colours. */
export interface DiagramSettings {
  startYear: number;
  players: DiagramPlayer[];
}

/** A rating diagram as the server computes it. */
export interface RatingDiagram {
  /** One label per week with a tournament, written `year-week`. */
  periods: string[];
  /** In the order sent; `name` is the player's short name. */
  players: { name: string; color: [number, number, number]; ratings: (number | null)[] }[];
}

/** What the last "Räkna om allt" did. */
export interface RebuildStatus {
  at: string;
  ok: boolean;
  tournaments: number;
  players: number;
  pagesWritten: number;
  errors: string[];
  warnings: string[];
}

/** How the exchange of content with GitHub is going. */
export interface ContentSyncStatus {
  enabled: boolean;
  ok: boolean;
  lastSyncedAt: string | null;
  /** How many commits wait to be pushed. */
  pending: number;
  /** What is wrong, in Swedish. */
  error: string | null;
}

/** A tournament SBGF has registered that is not fetched yet, with what the server proposes. */
export interface SbgfTournament {
  id: number;
  date: string;
  name: string;
  /** The club's own, judging by its name. SBGF lists every club's tournaments. */
  club: boolean;
  /** Proposed to count in Poängjakten. */
  poangjakt: boolean;
}

export interface SbgfSearch {
  tournaments: SbgfTournament[];
  /** How many tournaments of the period are already fetched, and so left out. */
  alreadyFetched: number;
}

/** A tournament fetched from SBGF, to be checked and saved. */
export interface SbgfDraft {
  sbgfId: number;
  date: string;
  time: string;
  tournament: Tournament;
  unknownPlayers: { name: string; sbgf: number }[];
}

// --- the club's library -----------------------------------------------------------

export interface Book {
  id: number;
  title: string;
  author: string;
  /** The club ("UBGF") or a member who lends the book out. */
  owner: string;
  kind: string;
  /** What a new copy costs, as written. */
  price: string;
  /** Where a new copy can be bought. */
  source: string;
  note: string;
  missing: boolean;
}

export type BookInput = Omit<Book, 'id'>;

export interface Loan {
  id: number;
  bookId: number;
  borrowerName: string;
  userId: number | null;
  lentOn: string;
  dueOn: string | null;
  note: string;
  returnedOn: string | null;
}

export type LoanInput = Pick<Loan, 'borrowerName' | 'userId' | 'lentOn' | 'dueOn' | 'note'>;

export interface BookWithLoan extends Book {
  /** The loan the book is out on, or null when it is in. */
  loan: Loan | null;
}

/** A book the club may buy. */
export interface BookWish {
  id: number;
  title: string;
  author: string;
  link: string;
}

export type BookWishInput = Omit<BookWish, 'id'>;

/** A book as anyone may see it, on the page Bibliotek (`klubb-bibliotek`). */
export interface CatalogueBook {
  title: string;
  author: string;
  owner: string;
  kind: string;
  status: 'in' | 'out' | 'missing';
}
