import type Database from 'better-sqlite3';
import session from 'express-session';

type Callback = (err?: unknown) => void;

/** express-session store backed by the `sessions` table. */
export class SqliteSessionStore extends session.Store {
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor(
    private readonly sqlite: Database.Database,
    private readonly ttlMs: number,
  ) {
    super();
    this.cleanupTimer = setInterval(() => this.deleteExpired(), 15 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  private expiry(sess: session.SessionData): number {
    const expires = sess.cookie?.expires;
    return expires ? new Date(expires).getTime() : Date.now() + this.ttlMs;
  }

  private deleteExpired(): void {
    this.sqlite.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  }

  override get(
    sid: string,
    callback: (err: unknown, session?: session.SessionData | null) => void,
  ): void {
    try {
      const row = this.sqlite
        .prepare('SELECT data FROM sessions WHERE sid = ? AND expires_at > ?')
        .get(sid, Date.now()) as { data: string } | undefined;
      callback(null, row ? (JSON.parse(row.data) as session.SessionData) : null);
    } catch (err) {
      callback(err);
    }
  }

  override set(sid: string, sess: session.SessionData, callback?: Callback): void {
    try {
      this.sqlite
        .prepare(
          `INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
           ON CONFLICT (sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
        )
        .run(sid, JSON.stringify(sess), this.expiry(sess));
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  override touch(sid: string, sess: session.SessionData, callback?: () => void): void {
    this.sqlite
      .prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?')
      .run(this.expiry(sess), sid);
    callback?.();
  }

  override destroy(sid: string, callback?: Callback): void {
    try {
      this.sqlite.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }
}
