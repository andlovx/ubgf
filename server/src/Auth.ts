import express, { type Express, type Request, type RequestHandler } from 'express';
import session from 'express-session';
import passport from 'passport';
import { Strategy as FacebookStrategy } from 'passport-facebook';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import type { Config } from './Config.js';
import type { Db, User as AppUser } from './Db.js';
import type { Passwords } from './Passwords.js';
import type { Signups } from './Signups.js';
import { Roles } from './Roles.js';
import { SqliteSessionStore } from './SqliteSessionStore.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User extends AppUser {}
  }
}

declare module 'express-session' {
  interface SessionData {
    /** Set while a visitor applies for membership through Google or Facebook. */
    signup?: { note?: string };
  }
}

/** What happened when Google or Facebook sent a visitor back without a member to log in. */
type Outcome = 'pending' | 'created' | 'closed' | 'limited' | 'failed';

/** Where the visitor is sent for each outcome; the client shows the matching message. */
const OUTCOME_REDIRECTS: Record<Outcome, string> = {
  pending: '/login?vantar=1',
  created: '/registrera?skickad=1',
  closed: '/registrera?stangd=1',
  limited: '/registrera?for-manga=1',
  failed: '/login?error=1',
};

type Done = (err: unknown, user?: AppUser | false, info?: { outcome: Outcome }) => void;

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Sessions, Passport strategies and the `/auth/*` routes. */
export class Auth {
  static readonly requireUser: RequestHandler = (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Inloggning krävs' });
      return;
    }
    next();
  };

  static readonly requireAdmin: RequestHandler = (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Inloggning krävs' });
      return;
    }
    if (!Roles.isAdmin(req.user)) {
      res.status(403).json({ error: 'Administratörsbehörighet krävs' });
      return;
    }
    next();
  };

  /** Names of the configured login providers, for the client's login page. Filled by `install`. */
  readonly providers: string[] = [];

  // A fresh Passport per app keeps strategies from leaking between test apps.
  private readonly passport = new passport.Passport();

  constructor(
    private readonly config: Config,
    private readonly db: Db,
    private readonly passwords: Passwords,
    private readonly signups: Signups,
  ) {}

  /** Installs sessions, passport and the `/auth/*` routes on `app`. */
  install(app: Express): void {
    const { config, db } = this;
    const secure = config.publicUrl.startsWith('https://');
    if (secure) app.set('trust proxy', 1);

    app.use(
      session({
        name: 'ubgf.sid',
        secret: config.sessionSecret,
        store: new SqliteSessionStore(db.sqlite, SESSION_TTL_MS),
        resave: false,
        saveUninitialized: false,
        // SameSite=Lax is the CSRF defence for the JSON API: keep it.
        cookie: { httpOnly: true, sameSite: 'lax', secure, maxAge: SESSION_TTL_MS },
      }),
    );

    app.use(this.passport.initialize());
    app.use(this.passport.session());

    this.passport.serializeUser((user, done) => done(null, user.id));
    // The user is re-read on every request, so role changes apply immediately.
    this.passport.deserializeUser((id: number, done) => done(null, db.getUser(id) ?? false));

    if (config.google) this.installGoogle(app, config.google);
    if (config.facebook) this.installFacebook(app, config.facebook);
    this.installPasswordLogin(app);
    if (config.devLogin && !config.production) this.installDevLogin(app);
    this.installLogout(app);
  }

  /**
   * Finds the account for an email address the provider has vouched for.
   * Returns false, which Passport treats as a failed login, when there is no
   * email or no administrator has added the address.
   */
  /**
   * Notes whether the visitor is applying for membership (`?signup=1`, with an
   * optional `note`) before they are sent to Google or Facebook, so the answer
   * can be told apart from an ordinary login when they come back.
   */
  private static readonly rememberSignup: RequestHandler = (req, _res, next) => {
    if (req.query.signup === '1') {
      const note = typeof req.query.note === 'string' ? req.query.note.slice(0, 1000) : undefined;
      req.session.signup = { note };
    } else {
      delete req.session.signup;
    }
    next();
  };

  /**
   * Decides what a confirmed address from Google or Facebook leads to: a login
   * for a member; an application, when the visitor came from the Bli medlem
   * page; otherwise a failed login. A visitor who clicked "log in" by mistake
   * without being a member therefore applies for nothing.
   */
  private verify(
    req: Request,
    email: string | null,
    name: string,
    avatarUrl: string | null,
    done: Done,
  ): void {
    const user = this.login(email, avatarUrl);
    if (user) return done(null, user);
    const signup = req.session.signup;
    delete req.session.signup;
    if (!email) return done(null, false, { outcome: 'failed' });
    if (signup) {
      const outcome = this.signups.fromProvider(email, name, signup.note, req.ip ?? 'unknown');
      return done(null, false, { outcome });
    }
    if (this.db.isPending(email)) return done(null, false, { outcome: 'pending' });
    done(null, false, { outcome: 'failed' });
  }

  /** The route Google or Facebook sends the visitor back to. */
  private callback(provider: 'google' | 'facebook'): RequestHandler {
    return (req, res, next) => {
      const finish = (err: unknown, user?: AppUser | false, info?: { outcome?: Outcome }) => {
        if (err) return next(err);
        if (user)
          return req.login(user, (loginError) =>
            loginError ? next(loginError) : res.redirect('/'),
          );
        res.redirect(OUTCOME_REDIRECTS[info?.outcome ?? 'failed'] ?? OUTCOME_REDIRECTS.failed);
      };
      this.passport.authenticate(provider, finish)(req, res, next);
    };
  }

  private login(email: string | null, avatarUrl: string | null): AppUser | false {
    if (!email) return false;
    return this.db.recordLogin(email, avatarUrl) ?? false;
  }

  private installGoogle(app: Express, credentials: NonNullable<Config['google']>): void {
    this.providers.push('google');
    this.passport.use(
      new GoogleStrategy(
        {
          clientID: credentials.clientId,
          clientSecret: credentials.clientSecret,
          callbackURL: `${this.config.publicUrl}/auth/google/callback`,
          scope: ['profile', 'email'],
          state: true,
          passReqToCallback: true,
        },
        (req, _accessToken, _refreshToken, profile, done) => {
          // Unverified addresses are dropped: the email is what identifies the account.
          const email = profile.emails?.find((entry) => entry.verified)?.value ?? null;
          this.verify(req, email, profile.displayName, profile.photos?.[0]?.value ?? null, done);
        },
      ),
    );
    app.get('/auth/google', Auth.rememberSignup, this.passport.authenticate('google'));
    app.get('/auth/google/callback', this.callback('google'));
  }

  private installFacebook(app: Express, credentials: NonNullable<Config['facebook']>): void {
    this.providers.push('facebook');
    this.passport.use(
      new FacebookStrategy(
        {
          clientID: credentials.clientId,
          clientSecret: credentials.clientSecret,
          callbackURL: `${this.config.publicUrl}/auth/facebook/callback`,
          profileFields: ['id', 'displayName', 'emails', 'photos'],
          state: true,
          passReqToCallback: true,
        },
        (req, _accessToken, _refreshToken, profile, done) => {
          const email = profile.emails?.[0]?.value ?? null;
          this.verify(req, email, profile.displayName, profile.photos?.[0]?.value ?? null, done);
        },
      ),
    );
    app.get(
      '/auth/facebook',
      Auth.rememberSignup,
      this.passport.authenticate('facebook', { scope: ['email'] }),
    );
    app.get('/auth/facebook/callback', this.callback('facebook'));
  }

  /**
   * Logging in with an email address and a password stored in the database.
   * Always offered; an account without a password simply cannot use it.
   */
  private installPasswordLogin(app: Express): void {
    this.providers.push('password');
    app.post('/auth/password', express.json({ limit: '4kb' }), async (req, res, next) => {
      const body = req.body as { email?: unknown; password?: unknown } | undefined;
      const email = typeof body?.email === 'string' ? body.email : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      try {
        const result = await this.passwords.login(email, password, req.ip ?? 'unknown');
        if (!result.ok) {
          if (result.retryAfter) res.setHeader('Retry-After', String(result.retryAfter));
          res.status(result.status).json({ error: result.error });
          return;
        }
        // Passport gives the logged-in visitor a new session id.
        req.login(result.user, (err) => (err ? next(err) : res.status(204).end()));
      } catch (err) {
        next(err);
      }
    });
  }

  private installDevLogin(app: Express): void {
    this.providers.push('dev');
    app.post('/auth/dev', express.json(), (req, res, next) => {
      const body = req.body as { email?: unknown } | undefined;
      const email = typeof body?.email === 'string' ? body.email.trim() : '';
      if (!email) {
        res.status(400).json({ error: 'E-postadress måste anges' });
        return;
      }
      const user = this.login(email, null);
      if (!user) {
        const error = this.db.isPending(email)
          ? 'Ansökan om medlemskap väntar på att godkännas av en administratör.'
          : 'Det finns ingen användare med den e-postadressen';
        res.status(403).json({ error });
        return;
      }
      req.login(user, (err) => (err ? next(err) : res.json({ user })));
    });
  }

  private installLogout(app: Express): void {
    app.post('/auth/logout', (req, res, next) => {
      req.logout((logoutError) => {
        if (logoutError) return next(logoutError);
        req.session.destroy((destroyError) => {
          if (destroyError) return next(destroyError);
          res.clearCookie('ubgf.sid');
          res.status(204).end();
        });
      });
    });
  }
}
