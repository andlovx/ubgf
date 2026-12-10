import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/** `root` is never stored: it is an account whose email is listed in `SUPER_USERS` in `.env`. */
export type Role = 'user' | 'admin' | 'root';
export type StoredRole = Exclude<Role, 'root'>;

export interface User {
  id: number;
  /** Lower-case, and unique: the email is what identifies an account at login. */
  email: string;
  name: string;
  avatarUrl: string | null;
  role: Role;
  createdAt: string;
  lastLoginAt: string | null;
  /** Whether the user can log in with a password. */
  hasPassword: boolean;
  /** `pending`: an application for membership that an administrator has not yet approved. */
  status: UserStatus;
}

export type UserStatus = 'active' | 'pending';

/** An application for membership, as administrators see it. */
export interface Application extends User {
  /** What the applicant wrote to the board, if anything. */
  note: string | null;
}

/** A root (supervisor) account, defined by an entry of `SUPER_USERS` in `.env`. */
export interface SuperUser {
  name: string;
  email: string;
}

export interface UserInput {
  email: string;
  name: string;
  role: StoredRole;
}

/**
 * Every setting the application knows about, with its default. Settings are
 * site configuration and are readable by everyone, so nothing secret belongs here.
 */
export const SETTING_DEFAULTS = {
  /** '1' when visitors may apply for membership on the Bli medlem page, '0' when not. */
  signup_enabled: '1',
  /** '1' when snow falls over the home page ("Visa snöfall" under Admin), '0' when not. */
  snow_enabled: '0',
  site_title: 'UBGF',
  site_tagline: 'Uppsala Backgammonförening',
  home_page: 'index',
  /** Slugs of the pages in the header's main menu, in order, comma-separated. */
  main_menu: 'index,turneringar,poangjakten,rankinglista,klubb-bibliotek,arkiv,youtube,facebook',
  /**
   * Slugs of the pages listed first under the main menu, in order, comma-separated; the
   * other pages follow in alphabetical order. The home page's slug makes a link
   * to the site's root.
   */
  footer_menu: 'index,about-us,kontaktinfo,kalender,lankar',
  /**
   * Slugs of pages left out of the menus, comma-separated: they are reached
   * through links on other pages.
   */
  hidden_pages: '',
  /**
   * The oldest section of Arkiv's news (a year, such as '2025') the home page shows,
   * from the latest down ("Nyheter på startsidan till och med" under Admin); empty
   * shows only the latest.
   */
  home_news_until: '',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = Record<SettingKey, string>;

/** Ordered schema migrations; `PRAGMA user_version` records how many have run. */
const MIGRATIONS = [
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE users (
    id          INTEGER PRIMARY KEY,
    provider    TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    email       TEXT,
    name        TEXT NOT NULL,
    avatar_url  TEXT,
    role        TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (provider, provider_id)
  );
  CREATE TABLE sessions (
    sid        TEXT PRIMARY KEY,
    data       TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_expires_at ON sessions (expires_at);
  `,
  // Accounts are identified by email instead of by login provider, so that an
  // administrator can add a user before they have ever logged in. Rows that
  // share an email are merged (an administrator row wins); rows without an
  // email are dropped, since they can no longer log in.
  `
  CREATE TABLE users_new (
    id            INTEGER PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    avatar_url    TEXT,
    role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TEXT
  );
  INSERT OR IGNORE INTO users_new (id, email, name, avatar_url, role, created_at)
    SELECT id, lower(email), name, avatar_url, role, created_at
    FROM users WHERE email IS NOT NULL AND email <> ''
    ORDER BY (role = 'admin') DESC, id;
  DROP TABLE users;
  ALTER TABLE users_new RENAME TO users;
  `,
  // An optional password, as a one-way hash (see PasswordHasher), for logging
  // in without Google or Facebook.
  `
  ALTER TABLE users ADD COLUMN password_hash TEXT;
  `,
  // Applications for membership are users with the status 'pending', who
  // cannot log in until an administrator approves them.
  `
  ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending'));
  ALTER TABLE users ADD COLUMN signup_note TEXT;
  `,
  // The club's library: its books, who has borrowed them, and books the club
  // may buy. A loan keeps the borrower's name even when it also names a user,
  // so it survives that user being removed.
  `
  CREATE TABLE books (
    id         INTEGER PRIMARY KEY,
    title      TEXT NOT NULL,
    author     TEXT NOT NULL DEFAULT '',
    owner      TEXT NOT NULL DEFAULT '',
    kind       TEXT NOT NULL DEFAULT 'Bok',
    price      TEXT NOT NULL DEFAULT '',
    source     TEXT NOT NULL DEFAULT '',
    note       TEXT NOT NULL DEFAULT '',
    missing    INTEGER NOT NULL DEFAULT 0 CHECK (missing IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE loans (
    id            INTEGER PRIMARY KEY,
    book_id       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    borrower_name TEXT NOT NULL,
    user_id       INTEGER REFERENCES users (id) ON DELETE SET NULL,
    lent_on       TEXT NOT NULL,
    due_on        TEXT,
    note          TEXT NOT NULL DEFAULT '',
    returned_on   TEXT
  );
  CREATE INDEX loans_book ON loans (book_id);
  CREATE UNIQUE INDEX loans_one_open_per_book ON loans (book_id) WHERE returned_on IS NULL;
  CREATE TABLE book_wishes (
    id     INTEGER PRIMARY KEY,
    title  TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    link   TEXT NOT NULL DEFAULT ''
  );
  `,
];

/** Never the password hash itself: only whether there is one. */
const USER_COLUMNS = `
  id, email, name, avatar_url AS avatarUrl, role,
  created_at AS createdAt, last_login_at AS lastLoginAt,
  password_hash IS NOT NULL AS hasPassword, status
`;

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export class Db {
  readonly sqlite: Database.Database;

  static isSettingKey(key: string): key is SettingKey {
    return Object.hasOwn(SETTING_DEFAULTS, key);
  }

  static isValidEmail(value: unknown): value is string {
    return typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value);
  }

  /** `file` may be `:memory:` for tests. `superUsers` are the root accounts from `.env`. */
  constructor(
    file: string,
    private readonly superUsers: readonly SuperUser[] = [],
  ) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.sqlite = new Database(file);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
    this.migrate();
  }

  private migrate(): void {
    const current = this.sqlite.pragma('user_version', { simple: true }) as number;
    for (let version = current; version < MIGRATIONS.length; version++) {
      this.sqlite.transaction(() => {
        this.sqlite.exec(MIGRATIONS[version]!);
        this.sqlite.pragma(`user_version = ${version + 1}`);
      })();
    }
  }

  close(): void {
    this.sqlite.close();
  }

  // --- settings -----------------------------------------------------------

  getSettings(): Settings {
    const rows = this.sqlite.prepare('SELECT key, value FROM settings').all() as {
      key: string;
      value: string;
    }[];
    const settings: Settings = { ...SETTING_DEFAULTS };
    for (const row of rows) {
      if (Db.isSettingKey(row.key)) settings[row.key] = row.value;
    }
    return settings;
  }

  setSettings(values: Partial<Settings>): void {
    const upsert = this.sqlite.prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    );
    this.sqlite.transaction(() => {
      for (const [key, value] of Object.entries(values)) upsert.run(key, value);
    })();
  }

  // --- users --------------------------------------------------------------

  /** Applies the super users from `.env` on top of a stored row: their role and name. */
  private effective<T extends User | undefined>(user: T): T {
    if (!user) return user;
    // SQLite answers the IS NOT NULL test with 0 or 1.
    const row = { ...user, hasPassword: Boolean(user.hasPassword) };
    const superUser = this.superUser(row.email);
    return (superUser ? { ...row, role: 'root', name: superUser.name } : row) as T;
  }

  private superUser(email: string): SuperUser | undefined {
    const address = email.toLowerCase();
    return this.superUsers.find((entry) => entry.email === address);
  }

  isRoot(email: string): boolean {
    return this.superUser(email) !== undefined;
  }

  getUser(id: number): User | undefined {
    return this.effective(
      this.sqlite.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as
        User | undefined,
    );
  }

  getUserByEmail(email: string): User | undefined {
    return this.effective(
      this.sqlite
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`)
        .get(email.toLowerCase()) as User | undefined,
    );
  }

  /** The members: everyone but those whose application is waiting. */
  listUsers(): User[] {
    const users = this.sqlite
      .prepare(
        `SELECT ${USER_COLUMNS} FROM users WHERE status = 'active'
         ORDER BY name COLLATE NOCASE, id`,
      )
      .all() as User[];
    return users.map((user) => this.effective(user));
  }

  // --- applications for membership -----------------------------------------

  /** Applications waiting for approval, oldest first. */
  listApplications(): Application[] {
    const rows = this.sqlite
      .prepare(
        `SELECT ${USER_COLUMNS}, signup_note AS note FROM users WHERE status = 'pending'
         ORDER BY created_at, id`,
      )
      .all() as Application[];
    return rows.map((row) => this.effective(row));
  }

  countApplications(): number {
    return (
      this.sqlite.prepare(`SELECT count(*) AS n FROM users WHERE status = 'pending'`).get() as {
        n: number;
      }
    ).n;
  }

  /**
   * Stores an application. `passwordHash` is null for one made through Google
   * or Facebook. The caller checks first that the email is free.
   */
  createApplication(
    input: { email: string; name: string; note: string | null },
    passwordHash: string | null,
  ): void {
    this.sqlite
      .prepare(
        `INSERT INTO users (email, name, role, status, signup_note, password_hash)
         VALUES (@email, @name, 'user', 'pending', @note, @passwordHash)`,
      )
      .run({ ...input, email: input.email.toLowerCase(), passwordHash });
  }

  /** Makes an application a member. Returns the member, or undefined if there was no such application. */
  approveApplication(id: number): User | undefined {
    return this.effective(
      this.sqlite
        .prepare(
          `UPDATE users SET status = 'active', signup_note = NULL
           WHERE id = ? AND status = 'pending' RETURNING ${USER_COLUMNS}`,
        )
        .get(id) as User | undefined,
    );
  }

  /** Whether the address has an application waiting. */
  isPending(email: string): boolean {
    return (
      this.sqlite
        .prepare(`SELECT 1 FROM users WHERE email = ? AND status = 'pending'`)
        .get(email.toLowerCase()) !== undefined
    );
  }

  /** The caller checks first that the email is free. */
  createUser(input: UserInput): User {
    return this.effective(
      this.sqlite
        .prepare(
          `INSERT INTO users (email, name, role) VALUES (@email, @name, @role)
           RETURNING ${USER_COLUMNS}`,
        )
        .get({ ...input, email: input.email.toLowerCase() }) as User,
    );
  }

  /**
   * The stored password hash for an address, or undefined when the address
   * has no account or the account no password. Only `Passwords` reads it.
   */
  passwordHash(email: string): string | undefined {
    const row = this.sqlite
      .prepare('SELECT password_hash AS hash FROM users WHERE email = ?')
      .get(email.toLowerCase()) as { hash: string | null } | undefined;
    return row?.hash ?? undefined;
  }

  /** Stores a password hash for a user, or removes the password with null. */
  setPasswordHash(id: number, hash: string | null): void {
    this.sqlite.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
  }

  /**
   * Makes sure a super user from `.env` has a row, so a password can be set
   * for them before their first login. Returns the account.
   */
  ensureSuperUser(email: string): User | undefined {
    const superUser = this.superUser(email);
    if (superUser) {
      this.sqlite
        .prepare(
          `INSERT INTO users (email, name, role) VALUES (?, ?, 'user')
           ON CONFLICT (email) DO NOTHING`,
        )
        .run(superUser.email, superUser.name);
    }
    return this.getUserByEmail(email);
  }

  /** Changes the given fields and leaves the others as they are. */
  updateUser(id: number, changes: Partial<UserInput>): User | undefined {
    return this.effective(
      this.sqlite
        .prepare(
          `UPDATE users SET
             email = COALESCE(@email, email),
             name = COALESCE(@name, name),
             role = COALESCE(@role, role)
           WHERE id = @id RETURNING ${USER_COLUMNS}`,
        )
        .get({
          id,
          email: changes.email?.toLowerCase() ?? null,
          name: changes.name ?? null,
          role: changes.role ?? null,
        }) as User | undefined,
    );
  }

  /** The user's sessions end by themselves: a session whose user is gone is anonymous. */
  deleteUser(id: number): boolean {
    return this.sqlite.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;
  }

  /**
   * Called when somebody has proved they own `email`. Returns their account,
   * or undefined when no administrator has added them or their application
   * is still waiting: only approved members may log in. A super user needs no
   * row in advance; one is created here.
   */
  recordLogin(email: string, avatarUrl: string | null): User | undefined {
    const address = email.toLowerCase();
    const superUser = this.superUser(address);
    if (superUser) {
      this.sqlite
        .prepare(
          `INSERT INTO users (email, name, role) VALUES (?, ?, 'user')
           ON CONFLICT (email) DO NOTHING`,
        )
        .run(address, superUser.name);
    }
    return this.effective(
      this.sqlite
        .prepare(
          `UPDATE users SET
             avatar_url = COALESCE(?, avatar_url),
             last_login_at = CURRENT_TIMESTAMP
           WHERE email = ? AND status = 'active' RETURNING ${USER_COLUMNS}`,
        )
        .get(avatarUrl, address) as User | undefined,
    );
  }
}
