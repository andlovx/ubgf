import path from 'node:path';
import { createApp } from './app.js';
import { loadConfig, ROOT } from './config.js';
import { Db } from './db.js';
import { PageStore } from './pages.js';

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}

const config = loadConfig();
const db = new Db(config.databaseFile);
const app = createApp(config, db, new PageStore(config.pagesDir));

const server = app.listen(config.port, () => {
  console.log(`UBGF server listening on http://localhost:${config.port}`);
  if (!config.google && !config.facebook) {
    console.warn('No OAuth provider is configured; see .env.example.');
  }
  if (config.devLogin) console.warn('DEV_LOGIN is enabled: anyone can log in as anyone.');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
