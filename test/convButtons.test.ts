import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, readingNotes } from '../src/db/schema.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { form, login, setup } from './helpers.js';

const PHONE = '5511988887777';

async function screen() {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-btn-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const ctx = await setup({ contentStore: store });
  await ctx.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, ctx.client.id));
  const client = (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const loja = await login(ctx.app, 'loja', 'loja-pass-123');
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
  const base = `/admin/c/${ctx.client.id}`;
  const get = (url: string, cookie = admin) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, cookie = admin) => ctx.app.inject({ method: 'POST', url, ...form(cookie, {}) });
  return { ...ctx, store, admin, loja, conv, base, get, post, receive };
}

test('ENC-01 AC05: limpar e ignorar pedem confirmação dizendo que não podem ser desfeitos', async () => {
  const s = await screen();
  const res = await s.get(`${s.base}/conversas/${s.conv.id}`);
  const limpar = /<button[^>]*data-confirm="([^"]*)"[^>]*>Limpar conversa<\/button>/.exec(res.body);
  const ignorar = /<button[^>]*data-confirm="([^"]*)"[^>]*>Ignorar contato<\/button>/.exec(res.body);
  assert.ok(limpar && ignorar, 'os dois botões existem com data-confirm');
  assert.match(limpar![1]!, /não pode ser desfeito/);
  assert.match(ignorar![1]!, /não pode ser desfeito/);
  const contacts = await s.get(`${s.base}/contatos?filtro=todos`);
  assert.match(/<button[^>]*data-confirm="([^"]*)"[^>]*>Ignorar contato<\/button>/.exec(contacts.body)?.[1] ?? '', /não pode ser desfeito/);
});

test('ENC-01 AC06: "Ignorar contato" aparece na lista de contatos e na tela da conversa', async () => {
  const s = await screen();
  const contact = (await s.db.select().from(contacts))[0]!;
  const list = await s.get(`${s.base}/contatos?filtro=todos`);
  assert.match(list.body, new RegExp(`action="${s.base}/contatos/${contact.id}/ignorar"`));
  assert.match((await s.get(`${s.base}/conversas/${s.conv.id}`)).body, new RegExp(`action="${s.base}/conversas/${s.conv.id}/ignorar"`));
  const res = await s.post(`${s.base}/contatos/${contact.id}/ignorar`);
  assert.equal(res.statusCode, 303);
  assert.match(String(res.headers.location), /contatos\?ok=ignorado/);
  assert.match((await s.get(String(res.headers.location))).body, /Contato ignorado/);
  assert.deepEqual(await s.db.select().from(conversations), [], 'a conversa foi apagada');
  assert.equal((await s.db.select().from(contacts)).length, 1, 'o contato segue na lista');
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'ignorada');
  // repetir, ou apontar para um contato que não é desta loja, não dá erro
  assert.equal((await s.post(`${s.base}/contatos/${contact.id}/ignorar`)).statusCode, 303);
  assert.equal((await s.post(`${s.base}/contatos/99999/ignorar`)).statusCode, 303);
});

test('ENC-01 AC07: "Limpar conversa" só existe na tela da conversa e apaga o conteúdo mantendo horários, ficha e contato', async () => {
  const s = await screen();
  assert.doesNotMatch((await s.get(`${s.base}/contatos?filtro=todos`)).body, /Limpar conversa/);
  assert.doesNotMatch((await s.get(`${s.base}/conversas`)).body, /Limpar conversa/);
  assert.match((await s.get(`${s.base}/conversas/${s.conv.id}`)).body, /Limpar conversa/);
  const text = (await s.db.select().from(conversationMessages))[0]!;
  assert.equal(s.store.getText(text.id) !== null, true);

  const res = await s.post(`${s.base}/conversas/${s.conv.id}/limpar`);
  assert.equal(res.statusCode, 303);
  assert.equal(res.headers.location, `${s.base}/conversas/${s.conv.id}?ok=limpa`);
  const after = await s.get(String(res.headers.location));
  assert.match(after.body, /Conversa limpa/);
  assert.match(after.body, /Conteúdo apagado/);
  assert.doesNotMatch(after.body, /quero saber o preço/);
  assert.equal(s.store.getText(text.id), null);
  assert.equal((await s.db.select().from(conversationMessages)).length, 2, 'horários e remetentes ficam');
  assert.equal((await s.db.select().from(readingNotes))[0]!.observation, 'ficha da leitura');
  assert.equal((await s.db.select().from(contacts)).length, 1);

  // uma mensagem nova do número não aparece, e o contato continua sendo atualizado
  const before = (await s.db.select().from(contacts))[0]!;
  await new Promise((r) => setTimeout(r, 1100));
  await s.receive('T3', 'voltei com uma pergunta nova');
  assert.equal((await s.db.select().from(conversationMessages)).length, 2);
  assert.doesNotMatch((await s.get(`${s.base}/conversas/${s.conv.id}`)).body, /voltei com uma pergunta/);
  assert.ok((await s.db.select().from(contacts))[0]!.lastMessageAt > before.lastMessageAt, 'o contato recebeu a mensagem');
  // outros números seguem sendo registrados
  await s.receive('O1', 'outro cliente (ref. ZZ9YY)', false, '5521977776666');
  assert.equal((await s.db.select().from(conversations)).length, 2);
  // segunda limpeza: sem erro
  assert.equal((await s.post(`${s.base}/conversas/${s.conv.id}/limpar`)).statusCode, 303);
});

test('ENC-01: ignorar pela tela da conversa apaga tudo e volta para a lista; só admin e só desta loja', async () => {
  const s = await screen();
  assert.equal((await s.post(`${s.base}/conversas/${s.conv.id}/ignorar`, s.loja)).statusCode, 303);
  assert.equal((await s.db.select().from(conversations)).length, 1, 'usuário de loja não consegue');
  assert.equal((await s.post(`${s.base}/conversas/99999/limpar`)).statusCode, 404);
  const res = await s.post(`${s.base}/conversas/${s.conv.id}/ignorar`);
  assert.equal(res.headers.location, `${s.base}/conversas?ok=ignorada`);
  assert.match((await s.get(String(res.headers.location))).body, /Contato ignorado/);
  assert.deepEqual(await s.db.select().from(conversationMessages), []);
  assert.deepEqual(await s.db.select().from(readingNotes), []);
  assert.equal((await s.get(`${s.base}/conversas/${s.conv.id}`)).statusCode, 404);
  assert.equal((await s.db.select().from(conversationBlocks)).length, 1);
});
