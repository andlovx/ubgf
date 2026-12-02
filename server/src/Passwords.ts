import type { Db, User } from './Db.js';
import { LoginThrottle } from './LoginThrottle.js';
import { PasswordHasher } from './PasswordHasher.js';

/** The outcome of a password check: the user, or the HTTP status and message to answer with. */
export type PasswordResult =
  | { ok: true; user: User }
  | { ok: false; status: 400 | 401 | 403 | 429; error: string; retryAfter?: number };

/** The same answer for a wrong password and an unknown address, so neither can be told apart. */
const WRONG = 'Fel e-postadress eller lösenord.';

/**
 * Logging in with a password, and setting passwords. Every check of a
 * password goes through `LoginThrottle`, including the check of the current
 * password when a user changes theirs.
 */
export class Passwords {
  private readonly hasher = new PasswordHasher();
  /** A hash of a random password, checked when an account has none, so that takes as long as a real check. */
  private dummy: Promise<string> | undefined;

  constructor(
    private readonly db: Db,
    private readonly throttle: LoginThrottle,
  ) {}

  /** Checks an email address and password from the login form. */
  async login(email: string, password: string, ip: string): Promise<PasswordResult> {
    const address = email.trim().toLowerCase();
    if (!address || !password) {
      return { ok: false, status: 400, error: 'Ange e-postadress och lösenord.' };
    }
    const result = await this.check(address, password, ip);
    if (!result) return { ok: false, status: 401, error: WRONG };
    if (!result.ok) return result;
    // Only now is the visitor known to be who they say: telling them their
    // application is waiting reveals nothing to anyone else.
    if (this.db.isPending(address)) {
      return {
        ok: false,
        status: 403,
        error: 'Din ansökan om medlemskap väntar på att godkännas av en administratör.',
      };
    }
    const user = this.db.recordLogin(address, null);
    return user ? { ok: true, user } : { ok: false, status: 401, error: WRONG };
  }

  /**
   * Sets a logged-in user's own password. A user who already has one must give
   * it, so that a session left open on a shared computer cannot be used to
   * take over the account.
   */
  async change(
    user: User,
    current: string | undefined,
    next: string,
    ip: string,
  ): Promise<PasswordResult> {
    const problem = PasswordHasher.problemWith(next, user.email);
    if (problem) return { ok: false, status: 400, error: problem };
    if (user.hasPassword) {
      const result = await this.confirm(user, current, ip);
      if (!result.ok) return result;
    }
    this.db.setPasswordHash(user.id, await this.hasher.hash(next));
    return { ok: true, user };
  }

  /**
   * Checks a logged-in user's current password before a change that needs it,
   * such as a new email address. Throttled like a login.
   */
  async confirm(user: User, current: string | undefined, ip: string): Promise<PasswordResult> {
    if (!user.hasPassword) {
      return { ok: false, status: 400, error: 'Kontot har inget lösenord.' };
    }
    const result = await this.check(user.email, current ?? '', ip);
    if (!result) return { ok: false, status: 400, error: 'Det nuvarande lösenordet stämmer inte.' };
    if (!result.ok) return result;
    return { ok: true, user };
  }

  /**
   * Sets or (with null) removes the password of another user. The caller has
   * checked that the administrator may manage that user.
   */
  async set(user: User, password: string | null): Promise<PasswordResult> {
    if (password === null) {
      this.db.setPasswordHash(user.id, null);
      return { ok: true, user };
    }
    const problem = PasswordHasher.problemWith(password, user.email);
    if (problem) return { ok: false, status: 400, error: problem };
    this.db.setPasswordHash(user.id, await this.hasher.hash(password));
    return { ok: true, user };
  }

  /**
   * Checks a password for an address, throttled. Returns undefined for a
   * wrong password or an address without one, a refusal when the throttle
   * says to wait, and `{ ok: true }` when the password is right.
   */
  private async check(
    address: string,
    password: string,
    ip: string,
  ): Promise<undefined | { ok: true } | (PasswordResult & { ok: false })> {
    const keys = LoginThrottle.keys(address, ip);
    const wait = this.throttle.refusal(keys);
    if (wait > 0) {
      await this.throttle.pause();
      return {
        ok: false,
        status: 429,
        error: `För många försök. Vänta ${wait} sekunder och försök igen.`,
        retryAfter: wait,
      };
    }
    // Marked as in progress before the pause, so parallel attempts are refused at once.
    this.throttle.start(keys);
    let succeeded = false;
    try {
      await this.throttle.pause();
      const stored = this.db.passwordHash(address);
      // An address without a password is checked against a dummy, so the answer takes as long.
      this.dummy ??= this.hasher.hash(crypto.randomUUID());
      const matches = await this.hasher.verify(password, stored ?? (await this.dummy));
      succeeded = matches && stored !== undefined;
      return succeeded ? { ok: true } : undefined;
    } finally {
      this.throttle.finish(keys, succeeded);
    }
  }
}
