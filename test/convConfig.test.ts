import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';

const KEY = 'a1'.repeat(32);

test('config: CONVERSATION_KEY ausente ou inválida vira null', () => {
  assert.equal(loadConfig({}).conversation.key, null);
  assert.equal(loadConfig({ CONVERSATION_KEY: '' }).conversation.key, null);
  assert.equal(loadConfig({ CONVERSATION_KEY: KEY.slice(1) }).conversation.key, null, '63 caracteres');
  assert.equal(loadConfig({ CONVERSATION_KEY: `${KEY}0` }).conversation.key, null, '65 caracteres');
  assert.equal(loadConfig({ CONVERSATION_KEY: 'zz'.repeat(32) }).conversation.key, null, 'fora de hexadecimal');
});

test('config: CONVERSATION_KEY com 64 hex vira um Buffer de 32 bytes', () => {
  const key = loadConfig({ CONVERSATION_KEY: KEY }).conversation.key;
  assert.ok(Buffer.isBuffer(key));
  assert.equal(key!.length, 32);
  assert.equal(key!.toString('hex'), KEY);
  assert.equal(loadConfig({ CONVERSATION_KEY: KEY.toUpperCase() }).conversation.key!.toString('hex'), KEY, 'maiúsculas valem');
});

test('config: caminhos do conteúdo têm padrão e aceitam valor próprio', () => {
  const c = loadConfig({}).conversation;
  assert.equal(c.dbPath, './data/conversations.db');
  assert.equal(c.audioDir, './data/audio');
  const own = loadConfig({ CONVERSATIONS_DB_PATH: '/srv/conv/c.db', AUDIO_DIR: '/srv/conv/audio' }).conversation;
  assert.equal(own.dbPath, '/srv/conv/c.db');
  assert.equal(own.audioDir, '/srv/conv/audio');
});

test('config: recusa conteúdo dentro de BACKUP_DIR', () => {
  assert.throws(() => loadConfig({ BACKUP_DIR: './data/backups', CONVERSATIONS_DB_PATH: './data/backups/c.db' }), /BACKUP_DIR/);
  assert.throws(() => loadConfig({ BACKUP_DIR: './data/backups', AUDIO_DIR: './data/backups/audio' }), /BACKUP_DIR/);
  assert.throws(() => loadConfig({ BACKUP_DIR: './data/backups', AUDIO_DIR: './data/backups' }), /BACKUP_DIR/, 'a própria pasta');
  assert.throws(() => loadConfig({ BACKUP_DIR: '/app/data/backups', AUDIO_DIR: '/app/data/backups/../backups/a' }), /BACKUP_DIR/, 'com ..');
});

test('config: pasta vizinha com nome parecido com BACKUP_DIR é aceita', () => {
  assert.doesNotThrow(() => loadConfig({ BACKUP_DIR: './data/backups', AUDIO_DIR: './data/backups-audio' }));
  assert.doesNotThrow(() => loadConfig({ BACKUP_DIR: './data/backups', CONVERSATIONS_DB_PATH: './data/conversations.db' }));
});

test('config: a janela de recuperação é desligada por padrão e exige as duas datas', () => {
  assert.equal(loadConfig({}).conversation.backfill, null);
  assert.deepEqual(loadConfig({ CONVERSATION_BACKFILL_FROM: '2026-11-20', CONVERSATION_BACKFILL_UNTIL: '2026-11-22' }).conversation.backfill, { from: '2026-11-20', until: '2026-11-22' });
  assert.throws(() => loadConfig({ CONVERSATION_BACKFILL_FROM: '2026-11-20' }), /BACKFILL/);
  assert.throws(() => loadConfig({ CONVERSATION_BACKFILL_FROM: '2026-11-22', CONVERSATION_BACKFILL_UNTIL: '2026-11-20' }), /BACKFILL/);
  assert.throws(() => loadConfig({ CONVERSATION_BACKFILL_FROM: 'sexta', CONVERSATION_BACKFILL_UNTIL: 'domingo' }), /BACKFILL/);
});
