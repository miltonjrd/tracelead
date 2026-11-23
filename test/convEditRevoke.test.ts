import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WAMessageStubType, type WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, conversationMessages, type ConversationMode } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { applyMessageUpdate, recordMessage, REVOKED_TEXT, type RecordContext } from '../src/services/conversations/recorder.js';

const PHONE = '5511988887777';
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const notOld: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => false };

const wa = (id: string, at: number, message: object): WAMessage =>
  ({ key: { remoteJid: `${PHONE}@s.whatsapp.net`, id }, messageTimestamp: Math.floor(at / 1000), message }) as WAMessage;

// The shapes Baileys emits in `messages.update` (see Utils/process-message.js).
const revoke = (id: string) => ({ key: { remoteJid: `${PHONE}@s.whatsapp.net`, id }, update: { message: null, messageStubType: WAMessageStubType.REVOKE } });
const edit = (id: string, message: object) => ({ key: { remoteJid: `${PHONE}@s.whatsapp.net`, id }, update: { message: { editedMessage: { message } } } });

async function setup(mode: ConversationMode = 'content') {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, created.id));
  let client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-edit-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som') } };
  const state = async (waId: string) => (await db.query.conversationMessages.findFirst({ where: eq(conversationMessages.waId, waId) }))!;
  const setMode = async (m: ConversationMode) => {
    await db.update(clients).set({ conversationMode: m }).where(eq(clients.id, created.id));
    client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  };
  return { db, store, deps, state, setMode, client: () => client };
}

test('ARQ-01 AC12: apagar para todos troca o texto pelo marcador, remove o áudio e marca revogado', async () => {
  const s = await setup();
  const t = await recordMessage(s.deps, s.client(), wa('T1', T0, { conversation: 'preço é 100' }), PHONE, notOld);
  const a = await recordMessage(s.deps, s.client(), wa('A1', T0 + 1, { audioMessage: { seconds: 4 } }), PHONE, notOld);
  if (t.status !== 'registrada' || a.status !== 'registrada') return assert.fail('devia registrar');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('T1')), true);
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('A1')), true);
  assert.equal(s.store.getText(t.messageId), REVOKED_TEXT);
  assert.equal(REVOKED_TEXT, '[apagada pelo remetente]');
  assert.equal(s.store.getAudio(s.client().id, a.messageId), null, 'áudio removido');
  assert.equal(s.store.getText(a.messageId), REVOKED_TEXT);
  assert.equal((await s.state('T1')).content, 'revogado');
  assert.equal((await s.state('A1')).content, 'revogado');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('T1')), false, 'repetir não faz nada');
});

test('ARQ-01 AC13: editar uma mensagem de texto guarda o texto novo no lugar do antigo', async () => {
  const s = await setup();
  const t = await recordMessage(s.deps, s.client(), wa('E1', T0, { conversation: 'custa 100' }), PHONE, notOld);
  if (t.status !== 'registrada') return assert.fail('devia registrar');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), edit('E1', { conversation: 'custa 120' })), true);
  assert.equal(s.store.getText(t.messageId), 'custa 120');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), edit('E1', { extendedTextMessage: { text: 'custa 130' } })), true);
  assert.equal(s.store.getText(t.messageId), 'custa 130');
  assert.equal((await s.state('E1')).content, 'guardado');
});

test('edição e apagar: mensagem desconhecida, loja desligada ou conteúdo já limpo não fazem nada', async () => {
  const s = await setup();
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('NAO-EXISTE')), false);
  assert.equal(await applyMessageUpdate(s.deps, s.client(), edit('NAO-EXISTE', { conversation: 'x' })), false);
  assert.equal(await applyMessageUpdate(s.deps, s.client(), { key: {}, update: {} }), false, 'sem id');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), { key: { id: 'X' }, update: { message: { editedMessage: null } } }), false);

  const t = await recordMessage(s.deps, s.client(), wa('K1', T0, { conversation: 'oi' }), PHONE, notOld);
  if (t.status !== 'registrada') return assert.fail('devia registrar');
  await s.db.update(conversationMessages).set({ content: 'apagado' }).where(eq(conversationMessages.waId, 'K1'));
  s.store.deleteMessages([t.messageId]);
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('K1')), false, 'limpa continua limpa');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), edit('K1', { conversation: 'novo' })), false);
  assert.equal(s.store.getText(t.messageId), null);
  assert.equal((await s.state('K1')).content, 'apagado');

  await s.setMode('off');
  assert.equal(await applyMessageUpdate(s.deps, s.client(), revoke('K1')), false, 'loja desligada');
  const other = await setup('metrics');
  await recordMessage(other.deps, other.client(), wa('M1', T0, { conversation: 'oi' }), PHONE, notOld);
  assert.equal(await applyMessageUpdate(other.deps, other.client(), edit('M1', { conversation: 'novo' })), false, 'só horários não guarda texto');
  assert.equal((await other.state('M1')).content, 'nenhum');
  assert.equal(await applyMessageUpdate(other.deps, other.client(), revoke('M1')), true, 'apagar ainda marca a linha em Só horários');
  assert.equal((await other.state('M1')).content, 'revogado');
});
