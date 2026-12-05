import { ignoreContact } from '../src/services/conversations/lifecycle.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, readingNotes } from '../src/db/schema.js';
import { conversationScreen, endConversation } from '../src/services/conversationContent.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { setup } from './helpers.js';

const PHONE = '5511988887777';

async function screen() {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-btn-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const ctx = await setup({ contentStore: store });
  await ctx.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, ctx.client.id));
  const client = (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  const log = { info() {}, warn() {}, error() {} };
  const now = Date.now();
  const receive = (id: string, text: string, fromMe = false, phone = PHONE) =>
    processUpsert(
      ctx.db,
      client,
      { type: 'notify', messages: [{ key: { remoteJid: `${phone}@s.whatsapp.net`, id, fromMe }, pushName: 'Maria', messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } } as WAMessage] },
      async () => null,
      log,
      now,
      async () => 'nova',
      { store, downloadAudio: async () => Buffer.from('som') },
    );
  await receive('T1', 'quero saber o preço (ref. AB2CD)');
  await receive('T2', 'segue o orçamento', true);
  const conv = (await ctx.db.query.conversations.findFirst())!;
  await ctx.db.insert(readingNotes).values({ conversationId: conv.id, leadQuality: 'bom', observation: 'ficha da leitura', updatedAt: now });
  /** The conversation as the screen of Next reads it, and its two buttons, by the worker's services. */
  const view = async (id: number = conv.id) => conversationScreen(ctx.db, store, client, id);
  const end = (action: 'limpar' | 'ignorar', id: number = conv.id) => endConversation(ctx.db, store, client, id, action);
  return { ...ctx, store, conv, view, end, receive };
}

// The buttons, their confirmations and who may use them on the screen are Next's: `web/adminConversation.test.ts`.
test('ENC-01 AC05: limpar e ignorar pedem confirmação dizendo que não podem ser desfeitos', async () => {
  const s = await screen();
  const { confirmar } = (await s.view())!;
  assert.match(confirmar.limpar, /não pode ser desfeito/);
  assert.match(confirmar.ignorar, /não pode ser desfeito/);
  // The confirmation of the contact list is checked on Next's screen, in `web/adminContacts.test.ts`.
});

test('ENC-01 AC06: "Ignorar contato" apaga a conversa e mantém o contato', async () => {
  const s = await screen();
  const contact = (await s.db.select().from(contacts))[0]!;
  // The button of the contact list, its message and its refusals are in `web/adminContacts.test.ts`.
  await ignoreContact({ db: s.db, store: s.store }, s.client.id, contact.phone);
  assert.deepEqual(await s.db.select().from(conversations), [], 'a conversa foi apagada');
  assert.equal((await s.db.select().from(contacts)).length, 1, 'o contato segue na lista');
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'ignorada');
  // repetir não dá erro
  await ignoreContact({ db: s.db, store: s.store }, s.client.id, contact.phone);
});

test('ENC-01 AC07: "Limpar conversa" apaga o conteúdo mantendo horários, ficha e contato', async () => {
  const s = await screen();
  const text = (await s.db.select().from(conversationMessages))[0]!;
  assert.equal(s.store.getText(text.id) !== null, true);

  const done = await s.end('limpar');
  assert.match(done!.mensagem, /Conversa limpa/);
  const after = (await s.view())!;
  assert.equal(after.apagado, true);
  assert.doesNotMatch(JSON.stringify(after), /quero saber o preço/);
  assert.equal(s.store.getText(text.id), null);
  assert.equal((await s.db.select().from(conversationMessages)).length, 2, 'horários e remetentes ficam');
  assert.equal((await s.db.select().from(readingNotes))[0]!.observation, 'ficha da leitura');
  assert.equal((await s.db.select().from(contacts)).length, 1);

  // uma mensagem nova do número não aparece, e o contato continua sendo atualizado
  const before = (await s.db.select().from(contacts))[0]!;
  await new Promise((r) => setTimeout(r, 1100));
  await s.receive('T3', 'voltei com uma pergunta nova');
  assert.equal((await s.db.select().from(conversationMessages)).length, 2);
  assert.doesNotMatch(JSON.stringify(await s.view()), /voltei com uma pergunta/);
  assert.ok((await s.db.select().from(contacts))[0]!.lastMessageAt > before.lastMessageAt, 'o contato recebeu a mensagem');
  // outros números seguem sendo registrados
  await s.receive('O1', 'outro cliente (ref. ZZ9YY)', false, '5521977776666');
  assert.equal((await s.db.select().from(conversations)).length, 2);
  // segunda limpeza: sem erro
  assert.ok(await s.end('limpar'));
});

test('ENC-01: ignorar pela tela da conversa apaga tudo; só desta loja', async () => {
  const s = await screen();
  assert.equal(await s.end('limpar', 99999), null);
  const done = await s.end('ignorar');
  assert.match(done!.mensagem, /Contato ignorado/);
  assert.deepEqual(await s.db.select().from(conversationMessages), []);
  assert.deepEqual(await s.db.select().from(readingNotes), []);
  assert.equal(await s.view(), null);
  assert.equal((await s.db.select().from(conversationBlocks)).length, 1);
});
