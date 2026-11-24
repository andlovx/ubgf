// Imports the pages of the old site, http://ubgf.se/, as Markdown pages.
// Usage: npm run import:ubgf -- [--dry-run] [--force] [--base=<url>]
// See README.md in this directory.

import { parseArgs } from 'node:util';
import { Config } from '../../server/src/Config.js';
import { SiteImporter } from './SiteImporter.js';

const { values } = parseArgs({
  options: {
    // Plain http: the old site's https certificate belongs to its web host, not to ubgf.se.
    base: { type: 'string', default: 'http://ubgf.se/' },
    force: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});

// The same directories the server uses, including PAGES_DIR and IMAGES_DIR.
const config = new Config();

await new SiteImporter({
  baseUrl: new URL(values.base),
  pagesDir: config.pagesDir,
  imagesDir: config.imagesDir,
  force: values.force,
  dryRun: values['dry-run'],
}).run();
