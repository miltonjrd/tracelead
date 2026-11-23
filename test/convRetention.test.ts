import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, conversationMessages, conversations, readingNotes } from '../src/db/schema.js';
import { runRetention } from '../src/jobs/retention.js';
import { createClient } from '../src/services/accounts.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { recordMessage, type RecordContext } from '../src/services/conversations/recorder.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const notOld: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => false };

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-ret-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som') } };
  const rec = async (phone: string, id: string, at: number, message: object) => {
    const m = { key: { remoteJid: `${phone}@s.whatsapp.net`, id }, messageTimestamp: Math.floor(at / 1000), message } as WAMessage;
    const r = await recordMessage(deps, client, m, phone, notOld);
    assert.equal(r.status, 'registrada');
    return r.status === 'registrada' ? r.messageId : 0;
  };
  return { db, client, store, rec };
}

test('ARQ-01 AC08: conversa parada há 60 dias perde texto e áudio e mantém horários, tipos e ficha', async () => {
  const s = await setup();
  const t = await s.rec('5511900000001', 'T1', NOW - 61 * DAY, { conversation: 'texto antigo' });
  const a = await s.rec('5511900000001', 'A1', NOW - 60 * DAY, { audioMessage: { seconds: 5 } });
  const conv = (await s.db.select().from(conversations))[0]!;
  await s.db.insert(readingNotes).values({ conversationId: conv.id, leadQuality: 'ruim', observation: 'ficha fica', updatedAt: NOW });
  const summary = await runRetention(s.db, s.store, NOW);
  assert.equal(s.store.getText(t), null);
  assert.equal(s.store.getAudio(s.client.id, a), null);
  const rows = await s.db.select().from(conversationMessages).orderBy(conversationMessages.id);
  assert.deepEqual(rows.map((r) => [r.kind, r.content, r.sentAt]), [['texto', 'apagado', NOW - 61 * DAY], ['audio', 'apagado', NOW - 60 * DAY]]);
  assert.equal((await s.db.query.readingNotes.findFirst({ where: eq(readingNotes.conversationId, conv.id) }))?.observation, 'ficha fica');
  assert.match(summary, /1 conversas e 1 áudios apagados/);
  // rodar de novo não acha nada
  assert.match(await runRetention(s.db, s.store, NOW), /0 conversas e 0 áudios/);
});

test('ARQ-01 AC09: mensagem nova dentro de 60 dias mantém o conteúdo de toda a conversa', async () => {
  const s = await setup();
  const old = await s.rec('5511900000002', 'O1', NOW - 100 * DAY, { conversation: 'mensagem velha' });
  const fresh = await s.rec('5511900000002', 'O2', NOW - 59 * DAY, { conversation: 'mensagem recente' });
  await runRetention(s.db, s.store, NOW);
  assert.equal(s.store.getText(old), 'mensagem velha');
  assert.equal(s.store.getText(fresh), 'mensagem recente');
  assert.deepEqual((await s.db.select().from(conversationMessages)).map((r) => r.content), ['guardado', 'guardado']);
});

test('retenção: limpa linhas pendentes esquecidas e conteúdo sem mensagem, e sem chave não faz nada', async () => {
  const s = await setup();
  const id = await s.rec('5511900000003', 'P1', NOW - 2 * 60 * 60 * 1000, { conversation: 'ficou pendente' });
  await s.db.update(conversationMessages).set({ content: 'pendente' }).where(eq(conversationMessages.id, id));
  const live = await s.rec('5511900000003', 'P2', NOW - 1000, { conversation: 'em andamento' });
  await s.db.update(conversationMessages).set({ content: 'pendente' }).where(eq(conversationMessages.id, live));
  s.store.putText(s.client.id, 9999, 'sem mensagem');
  const summary = await runRetention(s.db, s.store, NOW);
  assert.match(summary, /1 pendentes limpas, 1 conteúdos órfãos/);
  assert.equal(s.store.getText(id), null);
  assert.equal(s.store.getText(9999), null);
  const rows = await s.db.select().from(conversationMessages).orderBy(conversationMessages.id);
  assert.deepEqual(rows.map((r) => r.content), ['indisponivel', 'pendente']);
  assert.equal(await runRetention(s.db, null, NOW), 'sem CONVERSATION_KEY: nada a apagar');
});
