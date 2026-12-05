import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { startNext, tempDbPath } from './harness.js';

test('C2: abrir o banco pelo Next não aplica migração pendente', async () => {
  const path = tempDbPath();
  const next = await startNext({ DATABASE_PATH: path });
  try {
    const res = await fetch(`${next.url}/painel/whatsapp`, { redirect: 'manual', headers: { cookie: 'sid=qualquer' } });
    await res.text();
    assert.equal(res.status, 500, 'o Next consultou o banco ainda sem tabelas');
    assert.match(next.logs(), /no such table: sessions/);
  } finally {
    await next.stop();
  }
  const db = new Database(path);
  assert.deepEqual(db.prepare("select name from sqlite_master where type = 'table'").pluck().all(), []);
  db.close();
});
