import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

/** Only one process migrates; the others open the database with `migrate: false`. */
export function openDb(path: string, { migrate: runMigrations = true }: { migrate?: boolean } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  const db = drizzle(sqlite, { schema });
  if (runMigrations) {
    // Resolved only here: a bundled caller that never migrates has no use for the source location.
    const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    migrate(db, { migrationsFolder: resolve(projectRoot, 'drizzle') });
  }
  return db;
}

export type Db = ReturnType<typeof openDb>;
