import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  length: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

/**
 * The cost parameters for new hashes. N = 2^15 with r = 8 takes about 32 MB
 * of memory and some 50–100 ms per hash, which is what makes guessing slow even
 * with a stolen database. They are stored in each hash, so they can be raised
 * later without breaking the passwords stored before.
 */
const LOG2_N = 15;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/** Memory limit for one hash: twice what the parameters above need. */
const MAX_MEMORY = 64 * 1024 * 1024;

const MIN_LENGTH = 10;
const MAX_LENGTH = 256;

/**
 * Turns passwords into one-way hashes and checks passwords against them.
 *
 * A hash cannot be turned back into the password, so the database never holds
 * anything that reveals one: not even someone with a copy of it can read the
 * passwords, only try to guess them, slowly. Each hash has its own random salt,
 * so two users with the same password get different hashes. Stored as
 * `scrypt$<log2 N>$<r>$<p>$<salt>$<hash>`, salt and hash in base64.
 */
export class PasswordHasher {
  /**
   * What is wrong with a new password, as a message for the user, or
   * undefined when it is acceptable. Length is what makes a password hard to
   * guess; no rules about character classes, which mostly make passwords
   * harder to remember.
   */
  static problemWith(password: string, email?: string): string | undefined {
    const length = [...PasswordHasher.normalize(password)].length;
    if (length < MIN_LENGTH) return `Lösenordet måste vara minst ${MIN_LENGTH} tecken långt.`;
    if (length > MAX_LENGTH) return `Lösenordet får vara högst ${MAX_LENGTH} tecken långt.`;
    if (email && password.trim().toLowerCase() === email.toLowerCase()) {
      return 'Lösenordet får inte vara samma som e-postadressen.';
    }
    return undefined;
  }

  async hash(password: string): Promise<string> {
    const salt = crypto.randomBytes(SALT_BYTES);
    const key = await PasswordHasher.derive(password, salt, LOG2_N, R, P);
    return ['scrypt', LOG2_N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
  }

  /** Whether `password` matches `stored`. A malformed stored value never matches. */
  async verify(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [log2N, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
    // Bounds on what is read back, so a damaged value cannot ask for more memory than allowed.
    if (
      ![log2N, r, p].every(Number.isInteger) ||
      log2N < 10 ||
      r < 1 ||
      p !== 1 ||
      128 * 2 ** log2N * r > MAX_MEMORY
    ) {
      return false;
    }
    const salt = Buffer.from(parts[4]!, 'base64');
    const expected = Buffer.from(parts[5]!, 'base64');
    if (salt.length === 0 || expected.length !== KEY_BYTES) return false;
    const actual = await PasswordHasher.derive(password, salt, log2N, r, p);
    // Takes the same time however many leading bytes match.
    return crypto.timingSafeEqual(actual, expected);
  }

  /**
   * The same password can arrive in different Unicode forms from different
   * devices (an å as one character or as a with a ring); this makes them equal.
   */
  private static normalize(password: string): string {
    return password.normalize('NFKC');
  }

  private static derive(password: string, salt: Buffer, log2N: number, r: number, p: number) {
    return scrypt(Buffer.from(PasswordHasher.normalize(password), 'utf8'), salt, KEY_BYTES, {
      N: 2 ** log2N,
      r,
      p,
      maxmem: MAX_MEMORY,
    });
  }
}
