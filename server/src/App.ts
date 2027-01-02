import path from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import { Api } from './Api.js';
import { Auth } from './Auth.js';
import type { Config } from './Config.js';
import { ContentRepo } from './ContentRepo.js';
import type { Db } from './Db.js';
import { ImageStore } from './ImageStore.js';
import { Library } from './Library.js';
import { LibraryApi } from './LibraryApi.js';
import { LoginThrottle } from './LoginThrottle.js';
import type { PageStore } from './PageStore.js';
import { Passwords } from './Passwords.js';
import { ResultsApi } from './ResultsApi.js';
import { ResultsBuilder } from './ResultsBuilder.js';
import type { ResultsStore } from './ResultsStore.js';
import { SbgfClient } from './SbgfClient.js';
import { Signups } from './Signups.js';

/** The Express app. All dependencies are injected so tests can supply their own. */
export class App {
  readonly express = express();

  /**
   * `throttle` slows down password guessing; tests pass one without the pause.
   * `contentRepo` commits what is changed on the site; without it git is left alone.
   */
  constructor(
    config: Config,
    db: Db,
    pages: PageStore,
    images: ImageStore,
    results: ResultsStore,
    throttle = new LoginThrottle(),
    contentRepo?: ContentRepo,
  ) {
    const app = this.express;
    app.disable('x-powered-by');

    const passwords = new Passwords(db, throttle);
    const signups = new Signups(db, throttle);
    const auth = new Auth(config, db, passwords, signups);
    auth.install(app);
    if (contentRepo) {
      // Every route that writes content files is under one of these.
      app.use(['/api/pages', '/api/images', '/api/results'], contentRepo.recordChanges);
    }
    app.get('/api/content-sync', Auth.requireAdmin, async (_req, res) => {
      res.json(contentRepo ? await contentRepo.status() : ContentRepo.DISABLED);
    });
    // Before the other API routes, which end by answering 404 for anything unknown.
    app.use(
      '/api/results',
      new ResultsApi(results, new ResultsBuilder(results, pages), pages, new SbgfClient()).router,
    );
    app.use('/api/library', new LibraryApi(new Library(db)).router);
    app.use('/api', new Api(db, pages, images, passwords, signups, auth.providers).router);

    // Uploaded images. They are public: anyone with the address can fetch one,
    // whatever the visibility of the page that shows it.
    app.use(
      ImageStore.URL_PREFIX,
      express.static(images.dir, {
        index: false,
        // Browsers must trust the file extension, never guess a type from the content.
        setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
      }),
      (_req, res) => {
        res.status(404).json({ error: 'Bilden hittades inte' });
      },
    );

    if (config.clientDir) {
      const clientDir = config.clientDir;
      app.use(express.static(clientDir));
      // Client-side routing: any other GET is answered with the single-page app.
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/auth/')) return next();
        res.sendFile(path.join(clientDir, 'index.html'));
      });
    } else if (config.devClientUrl) {
      // Development: the client is served by Vite, so send stray page requests there.
      const devClientUrl = config.devClientUrl;
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/auth/')) return next();
        res.redirect(`${devClientUrl}${req.originalUrl}`);
      });
    }

    app.use(App.onError);
  }

  private static readonly onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = (err as { status?: number }).status;
    if (status === 413) {
      res.status(413).json({ error: 'Filen är för stor' });
      return;
    }
    if (status && status >= 400 && status < 500) {
      res.status(status).json({ error: (err as Error).message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internt serverfel' });
  };
}
