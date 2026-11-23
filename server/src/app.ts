import path from 'node:path';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { createApi } from './api.js';
import { setupAuth } from './auth.js';
import type { Config } from './config.js';
import type { Db } from './db.js';
import type { PageStore } from './pages.js';

/** Builds the Express app. All dependencies are injected so tests can supply their own. */
export function createApp(config: Config, db: Db, pages: PageStore): Express {
  const app = express();
  app.disable('x-powered-by');

  const providers = setupAuth(app, config, db);
  app.use('/api', createApi(db, pages, providers));

  if (config.clientDir) {
    const clientDir = config.clientDir;
    app.use(express.static(clientDir));
    // Client-side routing: any other GET is answered with the single-page app.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/auth/')) return next();
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      res.status(status).json({ error: (err as Error).message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(onError);

  return app;
}
