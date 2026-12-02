import { Db } from './Db.js';
import type { LoginThrottle } from './LoginThrottle.js';
import { PasswordHasher } from './PasswordHasher.js';

export interface SignupInput {
  name: unknown;
  email: unknown;
  password: unknown;
  note: unknown;
}

/** The outcome of an application: done, or the HTTP status and message to answer with. */
export type SignupResult = { ok: true } | { ok: false; status: 400 | 403 | 429; error: string };

/** Applications one IP address may send per hour. */
const PER_ADDRESS = 3;
const HOUR_MS = 60 * 60 * 1000;
/** Above this many waiting applications, no new ones are taken until administrators catch up. */
const MAX_WAITING = 50;
const MAX_NAME = 200;
const MAX_NOTE = 1000;

const CLOSED = 'Det går inte att ansöka om medlemskap just nu.';
const TOO_MANY = 'Det har kommit för många ansökningar. Försök igen senare.';

/**
 * Applications for membership, from the Bli medlem page. An application is a
 * user with the status `pending`, who cannot log in until an administrator
 * approves it on the Admin page.
 *
 * The form is open to anyone, so it is limited: a few applications per
 * address and hour, a cap on how many may be waiting, and the same pause as a
 * login. It also never says whether an address already has an account: an
 * application for such an address is answered as if it had been accepted.
 */
export class Signups {
  /** When each address sent its recent applications. Kept in memory, like the login throttle. */
  private readonly recent = new Map<string, number[]>();

  constructor(
    private readonly db: Db,
    private readonly throttle: LoginThrottle,
    private readonly now: () => number = Date.now,
  ) {}

  isOpen(): boolean {
    return this.db.getSettings().signup_enabled === '1';
  }

  /** An application with a name, an email address and a password. */
  async apply(input: SignupInput, ip: string): Promise<SignupResult> {
    if (!this.isOpen()) return { ok: false, status: 403, error: CLOSED };

    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input.password === 'string' ? input.password : '';
    const note = Signups.note(input.note);
    if (!name || name.length > MAX_NAME) {
      return { ok: false, status: 400, error: 'Ange ditt namn, högst 200 tecken.' };
    }
    if (!Db.isValidEmail(email))
      return { ok: false, status: 400, error: 'Ange en giltig e-postadress.' };
    const problem = PasswordHasher.problemWith(password, email);
    if (problem) return { ok: false, status: 400, error: problem };
    if (note === undefined) {
      return { ok: false, status: 400, error: `Meddelandet får vara högst ${MAX_NOTE} tecken.` };
    }

    const limited = this.limit(ip);
    await this.throttle.pause();
    if (limited) return limited;

    // An address that is already taken gets the same answer, so the form does not reveal members.
    if (!this.taken(email)) {
      const hash = await new PasswordHasher().hash(password);
      this.db.createApplication({ email, name, note }, hash);
    }
    return { ok: true };
  }

  /**
   * An application through Google or Facebook, which has confirmed the
   * address. Returns `'created'`, or why not: the address is waiting already,
   * applications are closed, or too many have come.
   */
  fromProvider(
    email: string,
    name: string,
    note: unknown,
    ip: string,
  ): 'created' | 'pending' | 'closed' | 'limited' {
    if (this.db.isPending(email)) return 'pending';
    if (!this.isOpen()) return 'closed';
    if (this.limit(ip)) return 'limited';
    if (!this.taken(email)) {
      this.db.createApplication(
        { email, name: name.trim().slice(0, MAX_NAME) || email, note: Signups.note(note) ?? null },
        null,
      );
    }
    return 'created';
  }

  /** The note, trimmed; null for none; undefined when it is too long or not text. */
  private static note(value: unknown): string | null | undefined {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') return undefined;
    const note = value.trim();
    if (note.length > MAX_NOTE) return undefined;
    return note || null;
  }

  /** Whether the address has an account or an application, or belongs to a root user. */
  private taken(email: string): boolean {
    return this.db.isRoot(email) || this.db.getUserByEmail(email) !== undefined;
  }

  /** Counts an application from `ip`, or says why it is refused. */
  private limit(ip: string): (SignupResult & { ok: false }) | undefined {
    if (this.db.countApplications() >= MAX_WAITING) {
      return { ok: false, status: 429, error: TOO_MANY };
    }
    const now = this.now();
    const times = (this.recent.get(ip) ?? []).filter((time) => now - time < HOUR_MS);
    if (times.length >= PER_ADDRESS) {
      this.recent.set(ip, times);
      return { ok: false, status: 429, error: TOO_MANY };
    }
    times.push(now);
    this.recent.set(ip, times);
    // Old addresses are dropped now and then, so the map does not grow without bound.
    if (this.recent.size > 10_000) {
      for (const [key, list] of this.recent) {
        if (list.every((time) => now - time >= HOUR_MS)) this.recent.delete(key);
      }
    }
    return undefined;
  }
}
