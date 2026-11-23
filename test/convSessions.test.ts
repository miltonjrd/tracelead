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
import { makeAudioDownloader } from '../src/services/baileysSocket.js';
import { openContentStore, type ContentStore } from '../src/services/conversations/contentStore.js';
import { WhatsAppSessions } from '../src/services/whatsappSessions.js';
import { FakeTimers, fakeFactory, settle, silentLog } from './fakeWhatsApp.js';

const PHONE = '5511988887777';
const JID = `${PHONE}@s.whatsapp.net`;

async function setup(opts: { mode?: ConversationMode; store?: ContentStore | null | 'omitido' } = {}) {
  const db = openDb(':memory:');
  const fake = fakeFactory();
  const log = silentLog();
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-sess-'));
  const real = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const store = opts.store === undefined ? real : opts.store === 'omitido' ? undefined : opts.store;
  const sessions = new WhatsAppSessions(db, {
    maxSessions: 5,
    socketFactory: fake.factory,
    log,
    schedule: new FakeTimers().schedule,
    ...(store === undefined ? {} : { contentStore: store }),
  });
  const client = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: opts.mode ?? 'content' }).where(eq(clients.id, client.id));
  await sessions.connect(client.id);
  fake.last().open();
  const upsert = async (id: string, message: object, fromMe = false) => {
    fake.last().emit('messages.upsert', {
      type: 'notify',
      messages: [{ key: { remoteJid: JID, fromMe, id }, messageTimestamp: Math.floor(Date.now() / 1000), message }],
    });
    await settle();
    await settle();
  };
  const row = async (waId: string) => db.query.conversationMessages.findFirst({ where: eq(conversationMessages.waId, waId) });
  return { db, fake, log, store: real, sessions, client, upsert, row };
}

test('sessão guarda texto e áudio de uma loja em Conteúdo, usando o download do socket', async () => {
  const s = await setup();
  s.fake.last().audio = Buffer.from('bytes-do-audio');
  await s.upsert('T1', { conversation: 'quero um orçamento' });
  await s.upsert('A1', { audioMessage: { ptt: true, seconds: 6 } }, true);
  const t = (await s.row('T1'))!;
  const a = (await s.row('A1'))!;
  assert.deepEqual([t.sender, t.content], ['cliente', 'guardado']);
  assert.deepEqual([a.sender, a.content], ['loja', 'guardado']);
  assert.equal(s.store.getText(t.id), 'quero um orçamento');
  assert.deepEqual(s.store.getAudio(s.client.id, a.id), Buffer.from('bytes-do-audio'));
  assert.equal(s.fake.last().downloads.length, 1);
});

test('sessão: download de áudio que falha deixa a mensagem como indisponível e a conversa segue', async () => {
  const s = await setup();
  s.fake.last().audioFails = true;
  await s.upsert('A1', { audioMessage: { seconds: 3 } });
  await s.upsert('T2', { conversation: 'oi?' });
  assert.equal((await s.row('A1'))!.content, 'indisponivel');
  assert.equal((await s.row('T2'))!.content, 'guardado');
});

test('sessão: edição e apagar para todos chegam por messages.update à loja certa', async () => {
  const s = await setup();
  await s.upsert('E1', { conversation: 'custa 100' });
  await s.upsert('D1', { conversation: 'segredo' });
  s.fake.last().emit('messages.update', [{ key: { remoteJid: JID, fromMe: false, id: 'E1' }, update: { message: { editedMessage: { message: { conversation: 'custa 120' } } } } }]);
  s.fake.last().emit('messages.update', [{ key: { remoteJid: JID, fromMe: false, id: 'D1' }, update: { message: null, messageStubType: WAMessageStubType.REVOKE } }]);
  await settle();
  await settle();
  assert.equal(s.store.getText((await s.row('E1'))!.id), 'custa 120');
  const d = (await s.row('D1'))!;
  assert.equal(d.content, 'revogado');
  assert.equal(s.store.getText(d.id), '[apagada pelo remetente]');
});

test('sessão: messages.update de loja desligada ou de outro modo é ignorado sem erro', async () => {
  const s = await setup({ mode: 'off' });
  s.fake.last().emit('messages.update', [{ key: { id: 'X' }, update: { messageStubType: WAMessageStubType.REVOKE } }]);
  await settle();
  assert.deepEqual(s.log.errors, []);
  assert.deepEqual(await s.db.select().from(conversationMessages), []);
});

test('sessão sem CONVERSATION_KEY: loja em Conteúdo registra horários e marca o conteúdo indisponível', async () => {
  const s = await setup({ store: null });
  await s.upsert('K1', { conversation: 'oi' });
  const k = (await s.row('K1'))!;
  assert.deepEqual([k.sender, k.content], ['cliente', 'indisponivel']);
});

test('sessão sem armazém configurado registra só horários', async () => {
  const s = await setup({ store: 'omitido' });
  await s.upsert('K2', { conversation: 'oi' });
  assert.equal((await s.row('K2'))!.content, 'nenhum');
});

test('socket do Baileys: o download de áudio pede o reenvio ao celular pelo updateMediaMessage do socket', async () => {
  const calls: { type: string; options: object; ctx: { reuploadRequest: unknown; logger: unknown } }[] = [];
  const updateMediaMessage = async (m: WAMessage) => m;
  const logger = { level: 'warn' } as never;
  const download = async (_m: WAMessage, type: 'buffer', options: object, ctx: { reuploadRequest: (m: WAMessage) => Promise<WAMessage>; logger: never }) => {
    calls.push({ type, options, ctx });
    return Buffer.from('ok');
  };
  const fetchAudio = makeAudioDownloader({ updateMediaMessage }, logger, download);
  assert.deepEqual(await fetchAudio({ key: { id: 'A' } } as WAMessage), Buffer.from('ok'));
  assert.equal(calls[0]!.type, 'buffer');
  assert.equal(calls[0]!.ctx.reuploadRequest, updateMediaMessage);
  assert.equal(calls[0]!.ctx.logger, logger);
});
