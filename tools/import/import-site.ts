// Imports the pages of the old site, http://ubgf.se/, as Markdown pages.
// Usage: npm run import:ubgf -- [--links [--all] | --unlink-rest] [--dry-run] [--force] [--base=<url>]
// See README.md in this directory.

import { parseArgs } from 'node:util';
import { Config } from '../../server/src/Config.js';
import { SiteImporter } from './SiteImporter.js';

const { values } = parseArgs({
  options: {
    // Plain http: the old site's https certificate belongs to its web host, not to ubgf.se.
    base: { type: 'string', default: 'http://ubgf.se/' },
    // Import what the pages link to on the old site, instead of the menu pages.
    links: { type: 'boolean', default: false },
    // With --links: repeat until a round imports nothing new, to reach every linked page.
    all: { type: 'boolean', default: false },
    // Remove the links to the old site that are left, keeping their text.
    'unlink-rest': { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});

// The same directories the server uses, including PAGES_DIR and IMAGES_DIR.
const config = new Config();

const importer = new SiteImporter({
  baseUrl: new URL(values.base),
  pagesDir: config.pagesDir,
  imagesDir: config.imagesDir,
  force: values.force,
  dryRun: values['dry-run'],
});

/** A stop for --all, in case the old site turns out to have no end. */
const MAX_ROUNDS = 12;

if (values['unlink-rest']) {
  await importer.unlinkRemaining();
} else if (!values.links) {
  await importer.run();
} else if (!values.all || values['dry-run']) {
  await importer.importLinks();
} else {
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    console.log(`\n=== Round ${round} ===`);
    const result = await importer.importLinks();
    if (result.imported === 0) break;
    if (round === MAX_ROUNDS)
      console.log(`\nStopped after ${MAX_ROUNDS} rounds; run again to continue.`);
  }
}
if (values['dry-run']) console.log('\nDry run: no files were written.');
