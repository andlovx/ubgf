// "Räkna om allt": computes the ranking, Poängjakten and the tournament pages
// from the players and tournaments in the results directory, and writes the pages.
// Usage: npm run results:rebuild
// See README.md in this directory.

import path from 'node:path';
import { Config } from '../../server/src/Config.js';
import { PageStore } from '../../server/src/PageStore.js';
import { ResultsBuilder } from '../../server/src/ResultsBuilder.js';
import { ResultsStore } from '../../server/src/ResultsStore.js';

// The same directories the server uses, including RESULTS_DIR and PAGES_DIR from .env.
try {
  process.loadEnvFile(path.join(Config.ROOT, '.env'));
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}
const config = new Config();

const builder = new ResultsBuilder(
  new ResultsStore(config.resultsDir),
  new PageStore(config.pagesDir),
);
const status = await builder.rebuild();
for (const warning of status.warnings) console.warn(`Warning: ${warning}`);
if (status.ok) {
  console.log(
    `${status.tournaments} tournaments and ${status.players} players read, ${status.pagesWritten} pages written.`,
  );
} else {
  for (const error of status.errors) console.error(`Error: ${error}`);
  console.error('Nothing was written.');
  process.exitCode = 1;
}
