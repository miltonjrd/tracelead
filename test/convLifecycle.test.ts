import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import {
  clients,
  contacts,
  conversationBlocks,
  conversationMessages,
  conversations,
  exports as exportsTable,
  readingNoteCriteria,
  readingNoteObjections,
  readingNotes,
  readingOptions,
  sales,
} from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { clearConversation, ignoreContact, isBlocked, wipeClientContent } from '../src/services/conversations/lifecycle.js';
import { recordMessage, type RecordContext } from '../src/services/conversations/recorder.js';
import { purgeStaleContacts } from '../src/services/purgeStale.js';

const PHONE = '5511988887777';
const PLUS = `+${PHONE}`;
const NOW = Date.now();
const notOld: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => false };
const fromStore: RecordContext = { ...notOld, fromMe: true };

function wa(id: string, at: number, message: object, phone = PHONE): WAMessage {
  return { key: { remoteJid: `${phone}@s.whatsapp.net`, id }, messageTimestamp: Math.floor(at / 1000), message } as WAMessage;
}

async function setup(downloadAudio?: (m: WAMessage) => Promise<Buffer>) {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-life-'));
  const audioDir = join(dir, 'audio');
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir, key: randomBytes(32) });
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: downloadAudio ?? (async () => Buffer.from('som')) } };
  const life = { db, store };
  const rec = (id: string, at: number, message: object, ctx: RecordContext = notOld, phone = PHONE) => recordMessage(deps, client, wa(id, at, message, phone), phone, ctx);
  /** A chat with text, audio and a reading note, like one the admin has just read. */
  const seed = async () => {
    const t = await rec('T1', NOW - 5000, { conversation: 'preciso de orçamento' });
    const a = await rec('A1', NOW - 4000, { audioMessage: { seconds: 5 } }, fromStore);
    const img = await rec('I1', NOW - 3000, { imageMessage: {} });
    assert.ok(t.status === 'registrada' && a.status === 'registrada' && img.status === 'registrada');
    const conv = (await db.select().from(conversations))[0]!;
    const [motivo] = await db.select().from(readingOptions).where(eq(readingOptions.kind, 'motivo')).limit(1);
    const [crit] = await db.select().from(readingOptions).where(eq(readingOptions.kind, 'criterio')).limit(1);
    const [obj] = await db.select().from(readingOptions).where(eq(readingOptions.kind, 'objecao')).limit(1);
    await db.insert(readingNotes).values({ conversationId: conv.id, leadQuality: 'bom', lossReasonId: motivo!.id, observation: 'nota', updatedAt: NOW });
    await db.insert(readingNoteObjections).values({ conversationId: conv.id, optionId: obj!.id });
    await db.insert(readingNoteCriteria).values({ conversationId: conv.id, optionId: crit!.id, rating: 'fez' });
    return { conv, textId: t.status === 'registrada' ? t.messageId : 0, audioId: a.status === 'registrada' ? a.messageId : 0 };
  };
  return { db, client, store, audioDir, life, rec, seed };
}

const contents = async (db: ReturnType<typeof openDb>) => (await db.select().from(conversationMessages).orderBy(conversationMessages.id)).map((r) => [r.waId, r.content]);

test('ENC-01 AC01: limpar apaga texto e áudio, mantém horários e ficha, e bloqueia o número', async () => {
  const s = await setup();
  const { conv, textId, audioId } = await s.seed();
  const removed = await clearConversation(s.life, s.client.id, PLUS);
  assert.deepEqual(removed, { rows: 2, audios: 1 });
  assert.equal(s.store.getText(textId), null);
  assert.equal(s.store.getAudio(s.client.id, audioId), null);
  assert.equal(existsSync(join(s.audioDir, String(s.client.id), `${audioId}.enc`)), false);
  assert.deepEqual(await contents(s.db), [['T1', 'apagado'], ['A1', 'apagado'], ['I1', 'nenhum']]);
  const msgs = await s.db.select().from(conversationMessages).orderBy(conversationMessages.id);
  assert.deepEqual(msgs.map((m) => [m.sender, m.kind]), [['cliente', 'texto'], ['loja', 'audio'], ['cliente', 'imagem']], 'horários, remetentes e tipos ficam');
  assert.equal((await s.db.select().from(conversations)).length, 1);
  assert.equal((await s.db.query.readingNotes.findFirst({ where: eq(readingNotes.conversationId, conv.id) }))?.observation, 'nota');
  assert.equal((await s.db.select().from(readingNoteCriteria)).length, 1);
  assert.equal(await isBlocked(s.db, s.client.id, PLUS), true);
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'limpa');
});

