/**
 * The rules for a new password, as the forms check them while the user types.
 * They mirror the server's `PasswordHasher.problemWith`, which has the last
 * word; checking here only saves a round trip and explains a disabled button.
 */
export class PasswordRules {
  static readonly MIN_LENGTH = 10;
  static readonly MAX_LENGTH = 256;

  /** The hint shown under a new password field. */
  static readonly HINT = `Minst ${PasswordRules.MIN_LENGTH} tecken. Gärna flera ord, som en mening.`;
  static readonly DIFFERENT = 'Lösenorden är inte lika.';

  /** Counted as the server counts: in characters, after Unicode normalisation. */
  private static length(password: string): number {
    return [...password.normalize('NFKC')].length;
  }

  /** What is wrong with a new password, or undefined when it is acceptable. */
  static problem(password: string, email?: string): string | undefined {
    const length = PasswordRules.length(password);
    if (length < PasswordRules.MIN_LENGTH) {
      return `Lösenordet måste vara minst ${PasswordRules.MIN_LENGTH} tecken långt.`;
    }
    if (length > PasswordRules.MAX_LENGTH) {
      return `Lösenordet får vara högst ${PasswordRules.MAX_LENGTH} tecken långt.`;
    }
    if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) {
      return 'Lösenordet får inte vara samma som e-postadressen.';
    }
    return undefined;
  }

  /** Whether to mark a new password as wrong while it is typed: when it is filled in and has a problem. */
  static showProblem(password: string, email?: string): boolean {
    return password !== '' && PasswordRules.problem(password, email) !== undefined;
  }

  /**
   * Whether to mark the retyped password as different. Not while it still
   * matches the start of the new one: then it is being typed, and marking it
   * red at every keystroke would only distract.
   */
  static showDifferent(password: string, again: string): boolean {
    if (again === '' || again === password) return false;
    return !(again.length < password.length && password.startsWith(again));
  }

  /** Whether a new password and its retyped copy can be saved. */
  static ready(password: string, again: string, email?: string): boolean {
    return (
      password !== '' && again === password && PasswordRules.problem(password, email) === undefined
    );
  }
}
