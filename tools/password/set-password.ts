// Sets the password of an existing user, or of a root user from SUPER_USERS.
// Usage: npm run password:set -- <email>          (asks for the password)
//        npm run password:set -- <email> --remove  (removes the password)
// See README.md in this directory.

import path from 'node:path';
import { parseArgs } from 'node:util';
import { Config } from '../../server/src/Config.js';
import { Db } from '../../server/src/Db.js';
import { PasswordHasher } from '../../server/src/PasswordHasher.js';
import { PasswordPrompt } from './PasswordPrompt.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { remove: { type: 'boolean', default: false } },
});
const email = positionals[0]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run password:set -- <email> [--remove]');
  process.exit(2);
}

// The same .env, database and super users as the server.
try {
  process.loadEnvFile(path.join(Config.ROOT, '.env'));
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}
const config = new Config();
const db = new Db(config.databaseFile, config.superUsers);

try {
  // A root user may not have a row before their first login; the others must be added under Admin.
  const user = db.ensureSuperUser(email);
  if (!user) {
    console.error(`No user ${email}. Add the user under Admin first, or list them in SUPER_USERS.`);
    process.exitCode = 1;
  } else if (values.remove) {
    db.setPasswordHash(user.id, null);
    console.log(`Removed the password of ${user.name} <${user.email}>.`);
  } else {
    const password = await PasswordPrompt.read(`New password for ${user.name} <${user.email}>: `);
    const problem = PasswordHasher.problemWith(password, user.email);
    const again = problem || !process.stdin.isTTY ? password : await PasswordPrompt.read('Again: ');
    if (problem) {
      console.error(problem);
      process.exitCode = 1;
    } else if (again !== password) {
      console.error('The two passwords differ; nothing was changed.');
      process.exitCode = 1;
    } else {
      db.setPasswordHash(user.id, await new PasswordHasher().hash(password));
      console.log(`Set the password of ${user.name} <${user.email}> (role: ${user.role}).`);
    }
  }
} finally {
  db.close();
}
