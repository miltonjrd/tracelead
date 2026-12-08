import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, type ConversationMode } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { applyMessageUpdate, recordMessage, type RecordContext } from '../src/services/conversations/recorder.js';

const PHONE = '5511988887777';
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const log = { info: () => {}, warn: () => {}, error: () => {} };
const notOld: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => false };

function wa(id: string, atMs: number, message: object = { conversation: 'oi' }): WAMessage {
  return { key: { remoteJid: `${PHONE}@s.whatsapp.net`, id }, messageTimestamp: Math.floor(atMs / 1000), message } as WAMessage;
}

async function setup(mode: ConversationMode = 'metrics') {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const deps = { db, log };
  return { db, client, deps };
}

test('MSG-01 AC01: loja em Só horários ou Conteúdo registra remetente, horário e tipo dos dois lados', async () => {
  for (const mode of ['metrics', 'content'] as const) {
    const { db, client, deps } = await setup(mode);
    const a = await recordMessage(deps, client, wa('A1', T0), PHONE, notOld);
    const b = await recordMessage(deps, client, wa('A2', T0 + 180_000, { audioMessage: { ptt: true, seconds: 7 } }), PHONE, { ...notOld, fromMe: true });
    assert.equal(a.status, 'registrada');
    assert.equal(b.status, 'registrada');
    const rows = await db.select().from(conversationMessages).orderBy(conversationMessages.sentAt);
    assert.deepEqual(
      rows.map((r) => [r.waId, r.sender, r.sentAt, r.kind, r.audioSeconds]),
      [
        ['A1', 'cliente', T0, 'texto', null],
        ['A2', 'loja', T0 + 180_000, 'audio', 7],
      ],
      mode,
    );
    assert.equal(rows[0]!.content, 'nenhum');
  }
});

test('MSG-01 AC02: loja em Desligado não registra nenhuma mensagem', async () => {
  const { db, client, deps } = await setup('off');
  assert.equal((await recordMessage(deps, client, wa('A1', T0), PHONE, notOld)).status, 'ignorada');
  assert.equal((await recordMessage(deps, client, wa('A2', T0 + 1000), PHONE, { ...notOld, fromMe: true })).status, 'ignorada');
  assert.deepEqual(await db.select().from(conversations), []);
  assert.deepEqual(await db.select().from(conversationMessages), []);
});

test('MSG-01 AC08: a mesma mensagem do WhatsApp chegando duas vezes é registrada uma só vez', async () => {
  const { db, client, deps } = await setup();
  assert.equal((await recordMessage(deps, client, wa('A1', T0), PHONE, notOld)).status, 'registrada');
  assert.equal((await recordMessage(deps, client, wa('A1', T0), PHONE, notOld)).status, 'ignorada');
  assert.equal((await db.select().from(conversationMessages)).length, 1);
  // o mesmo id em outra loja é outra mensagem
  const other = await createClient(db, { name: 'Outra' });
  await db.update(clients).set({ conversationMode: 'metrics' }).where(eq(clients.id, other.id));
  const otherRow = (await db.query.clients.findFirst({ where: eq(clients.id, other.id) }))!;
  assert.equal((await recordMessage(deps, otherRow, wa('A1', T0), PHONE, notOld)).status, 'registrada');
});

test('EDGE-01: uma rajada de mensagens iguais reenviadas pelo WhatsApp grava uma só', async () => {
  const { db, client, deps } = await setup();
  const results = await Promise.all(Array.from({ length: 8 }, () => recordMessage(deps, client, wa('RAJ', T0), PHONE, notOld)));
  assert.equal(results.filter((r) => r.status === 'registrada').length, 1);
  assert.equal((await db.select().from(conversationMessages)).length, 1);
  assert.equal((await db.select().from(conversations)).length, 1);
});

test('conversas: início, primeira do cliente, última mensagem e quem falou por último seguem as datas das mensagens', async () => {
  const { db, client, deps } = await setup();
  await recordMessage(deps, client, wa('B2', T0 + 60_000), PHONE, { ...notOld, fromMe: true });
  let c = (await db.select().from(conversations))[0]!;
  assert.equal(c.startedBy, 'loja', 'a loja falou primeiro');
  assert.equal(c.firstClientAt, null);
  assert.equal(c.lastSender, 'loja');
  await recordMessage(deps, client, wa('B3', T0 + 120_000), PHONE, notOld);
  c = (await db.select().from(conversations))[0]!;
  assert.equal(c.firstClientAt, T0 + 120_000);
  assert.equal(c.lastMessageAt, T0 + 120_000);
  assert.equal(c.lastSender, 'cliente');
  // chega atrasada uma mensagem mais antiga do cliente: o início e a primeira do cliente recuam, a última não
  await recordMessage(deps, client, wa('B1', T0), PHONE, notOld);
  c = (await db.select().from(conversations))[0]!;
  assert.equal(c.startedAt, T0);
  assert.equal(c.startedBy, 'cliente');
  assert.equal(c.firstClientAt, T0);
  assert.equal(c.lastMessageAt, T0 + 120_000);
  assert.equal(c.lastSender, 'cliente');
  assert.equal(c.phone, `+${PHONE}`);
});

