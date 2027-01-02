import path from 'node:path';
import { Db, type SuperUser } from './Db.js';

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

type Env = Record<string, string | undefined>;

/** Application configuration, read from environment variables. */
export class Config {
  /** Repository root. Works from both `server/src` (tsx) and `server/dist` (node). */
  static readonly ROOT = path.resolve(import.meta.dirname, '../..');

  readonly production: boolean;
  readonly port: number;
  /** Origin the browser uses to reach the app; OAuth callback URLs are built from it. */
  readonly publicUrl: string;
  readonly sessionSecret: string;
  readonly databaseFile: string;
  readonly pagesDir: string;
  /** Where images uploaded in the page editor are stored. */
  readonly imagesDir: string;
  /** Where the players, tournaments and settings behind the results pages are stored. */
  readonly resultsDir: string;
  /**
   * The branch changes to the content are committed to and exchanged with GitHub
   * on (`CONTENT_GIT_SYNC`), or null when the site leaves git alone.
   */
  readonly contentGitBranch: string | null;
  /** Built client to serve, or null when the Vite dev server serves it. */
  readonly clientDir: string | null;
  /** Vite dev server that page requests are redirected to in development, else null. */
  readonly devClientUrl: string | null;
  /** The root (supervisor) accounts from `SUPER_USERS`, each written as `Name <email>`. */
  readonly superUsers: SuperUser[];
  readonly google: OAuthCredentials | null;
  readonly facebook: OAuthCredentials | null;
  /** Password-less login for local development and tests. Never enabled in production. */
  readonly devLogin: boolean;

  constructor(env: Env = process.env) {
    this.production = env.NODE_ENV === 'production';
    this.port = Number(env.PORT ?? 3000);

    let sessionSecret = env.SESSION_SECRET;
    if (!sessionSecret) {
      if (this.production) throw new Error('SESSION_SECRET must be set in production');
      sessionSecret = 'insecure-development-secret';
    }
    this.sessionSecret = sessionSecret;

    this.publicUrl = (env.PUBLIC_URL ?? `http://localhost:${this.port}`).replace(/\/+$/, '');
    this.databaseFile = Config.resolve(env.DATABASE_FILE, 'data/ubgf.sqlite');
    this.pagesDir = Config.resolve(env.PAGES_DIR, 'content/pages');
    this.imagesDir = Config.resolve(env.IMAGES_DIR, 'content/images');
    this.resultsDir = Config.resolve(env.RESULTS_DIR, 'content/results');
    this.contentGitBranch =
      env.CONTENT_GIT_SYNC === '1' ? env.CONTENT_GIT_BRANCH || 'master' : null;
    if (this.contentGitBranch) {
      for (const dir of this.contentDirs) {
        const relative = path.relative(Config.ROOT, dir);
        if (!relative || relative.split(path.sep)[0] === '..' || path.isAbsolute(relative)) {
          throw new Error(
            `CONTENT_GIT_SYNC: ${dir} is outside the repository; leave PAGES_DIR, IMAGES_DIR and RESULTS_DIR unset`,
          );
        }
      }
    }
    this.clientDir = this.production ? path.join(Config.ROOT, 'client/dist') : null;
    this.devClientUrl = this.production
      ? null
      : (env.DEV_CLIENT_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
    this.superUsers = Config.parseSuperUsers(env.SUPER_USERS);
    this.google = Config.credentials(env, 'GOOGLE');
    this.facebook = Config.credentials(env, 'FACEBOOK');
    this.devLogin = !this.production && env.DEV_LOGIN === '1';
  }

  /** The directories with everything that is content in files, not in the database. */
  get contentDirs(): string[] {
    return [this.pagesDir, this.imagesDir, this.resultsDir];
  }

  private static resolve(value: string | undefined, fallback: string): string {
    return path.resolve(Config.ROOT, value ?? fallback);
  }

  /**
   * Parses a comma-separated list of `Name <email>` entries. The name may be
   * quoted (needed when it contains a comma) or left out, giving a bare email.
   */
  private static parseSuperUsers(value: string | undefined): SuperUser[] {
    // Split on commas that are outside double quotes.
    const entries = (value ?? '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    return entries
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const match = /^(?:"?([^"<]*?)"?\s*<([^<>]+)>|(\S+))$/.exec(entry);
        const email = (match?.[2] ?? match?.[3])?.trim().toLowerCase();
        if (!Db.isValidEmail(email)) {
          throw new Error(`SUPER_USERS: "${entry}" must be written as: Name <name@example.com>`);
        }
        return { name: match?.[1]?.trim() || email, email };
      });
  }

  private static credentials(env: Env, prefix: string): OAuthCredentials | null {
    const clientId = env[`${prefix}_CLIENT_ID`];
    const clientSecret = env[`${prefix}_CLIENT_SECRET`];
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }
}
