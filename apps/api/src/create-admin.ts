import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { createStandaloneLogger } from './logging/logger.js';
import { createAdmin, parseCreateAdminArgs } from './managers/create-admin.js';
import { ManagerUsernameTakenError } from './managers/managers.service.js';

// Creates an administrator account: `node dist/create-admin.js --username <username> --name <name>`.
// Prints the generated password once, to stdout. Exit code 1 when nothing was created.
const parsed = parseCreateAdminArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(1);
}
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'create-admin');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-create-admin', () => undefined);
try {
  const { manager, password } = await createAdmin(createDb(pool), parsed.input);
  process.stdout.write(
    `Administrator created: ${manager.username}\nPassword (shown once, must be changed at first login): ${password}\n`,
  );
} catch (error) {
  if (error instanceof ManagerUsernameTakenError) {
    process.stderr.write(`${error.message}\n`);
  } else {
    // Through the serializer, never String(error): a query error repeats its parameters, and one
    // of them is the fresh password hash.
    logger.error({ err: error }, 'could not create the administrator');
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
