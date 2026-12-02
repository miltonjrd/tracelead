import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MessageUpsertType, WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, exports as exportsTable, knownChats, sales, type ConversationMode } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import type { ProbeVerdict } from '../src/services/historyProbe.js';

const PHONE = '5511988887777';
const now = Date.now();
const DAY = 24 * 60 * 60 * 1000;

function makeLog() {
  const warns: { obj: Record<string, unknown>; msg: string }[] = [];
  return { warns, info: () => {}, warn: (obj: object, msg: string) => void warns.push({ obj: obj as Record<string, unknown>, msg }), error: () => {} };
}

function msg(over: { jid?: string; alt?: string; fromMe?: boolean; text?: string; id: string; ts?: number }): WAMessage {
  return {
    key: { remoteJid: over.jid ?? `${PHONE}@s.whatsapp.net`, remoteJidAlt: over.alt, fromMe: over.fromMe ?? false, id: over.id },
    pushName: 'Maria',
    messageTimestamp: Math.floor((over.ts ?? now) / 1000),
    message: { conversation: over.text ?? 'oi' },
  } as WAMessage;
}

async function setup(mode: ConversationMode = 'metrics', verdict: ProbeVerdict = 'nova') {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const log = makeLog();
  let probes = 0;
  const probe = async () => (probes++, verdict);
  const run = (messages: WAMessage[], type: MessageUpsertType = 'notify', lid: (l: string) => Promise<string | null> = async () => null) =>
    processUpsert(db, client, { type, messages }, lid, log, now, probe);
  const recorded = async () => (await db.select().from(conversationMessages).orderBy(conversationMessages.id)).map((r) => `${r.sender}:${r.waId}`);
  return { db, client, log, run, recorded, probes: () => probes };
}

test('MSG-01 AC03: grupo, status, transmissão e newsletter ficam de fora, do cliente e da loja', async () => {
  const s = await setup();
  const jids = ['120363000000000000@g.us', 'status@broadcast', '12345@newsletter', '5511900000000-1600000000@g.us'];
  const messages = jids.flatMap((jid, i) => [msg({ jid, id: `IN${i}` }), msg({ jid, id: `OUT${i}`, fromMe: true })]);
  await s.run(messages);
  assert.deepEqual(await s.recorded(), []);
  assert.deepEqual(await s.db.select().from(conversations), []);
});

test('MSG-01 AC04: mensagem do cliente sem ref de conversa antiga não é registrada', async () => {
  const s = await setup();
  await s.db.insert(knownChats).values({ clientId: s.client.id, phone: `+${PHONE}`, source: 'historico', createdAt: now });
  await s.run([msg({ id: 'O1', text: 'quanto custa?' })]);
  assert.deepEqual(await s.recorded(), []);
  assert.deepEqual(await s.db.select().from(contacts), [], 'e continua sem virar contato, como antes');
});

test('MSG-01 AC05: mensagem do cliente com ref é registrada mesmo de chat antigo', async () => {
  const s = await setup();
  await s.db.insert(knownChats).values({ clientId: s.client.id, phone: `+${PHONE}`, source: 'historico', createdAt: now });
  await s.run([msg({ id: 'R1', text: 'Olá! (ref. AB2CD)' })]);
  assert.deepEqual(await s.recorded(), ['cliente:R1']);
  assert.equal((await s.db.select().from(contacts)).length, 1);
});

test('MSG-01 AC06: mensagem da loja para número de chat antigo e sem contato não é registrada', async () => {
  const s = await setup();
  await s.db.insert(knownChats).values({ clientId: s.client.id, phone: `+${PHONE}`, source: 'consulta', createdAt: now });
  await s.run([msg({ id: 'L1', fromMe: true, text: 'bom dia, segue o orçamento' })]);
  assert.deepEqual(await s.recorded(), []);
  const asked = await setup('metrics', 'antiga');
  await asked.run([msg({ id: 'L2', fromMe: true })]);
  assert.deepEqual(await asked.recorded(), [], 'o celular diz que o chat é antigo');
  assert.equal(asked.probes(), 1);
  const silent = await setup('metrics', 'sem_resposta');
  await silent.run([msg({ id: 'L3', fromMe: true })]);
  assert.deepEqual(await silent.recorded(), [], 'celular sem resposta: na dúvida, é antigo');
});