test('registro: número bloqueado não registra, nem do cliente nem da loja', async () => {
  const { db, client, deps } = await setup();
  await db.insert(conversationBlocks).values({ clientId: client.id, phone: `+${PHONE}`, kind: 'limpa', createdAt: T0 });
  assert.equal((await recordMessage(deps, client, wa('C1', T0), PHONE, notOld)).status, 'ignorada');
  assert.equal((await recordMessage(deps, client, wa('C2', T0), PHONE, { ...notOld, fromMe: true })).status, 'ignorada');
  assert.deepEqual(await db.select().from(conversationMessages), []);
});

test('registro: reação, protocolo e mensagem sem id não são registrados', async () => {
  const { db, client, deps } = await setup();
  assert.equal((await recordMessage(deps, client, wa('D1', T0, { reactionMessage: { text: '👍' } }), PHONE, notOld)).status, 'ignorada');
  assert.equal((await recordMessage(deps, client, wa('D2', T0, { protocolMessage: { type: 0 } }), PHONE, notOld)).status, 'ignorada');
  const noId = { key: { remoteJid: `${PHONE}@s.whatsapp.net` }, messageTimestamp: 1, message: { conversation: 'oi' } } as WAMessage;
  assert.equal((await recordMessage(deps, client, noId, PHONE, notOld)).status, 'ignorada');
  assert.deepEqual(await db.select().from(conversationMessages), []);
});

test('registro: chat antigo sem ref não é registrado; com ref é; conversa já seguida não pergunta de novo', async () => {
  const { db, client, deps } = await setup();
  let asked = 0;
  const old: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => (asked++, true) };
  assert.equal((await recordMessage(deps, client, wa('E1', T0), PHONE, old)).status, 'ignorada');
  assert.equal(asked, 1);
  assert.equal((await recordMessage(deps, client, wa('E2', T0), PHONE, { ...old, hasRef: true })).status, 'registrada', 'ref vale mesmo em chat antigo');
  assert.equal(asked, 1, 'com ref nem pergunta');
  assert.equal((await recordMessage(deps, client, wa('E3', T0 + 1), PHONE, old)).status, 'registrada', 'conversa já seguida não é antiga');
  assert.equal(asked, 1);
  assert.equal((await recordMessage(deps, client, wa('E4', T0 + 2), '5511900000000', { ...old, fromMe: true })).status, 'ignorada', 'loja para chat antigo sem conversa');
  assert.equal(asked, 2);
  assert.equal((await recordMessage(deps, client, wa('E5', T0 + 3), '5511900000001', { ...old, fromMe: true, hasRef: true })).status, 'ignorada', 'ref não vale para mensagem da loja');
  assert.equal((await db.select().from(conversationMessages)).length, 2);
});

test('registro: nunca escreve em contatos', async () => {
  const { db, client, deps } = await setup();
  await recordMessage(deps, client, wa('F1', T0), PHONE, notOld);
  await recordMessage(deps, client, wa('F2', T0 + 1000), PHONE, { ...notOld, fromMe: true });
  assert.deepEqual(await db.select().from(contacts), []);
});

test('recibos: entregue e lida de uma mensagem da loja ficam gravados, só avançam e ignoram mensagem do cliente', async () => {
  const { db, client, deps } = await setup('metrics');
  await recordMessage(deps, client, wa('L1', T0), PHONE, { ...notOld, fromMe: true });
  await recordMessage(deps, client, wa('C1', T0 + 1000), PHONE, notOld);
  const row = async (id: string) => (await db.query.conversationMessages.findFirst({ where: eq(conversationMessages.waId, id) }))!;
  const upd = (id: string, status: number, fromMe = true) => applyMessageUpdate({ ...deps, now: T0 + status * 1000 }, client, { key: { id, fromMe }, update: { status } });

  assert.equal(await upd('L1', 2), false); // enviada ao servidor: nada a gravar
  assert.equal(await upd('L1', 3), true);
  assert.deepEqual([(await row('L1')).deliveredAt, (await row('L1')).readAt], [T0 + 3000, null]);
  assert.equal(await upd('L1', 4), true);
  assert.deepEqual([(await row('L1')).deliveredAt, (await row('L1')).readAt], [T0 + 3000, T0 + 4000]);
  assert.equal(await upd('L1', 3), false); // entrega atrasada não apaga a leitura
  assert.equal(await upd('C1', 4, false), false);
  assert.equal(await upd('C1', 4), false); // mensagem do cliente nunca recebe recibo
  assert.deepEqual([(await row('C1')).deliveredAt, (await row('C1')).readAt], [null, null]);
});
