import path from 'node:path';

/** Repository root. Works from both `server/src` (tsx) and `server/dist` (node). */
export const ROOT = path.resolve(import.meta.dirname, '../..');

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface Config {
  production: boolean;
  port: number;
  /** Origin the browser uses to reach the app; OAuth callback URLs are built from it. */
  publicUrl: string;
  sessionSecret: string;
  databaseFile: string;
  pagesDir: string;
  /** Built client to serve, or null when the Vite dev server serves it. */
  clientDir: string | null;
  /** Lower-cased emails that are promoted to admin when they log in. */
  adminEmails: string[];
  google: OAuthCredentials | null;
  facebook: OAuthCredentials | null;
  /** Password-less login for local development and tests. Never enabled in production. */
  devLogin: boolean;
}

type Env = Record<string, string | undefined>;

function credentials(env: Env, prefix: string): OAuthCredentials | null {
  const clientId = env[`${prefix}_CLIENT_ID`];
  const clientSecret = env[`${prefix}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function loadConfig(env: Env = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT ?? 3000);

  let sessionSecret = env.SESSION_SECRET;
  if (!sessionSecret) {
    if (production) throw new Error('SESSION_SECRET must be set in production');
    sessionSecret = 'insecure-development-secret';
  }

  const resolve = (value: string | undefined, fallback: string) =>
    path.resolve(ROOT, value ?? fallback);

  return {
    production,
    port,
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, ''),
    sessionSecret,
    databaseFile: resolve(env.DATABASE_FILE, 'data/ubgf.sqlite'),
    pagesDir: resolve(env.PAGES_DIR, 'content/pages'),
    clientDir: production ? path.join(ROOT, 'client/dist') : null,
    adminEmails: (env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    google: credentials(env, 'GOOGLE'),
    facebook: credentials(env, 'FACEBOOK'),
    devLogin: !production && env.DEV_LOGIN === '1',
  };
}