test('MSG-01 AC07: a loja chama número novo e sem histórico: abre a conversa sem contato, e a resposta vira contato', async () => {
  const s = await setup();
  await s.run([msg({ id: 'N1', fromMe: true, text: 'Olá, tudo bem? Passou aqui na loja', ts: now - 5 * 60_000 })]);
  assert.deepEqual(await s.recorded(), ['loja:N1']);
  assert.deepEqual(await s.db.select().from(contacts), [], 'a mensagem da loja não cria contato');
  const conv = (await s.db.select().from(conversations))[0]!;
  assert.equal(conv.startedBy, 'loja');
  assert.equal(conv.firstClientAt, null);
  // a próxima mensagem da loja não pergunta de novo ao celular
  await s.run([msg({ id: 'N2', fromMe: true, ts: now - 4 * 60_000 })]);
  assert.equal(s.probes(), 1);
  // o cliente responde sem ref: a conversa começou com o TraceLead, então não é chat antigo e vira contato
  await s.run([msg({ id: 'N3', text: 'oi! quero ver o modelo', ts: now - 60_000 })]);
  assert.deepEqual(await s.recorded(), ['loja:N1', 'loja:N2', 'cliente:N3']);
  assert.equal((await s.db.select().from(contacts)).length, 1);
});

test('MSG-01 AC09: mensagem antiga demais não é registrada, nem do cliente nem da loja', async () => {
  const s = await setup();
  await s.run([msg({ id: 'A1', ts: now - 8 * DAY }), msg({ id: 'A2', ts: now - 8 * DAY, fromMe: true })], 'notify');
  await s.run([msg({ id: 'A3', ts: now - 2 * DAY }), msg({ id: 'A4', ts: now - 2 * DAY, fromMe: true })], 'append');
  assert.deepEqual(await s.recorded(), []);
  await s.run([msg({ id: 'A5', ts: now - 6 * DAY })], 'notify');
  assert.deepEqual(await s.recorded(), ['cliente:A5'], 'dentro de 7 dias em notify vale');
});

test('MSG-01 AC10: mensagem da loja num contato já marcado não é gravada nem muda contato, vendas ou exportação', async () => {
  const s = await setup();
  const [contact] = await s.db
    .insert(contacts)
    .values({ clientId: s.client.id, phone: `+${PHONE}`, name: 'Maria', firstMessageAt: now - DAY, lastMessageAt: now - 3600_000, origem: 'anuncio', status: 'vendeu', statusAt: now - 1000 })
    .returning();
  await s.db.insert(sales).values({ clientId: s.client.id, contactId: contact!.id, valorCentavos: 15000, soldAt: now - 1000, createdAt: now - 1000, updatedAt: now - 1000 });
  await s.db.insert(exportsTable).values({ clientId: s.client.id, tipo: 'venda', referenciaId: 1, arquivo: 'a.csv', gclid: 'G', conversaoEm: now, exportadoEm: now });
  const before = {
    contacts: await s.db.select().from(contacts),
    sales: await s.db.select().from(sales),
    exports: await s.db.select().from(exportsTable),
  };
  await s.run([msg({ id: 'S1', fromMe: true, text: 'obrigado pela compra!' }), msg({ id: 'S2', fromMe: true, text: 'qualquer coisa chama' })]);
  assert.deepEqual(await s.recorded(), [], 'contato marcado "vendeu" não é mais acompanhado');
  assert.equal(s.probes(), 0);
  assert.deepEqual(await s.db.select().from(contacts), before.contacts);
  assert.deepEqual(await s.db.select().from(sales), before.sales);
  assert.deepEqual(await s.db.select().from(exportsTable), before.exports);
});

test('MSG-01 AC11: mensagem sem telefone resolvido não é registrada e o log traz lid-sem-telefone', async () => {
  const s = await setup();
  const lid = '99887766@lid';
  await s.run([msg({ jid: lid, id: 'P1' }), msg({ jid: lid, id: 'P2', fromMe: true })]);
  assert.deepEqual(await s.recorded(), []);
  assert.equal(s.log.warns.filter((w) => w.obj.reason === 'lid-sem-telefone').length, 2);
  // com o mapa de LID, o telefone resolve e a mensagem da loja é registrada
  await s.run([msg({ jid: lid, id: 'P3', fromMe: true, ts: now })], 'notify', async () => `${PHONE}@s.whatsapp.net`);
  assert.deepEqual(await s.recorded(), ['loja:P3']);
});

test('registro ligado ao recebimento: loja desligada não registra e continua criando contato como antes', async () => {
  const s = await setup('off');
  await s.run([msg({ id: 'Z1' }), msg({ id: 'Z2', fromMe: true })]);
  assert.deepEqual(await s.recorded(), []);
  assert.equal((await s.db.select().from(contacts)).length, 1);
  assert.equal(s.probes(), 1, 'a sonda do cliente sem ref continua como antes');
});

test('registro ligado ao recebimento: falha ao registrar não impede o contato', async () => {
  const s = await setup();
  s.db.$client.exec('DROP TABLE conversation_messages');
  const logged: unknown[] = [];
  const log = { ...s.log, error: (o: object) => void logged.push(o) };
  const n = await processUpsert(s.db, s.client, { type: 'notify', messages: [msg({ id: 'W1' })] }, async () => null, log, now, async () => 'nova');
  assert.equal(n, 1);
  assert.equal((await s.db.select().from(contacts)).length, 1);
  assert.equal(logged.length, 1);
});
