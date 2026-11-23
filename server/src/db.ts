import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type Role = 'user' | 'admin';

export interface User {
  id: number;
  provider: string;
  providerId: string;
  email: string | null;
  name: string;
  avatarUrl: string | null;
  role: Role;
  createdAt: string;
}

export interface Profile {
  provider: string;
  providerId: string;
  email: string | null;
  name: string;
  avatarUrl: string | null;
}

/**
 * Every setting the application knows about, with its default. Settings are
 * site configuration and are readable by everyone, so nothing secret belongs here.
 */
export const SETTING_DEFAULTS = {
  site_title: 'UBGF',
  site_tagline: '',
  home_page: 'index',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = Record<SettingKey, string>;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTING_DEFAULTS, key);
}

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
];

const USER_COLUMNS = `
  id, provider, provider_id AS providerId, email, name,
  avatar_url AS avatarUrl, role, created_at AS createdAt
`;

export class Db {
  readonly sqlite: Database.Database;

  /** `file` may be `:memory:` for tests. */
  constructor(file: string) {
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
      if (isSettingKey(row.key)) settings[row.key] = row.value;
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

  getUser(id: number): User | undefined {
    return this.sqlite.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as
      | User
      | undefined;
  }

  listUsers(): User[] {
    return this.sqlite.prepare(`SELECT ${USER_COLUMNS} FROM users ORDER BY id`).all() as User[];
  }

  /**
   * Creates the user on first login and refreshes their profile on later ones.
   * `makeAdmin` only ever promotes; it never demotes an existing admin.
   */
  upsertUser(profile: Profile, makeAdmin: boolean): User {
    return this.sqlite
      .prepare(
        `INSERT INTO users (provider, provider_id, email, name, avatar_url, role)
         VALUES (@provider, @providerId, @email, @name, @avatarUrl, @role)
         ON CONFLICT (provider, provider_id) DO UPDATE SET
           email = excluded.email,
           name = excluded.name,
           avatar_url = excluded.avatar_url,
           role = CASE WHEN excluded.role = 'admin' THEN 'admin' ELSE users.role END
         RETURNING ${USER_COLUMNS}`,
      )
      .get({ ...profile, role: makeAdmin ? 'admin' : 'user' }) as User;
  }

  setUserRole(id: number, role: Role): User | undefined {
    return this.sqlite
      .prepare(`UPDATE users SET role = ? WHERE id = ? RETURNING ${USER_COLUMNS}`)
      .get(role, id) as User | undefined;
  }
}
