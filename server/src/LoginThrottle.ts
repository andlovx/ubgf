/** How a kind of key is limited. */
interface Limits {
  /** Failures within the window before the key is locked. */
  failures: number;
  /** Attempts that may be in progress at the same time. */
  concurrent: number;
}

/**
 * Keys are `account:<email>` or `ip:<address>`. An address may be shared by
 * many people (a club, an office), so it gets more room than an account.
 */
const LIMITS: Record<string, Limits> = {
  account: { failures: 5, concurrent: 1 },
  ip: { failures: 20, concurrent: 3 },
};

/** Failures older than this are forgotten. */
const WINDOW_MS = 15 * 60 * 1000;
/** The first lock lasts this long; each further failure doubles it, up to the maximum. */
const FIRST_LOCK_MS = 30 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;
/** Above this many tracked keys, those with nothing left to remember are dropped. */
const MAX_ENTRIES = 10_000;

interface Entry {
  failures: number;
  lastFailure: number;
  lockedUntil: number;
  inProgress: number;
}

export interface ThrottleOptions {
  /** The pause before every password check is answered. Tests set it to 0. */
  baseDelayMs?: number;
  /** The clock, replaceable in tests. */
  now?: () => number;
}

/**
 * Slows down guessing of passwords. Every attempt is answered only after a
 * pause; repeated failures for the same account or from the same address lock
 * it for a time that doubles with each further failure; and an account can
 * have only one attempt in progress, so sending many at once gains nothing.
 *
 * The state is kept in memory. It is lost on a restart, which only gives an
 * attacker a fresh start after the server restarts, and it assumes a single
 * server process, as the rest of the application does.
 */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();
  private readonly baseDelayMs: number;
  private readonly now: () => number;

  constructor(options: ThrottleOptions = {}) {
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.now = options.now ?? Date.now;
  }

  /** The keys for an attempt to log in to `email` from `ip`. */
  static keys(email: string, ip: string): string[] {
    return [`account:${email.trim().toLowerCase()}`, `ip:${ip}`];
  }

  /**
   * Seconds until an attempt for these keys is allowed, or 0 when it is
   * allowed now. A refused attempt does not count as a failure.
   */
  refusal(keys: string[]): number {
    const now = this.now();
    let wait = 0;
    for (const key of keys) {
      const entry = this.entries.get(key);
      if (!entry) continue;
      if (entry.lockedUntil > now) wait = Math.max(wait, entry.lockedUntil - now);
      // Another attempt is being checked: try again when it has been answered.
      if (entry.inProgress >= LoginThrottle.limits(key).concurrent) {
        wait = Math.max(wait, this.baseDelayMs);
      }
    }
    return Math.ceil(wait / 1000);
  }

  /** Marks an attempt as in progress. Call `finish` when it has been checked. */
  start(keys: string[]): void {
    for (const key of keys) this.entry(key).inProgress++;
  }

  /** Records the outcome of an attempt that `start` began. */
  finish(keys: string[], succeeded: boolean): void {
    const now = this.now();
    for (const key of keys) {
      const entry = this.entry(key);
      entry.inProgress = Math.max(0, entry.inProgress - 1);
      if (succeeded) {
        // A correct password clears its account. An address keeps its count,
        // so one known password does not reopen it for guessing at others.
        if (key.startsWith('account:')) entry.failures = 0;
        continue;
      }
      if (now - entry.lastFailure > WINDOW_MS) entry.failures = 0;
      entry.failures++;
      entry.lastFailure = now;
      const over = entry.failures - LoginThrottle.limits(key).failures;
      if (over >= 0) entry.lockedUntil = now + Math.min(FIRST_LOCK_MS * 2 ** over, MAX_LOCK_MS);
    }
    this.prune(now);
  }

  /** The pause every attempt waits before it is answered. */
  pause(): Promise<void> {
    if (this.baseDelayMs <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, this.baseDelayMs));
  }

  private static limits(key: string): Limits {
    return LIMITS[key.slice(0, key.indexOf(':'))] ?? LIMITS.account!;
  }

  private entry(key: string): Entry {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { failures: 0, lastFailure: 0, lockedUntil: 0, inProgress: 0 };
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Keeps memory bounded when many different accounts or addresses are tried. */
  private prune(now: number): void {
    if (this.entries.size <= MAX_ENTRIES) return;
    for (const [key, entry] of this.entries) {
      const idle = entry.inProgress === 0 && entry.lockedUntil <= now;
      if (idle && now - entry.lastFailure > WINDOW_MS) this.entries.delete(key);
    }
  }
}
