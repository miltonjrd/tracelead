import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDb } from '../src/db/client.js';

const tables = (db: ReturnType<typeof openDb>) =>
  db.$client.prepare("select name from sqlite_master where type = 'table'").pluck().all() as string[];

test('openDb com migrate: false não aplica migrações', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'tracelead-db-')), 'tracker.db');
  const db = openDb(path, { migrate: false });
  assert.deepEqual(tables(db), []);
  db.$client.close();
  const migrated = openDb(path);
  assert.ok(tables(migrated).includes('clients'));
  migrated.$client.close();
});
