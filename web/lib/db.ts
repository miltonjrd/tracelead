import { openDb, type Db } from '../../src/db/client.js';
import { loadConfig, type Config } from '../../src/config.js';

// Read on first use: `next build` runs without the production variables. One connection per server
// process; the worker owns the migrations.
const globals = globalThis as unknown as { traceleadConfig?: Config; traceleadDb?: Db };

export function config(): Config {
  return (globals.traceleadConfig ??= loadConfig());
}

export function db(): Db {
  return (globals.traceleadDb ??= openDb(config().databasePath, { migrate: false }));
}
