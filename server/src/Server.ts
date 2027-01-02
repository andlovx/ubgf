import path from 'node:path';
import { App } from './App.js';
import { Config } from './Config.js';
import { ContentRepo } from './ContentRepo.js';
import { Db } from './Db.js';
import { ImageStore } from './ImageStore.js';
import { PageStore } from './PageStore.js';
import { ResultsStore } from './ResultsStore.js';

/** Wires the real dependencies together and runs the HTTP server. */
export class Server {
  private readonly config: Config;
  private readonly db: Db;
  private readonly app: App;
  private readonly contentRepo?: ContentRepo;

  constructor() {
    Server.loadEnvFile();
    this.config = new Config();
    this.db = new Db(this.config.databaseFile, this.config.superUsers);
    const { contentGitBranch, contentDirs } = this.config;
    if (contentGitBranch) {
      this.contentRepo = new ContentRepo(Config.ROOT, contentGitBranch, contentDirs);
    }
    this.app = new App(
      this.config,
      this.db,
      // The home page shows Arkiv's news down to the year the settings name.
      new PageStore(this.config.pagesDir, undefined, () => this.db.getSettings().home_news_until),
      new ImageStore(this.config.imagesDir),
      new ResultsStore(this.config.resultsDir),
      undefined,
      this.contentRepo,
    );
  }

  /** Loads `.env` from the repository root, if there is one. */
  private static loadEnvFile(): void {
    try {
      process.loadEnvFile(path.join(Config.ROOT, '.env'));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  /** Starts listening, and shuts down cleanly on SIGINT or SIGTERM. */
  start(): void {
    const { config, db, contentRepo } = this;

    // Express 5 also calls this callback when listening fails, with the error.
    const server = this.app.express.listen(config.port, (err?: Error) => {
      if (err) {
        const inUse = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
        console.error(
          inUse
            ? `Port ${config.port} is already in use by another program. Set PORT in .env to a free port.`
            : err,
        );
        process.exit(1);
      }
      console.log(`UBGF server listening on http://localhost:${config.port}`);
      if (config.devClientUrl) console.log(`Development: open the site at ${config.devClientUrl}`);
      if (contentRepo) {
        console.log(`Content changes are pushed to the branch ${config.contentGitBranch}.`);
        contentRepo.start();
      }
      if (!config.google && !config.facebook) {
        console.warn('No OAuth provider is configured; see .env.example.');
      }
      if (config.superUsers.length === 0) {
        console.warn('SUPER_USERS is empty: nobody can manage administrators; see .env.example.');
      }
      if (config.devLogin)
        console.warn('DEV_LOGIN is enabled: anyone can log in as any existing user.');
    });

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.on(signal, () => {
        server.close(async () => {
          await contentRepo?.stop();
          db.close();
          process.exit(0);
        });
      });
    }
  }
}