test('ENC-01 AC02: ignorar apaga texto, áudio, horários, remetentes e ficha, e bloqueia o número', async () => {
  const s = await setup();
  await s.seed();
  await ignoreContact(s.life, s.client.id, PLUS);
  assert.deepEqual(await s.db.select().from(conversations), []);
  assert.deepEqual(await s.db.select().from(conversationMessages), []);
  assert.deepEqual(await s.db.select().from(readingNotes), []);
  assert.deepEqual(await s.db.select().from(readingNoteObjections), []);
  assert.deepEqual(await s.db.select().from(readingNoteCriteria), []);
  assert.equal(s.store.getText(1), null);
  const audioFolder = join(s.audioDir, String(s.client.id));
  assert.deepEqual(existsSync(audioFolder) ? readdirSync(audioFolder) : [], [], 'nenhum arquivo de áudio sobra');
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'ignorada');
  assert.equal(await isBlocked(s.db, s.client.id, PHONE), true, 'aceita o telefone sem o +');
});

test('ENC-01 AC03: depois de limpar ou ignorar nenhuma mensagem do número é registrada, só as dos outros', async () => {
  for (const act of [clearConversation, ignoreContact]) {
    const s = await setup();
    await s.seed();
    await act(s.life, s.client.id, PLUS);
    const before = (await s.db.select().from(conversationMessages)).length;
    assert.equal((await s.rec('N1', NOW, { conversation: 'oi de novo' })).status, 'ignorada', 'cliente');
    assert.equal((await s.rec('N2', NOW + 1, { audioMessage: { seconds: 2 } }, fromStore)).status, 'ignorada', 'loja');
    assert.equal((await s.db.select().from(conversationMessages)).length, before);
    assert.equal((await s.rec('O1', NOW, { conversation: 'outro cliente' }, notOld, '5511977776666')).status, 'registrada', 'outro número segue');
  }
});

test('ENC-01 AC04: contato, funil, vendas e exportação ficam como estão, e o contato marcado não é mais acompanhado', async () => {
  const s = await setup();
  await s.seed();
  const [contact] = await s.db
    .insert(contacts)
    .values({ clientId: s.client.id, phone: PLUS, name: 'Maria', firstMessageAt: NOW - 9000, lastMessageAt: NOW - 8000, origem: 'anuncio', status: 'vendeu', statusAt: NOW - 7000 })
    .returning();
  await s.db.insert(sales).values({ clientId: s.client.id, contactId: contact!.id, valorCentavos: 9900, soldAt: NOW - 7000, createdAt: NOW - 7000, updatedAt: NOW - 7000 });
  await s.db.insert(exportsTable).values({ clientId: s.client.id, tipo: 'venda', referenciaId: 1, arquivo: 'a.csv', gclid: 'G', conversaoEm: NOW, exportadoEm: NOW });
  const before = { sales: await s.db.select().from(sales), exports: await s.db.select().from(exportsTable) };
  await clearConversation(s.life, s.client.id, PLUS);
  await ignoreContact(s.life, s.client.id, PLUS);
  assert.deepEqual(await s.db.select().from(sales), before.sales);
  assert.deepEqual(await s.db.select().from(exportsTable), before.exports);
  const stored = (await s.db.select().from(contacts))[0]!;
  assert.deepEqual([stored.status, stored.origem, stored.name], ['vendeu', 'anuncio', 'Maria']);
  // contato já marcado: uma mensagem nova não atualiza nem o contato nem a conversa
  const log = { info() {}, warn() {}, error() {} };
  await processUpsert(s.db, s.client, { type: 'notify', messages: [wa('N9', NOW, { conversation: 'voltei' })] }, async () => null, log, NOW, undefined, { store: s.store });
  const after = (await s.db.select().from(contacts))[0]!;
  assert.equal(after.lastMessageAt, NOW - 8000, 'o contato marcado não recebeu a mensagem nova');
  assert.deepEqual(await s.db.select().from(conversationMessages), [], 'e a conversa continua sem registro');
});

