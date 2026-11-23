import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/client.js';
import { clients } from '../src/db/schema.js';
import { runBackup } from '../src/jobs/backup.js';
import { createClient } from '../src/services/accounts.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { recordMessage } from '../src/services/conversations/recorder.js';

test('ARQ-01 AC07: o backup diário só leva o banco principal, sem conversations.db, áudio nem texto', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-bkp-'));
  const config = loadConfig({
    DATABASE_PATH: join(dir, 'tracker.db'),
    BACKUP_DIR: join(dir, 'backups'),
    CONVERSATIONS_DB_PATH: join(dir, 'conversations.db'),
    AUDIO_DIR: join(dir, 'audio'),
    CONVERSATION_KEY: randomBytes(32).toString('hex'),
  });
  const db = openDb(config.databasePath);
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const store = openContentStore({ dbPath: config.conversation.dbPath, audioDir: config.conversation.audioDir, key: config.conversation.key! });
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som') } };
  const send = (id: string, message: object) =>
    recordMessage(deps, client, { key: { remoteJid: '5511988887777@s.whatsapp.net', id }, messageTimestamp: Math.floor(Date.now() / 1000), message } as WAMessage, '5511988887777', {
      fromMe: false,
      hasRef: false,
      oldChat: async () => false,
    });
  await send('T1', { conversation: 'texto-secreto-do-cliente' });
  await send('A1', { audioMessage: { seconds: 4 } });

  await runBackup(db, config);

  const files = readdirSync(config.backupDir);
  assert.equal(files.length, 1);
  assert.match(files[0]!, /^tracelead-.+\.db$/);
  const copy = new Database(join(config.backupDir, files[0]!), { readonly: true });
  const tables = (copy.prepare("select name from sqlite_master where type='table'").all() as { name: string }[]).map((t) => t.name);
  copy.close();
  assert.ok(tables.includes('conversation_messages'), 'os horários vão no backup');
  assert.equal(tables.includes('message_contents'), false, 'o conteúdo não');
  assert.equal(readFileSync(join(config.backupDir, files[0]!)).includes('texto-secreto-do-cliente'), false);
});

test('backup: armazém de conteúdo dentro da pasta de backup é recusado na configuração', () => {
  assert.throws(() => loadConfig({ BACKUP_DIR: './data/backups', CONVERSATIONS_DB_PATH: './data/backups/conversations.db' }), /BACKUP_DIR/);
  assert.throws(() => loadConfig({ BACKUP_DIR: './data/backups', AUDIO_DIR: './data/backups/audio' }), /BACKUP_DIR/);
});
