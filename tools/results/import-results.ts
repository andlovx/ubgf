// Imports the data of the old results program (players, tournaments and
// settings, written in EDN) into the site's results directory.
// Usage: npm run results:import -- <directory> [--force] [--dry-run]
// See README.md in this directory.

import path from 'node:path';
import { parseArgs } from 'node:util';
import { Config } from '../../server/src/Config.js';
import { ResultsImporter } from './ResultsImporter.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    // Replace files that already exist in the results directory.
    force: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});

const sourceDir = positionals[0];
if (!sourceDir || positionals.length > 1) {
  console.error('Usage: npm run results:import -- <directory> [--force] [--dry-run]');
  process.exit(1);
}

// The same directory the server uses, including RESULTS_DIR from .env.
try {
  process.loadEnvFile(path.join(Config.ROOT, '.env'));
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}
const config = new Config();

try {
  await new ResultsImporter({
    // npm runs the script in the repository root, but the path was typed where the user stood.
    sourceDir: path.resolve(process.env.INIT_CWD ?? process.cwd(), sourceDir),
    resultsDir: config.resultsDir,
    force: values.force,
    dryRun: values['dry-run'],
  }).run();
  if (values['dry-run']) console.log('Dry run: no files were written.');
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
