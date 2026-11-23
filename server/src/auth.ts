import express, { type Express, type RequestHandler } from 'express';
import session from 'express-session';
import passport from 'passport';
import { Strategy as FacebookStrategy } from 'passport-facebook';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import type { Config } from './config.js';
import type { Db, Profile, User as AppUser } from './db.js';
import { SqliteSessionStore } from './sessionStore.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User extends AppUser {}
  }
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const requireUser: RequestHandler = (req, res, next) => {
  if (!req.user) {
    res.status(401).json({ error: 'Login required' });
    return;
  }
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!req.user) {
    res.status(401).json({ error: 'Login required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
};

/**
 * Installs sessions, passport and the `/auth/*` routes. Returns the names of
 * the login providers that are configured, for the client's login page.
 */
export function setupAuth(app: Express, config: Config, db: Db): string[] {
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

  // A fresh Passport per app keeps strategies from leaking between test apps.
  const auth = new passport.Passport();
  app.use(auth.initialize());
  app.use(auth.session());

  auth.serializeUser((user, done) => done(null, user.id));
  // The user is re-read on every request, so role changes apply immediately.
  auth.deserializeUser((id: number, done) => done(null, db.getUser(id) ?? false));

  const login = (profile: Profile): AppUser => {
    const email = profile.email?.toLowerCase() ?? null;
    const makeAdmin = email !== null && config.adminEmails.includes(email);
    return db.upsertUser({ ...profile, email }, makeAdmin);
  };

  const providers: string[] = [];
  const callbackOptions = { failureRedirect: '/login?error=1', successRedirect: '/' };

  if (config.google) {
    providers.push('google');
    auth.use(
      new GoogleStrategy(
        {
          clientID: config.google.clientId,
          clientSecret: config.google.clientSecret,
          callbackURL: `${config.publicUrl}/auth/google/callback`,
          scope: ['profile', 'email'],
          state: true,
        },
        (_accessToken, _refreshToken, profile, done) => {
          // Unverified addresses are dropped so they cannot match ADMIN_EMAILS.
          const email = profile.emails?.find((entry) => entry.verified)?.value ?? null;
          done(
            null,
            login({
              provider: 'google',
              providerId: profile.id,
              email,
              name: profile.displayName || email || 'Google user',
              avatarUrl: profile.photos?.[0]?.value ?? null,
            }),
          );
        },
      ),
    );
    app.get('/auth/google', auth.authenticate('google'));
    app.get('/auth/google/callback', auth.authenticate('google', callbackOptions));
  }

  if (config.facebook) {
    providers.push('facebook');
    auth.use(
      new FacebookStrategy(
        {
          clientID: config.facebook.clientId,
          clientSecret: config.facebook.clientSecret,
          callbackURL: `${config.publicUrl}/auth/facebook/callback`,
          profileFields: ['id', 'displayName', 'emails', 'photos'],
          state: true,
        },
        (_accessToken, _refreshToken, profile, done) => {
          const email = profile.emails?.[0]?.value ?? null;
          done(
            null,
            login({
              provider: 'facebook',
              providerId: profile.id,
              email,
              name: profile.displayName || email || 'Facebook user',
              avatarUrl: profile.photos?.[0]?.value ?? null,
            }),
          );
        },
      ),
    );
    app.get('/auth/facebook', auth.authenticate('facebook', { scope: ['email'] }));
    app.get('/auth/facebook/callback', auth.authenticate('facebook', callbackOptions));
  }

  if (config.devLogin && !config.production) {
    providers.push('dev');
    app.post('/auth/dev', express.json(), (req, res, next) => {
      const body = req.body as { email?: unknown; name?: unknown } | undefined;
      const email = typeof body?.email === 'string' ? body.email.trim() : '';
      if (!email) {
        res.status(400).json({ error: 'email is required' });
        return;
      }
      const user = login({
        provider: 'dev',
        providerId: email.toLowerCase(),
        email,
        name: typeof body?.name === 'string' && body.name ? body.name : email,
        avatarUrl: null,
      });
      req.login(user, (err) => (err ? next(err) : res.json({ user })));
    });
  }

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

  return providers;
}