test('ENC-01 AC08: mensagem que chega durante a limpeza ou a exclusão é descartada, sem sobrar conteúdo', async () => {
  // O áudio demora a baixar enquanto o gestor limpa ou ignora: nada pode ficar guardado depois.
  for (const act of [clearConversation, ignoreContact]) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const s = await setup(async () => (await gate, Buffer.from('som-tardio')));
    const slow = s.rec('S1', NOW, { audioMessage: { seconds: 9 } });
    await new Promise((r) => setImmediate(r));
    await act(s.life, s.client.id, PLUS);
    release();
    await slow;
    assert.equal(s.store.getAudio(s.client.id, 1), null, 'o áudio que terminou de baixar depois foi descartado');
    assert.equal(existsSync(join(s.audioDir, String(s.client.id), '1.enc')), false);
    const rows = await s.db.select().from(conversationMessages);
    assert.ok(rows.every((r) => r.content === 'apagado' || r.content === 'nenhum'), JSON.stringify(rows));
    assert.equal((await s.rec('S2', NOW + 1, { conversation: 'chegou depois' })).status, 'ignorada');
  }
  // E uma mensagem disputando com a ação, em qualquer ordem, nunca deixa conteúdo.
  const s = await setup();
  await s.seed();
  await Promise.all([ignoreContact(s.life, s.client.id, PLUS), s.rec('R1', NOW + 5, { conversation: 'corrida' }), s.rec('R2', NOW + 6, { conversation: 'corrida 2' })]);
  assert.deepEqual(await s.db.select().from(conversations), [], 'a conversa foi embora ou nem existiu');
  assert.equal(s.store.getText(1), null);
});

test('ENC-01 AC09: repetir a ação não dá erro; limpar vira ignorar, e ignorar não volta a limpar', async () => {
  const s = await setup();
  await s.seed();
  await clearConversation(s.life, s.client.id, PLUS);
  assert.deepEqual(await clearConversation(s.life, s.client.id, PLUS), { rows: 0, audios: 0 });
  assert.equal((await s.db.select().from(conversationBlocks)).length, 1);
  await ignoreContact(s.life, s.client.id, PLUS);
  assert.deepEqual(await s.db.select().from(conversations), []);
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'ignorada');
  await ignoreContact(s.life, s.client.id, PLUS);
  await clearConversation(s.life, s.client.id, PLUS);
  assert.equal((await s.db.select().from(conversationBlocks))[0]!.kind, 'ignorada', 'limpar depois de ignorar não rebaixa');
  // número que nunca teve conversa também pode ser ignorado
  await ignoreContact(s.life, s.client.id, '+5511900001111');
  assert.equal(await isBlocked(s.db, s.client.id, '+5511900001111'), true);
});

test('ENC-01 AC10: o bloqueio sobrevive à exclusão do contato', async () => {
  const s = await setup();
  await s.seed();
  await s.db.insert(contacts).values({ clientId: s.client.id, phone: PLUS, firstMessageAt: NOW - 9000, lastMessageAt: NOW - 8000, origem: 'desconhecida', status: 'aberto', statusAt: NOW - 8000 });
  await clearConversation(s.life, s.client.id, PLUS);
  assert.deepEqual(await purgeStaleContacts(s.db, s.client.id, null, true), { total: 1, matched: 1, deleted: 1 });
  assert.deepEqual(await s.db.select().from(contacts), []);
  assert.equal(await isBlocked(s.db, s.client.id, PLUS), true);
});

test('EDGE-06: contato apagado pela CLI purge-old-contacts mantém mensagens, ficha e conversa', async () => {
  const s = await setup();
  const { conv } = await s.seed();
  await s.db.insert(contacts).values({ clientId: s.client.id, phone: PLUS, firstMessageAt: NOW - 9000, lastMessageAt: NOW - 8000, origem: 'desconhecida', status: 'aberto', statusAt: NOW - 8000 });
  assert.equal((await purgeStaleContacts(s.db, s.client.id, null, true)).deleted, 1);
  assert.equal((await s.db.select().from(conversationMessages)).length, 3);
  assert.equal((await s.db.select().from(conversations)).length, 1);
  assert.ok(await s.db.query.readingNotes.findFirst({ where: eq(readingNotes.conversationId, conv.id) }));
  assert.equal(s.store.getText(1), 'preciso de orçamento');
});

test('apagar o conteúdo de uma loja leva só o texto e o áudio dela e mantém horários e fichas', async () => {
  const s = await setup();
  await s.seed();
  const other = await createClient(s.db, { name: 'Outra' });
  await s.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, other.id));
  const otherClient = (await s.db.query.clients.findFirst({ where: eq(clients.id, other.id) }))!;
  const deps = { db: s.db, log: { info() {}, warn() {}, error() {} }, content: { store: s.store } };
  const o = await recordMessage(deps, otherClient, wa('OT', NOW, { conversation: 'da outra loja' }), PHONE, notOld);
  assert.deepEqual(await wipeClientContent(s.life, s.client.id), { rows: 2, audios: 1 });
  assert.deepEqual(await contents(s.db), [['T1', 'apagado'], ['A1', 'apagado'], ['I1', 'nenhum'], ['OT', 'guardado']]);
  assert.equal(s.store.getText(o.status === 'registrada' ? o.messageId : 0), 'da outra loja');
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
  assert.equal((await s.db.select().from(conversations)).length, 2);
  assert.equal(await isBlocked(s.db, s.client.id, PLUS), false, 'não bloqueia ninguém');
});
