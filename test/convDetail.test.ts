import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, funnelStages, sales } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { MESSAGES_PER_PAGE, conversationAudio, conversationDetail } from '../src/services/conversationView.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { clearConversation } from '../src/services/conversations/lifecycle.js';
import { applyMessageUpdate, recordMessage } from '../src/services/conversations/recorder.js';
import { WAMessageStubType } from 'baileys';

const PHONE = '5511988887777';
const NOW = Date.UTC(2026, 10, 23, 15, 0, 0);
const ctx = { fromMe: false, hasRef: false, oldChat: async () => false };

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-det-'));
  const storeOpts = { dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) };
  const store = openContentStore(storeOpts);
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som-aberto') } };
  let n = 0;
  const send = async (message: object, opts: { fromMe?: boolean; at?: number } = {}) => {
    n++;
    const m = { key: { remoteJid: `${PHONE}@s.whatsapp.net`, id: `M${n}` }, messageTimestamp: Math.floor((opts.at ?? NOW + n * 1000) / 1000), message } as WAMessage;
    const r = await recordMessage(deps, client, m, PHONE, { ...ctx, fromMe: Boolean(opts.fromMe) });
    assert.equal(r.status, 'registrada');
    return r.status === 'registrada' ? r.messageId : 0;
  };
  const conv = async () => (await db.select().from(conversations))[0]!;
  const detail = async (page = 1) => conversationDetail(db, store, client, (await conv()).id, page);
  return { db, client, store, storeOpts, deps, send, conv, detail };
}

test('conversationDetail: as mensagens vêm em ordem de horário, com remetente, horário, texto, áudio ou marcador', async () => {
  const s = await setup();
  await s.send({ conversation: 'primeira' }, { at: NOW + 3000 });
  await s.send({ audioMessage: { seconds: 7 } }, { fromMe: true, at: NOW + 1000 });
  await s.send({ imageMessage: { caption: 'o modelo azul' } }, { at: NOW + 2000 });
  await s.send({ stickerMessage: {} }, { fromMe: true, at: NOW + 4000 });
  const d = (await s.detail())!;
  assert.deepEqual(d.messages.map((m) => [m.sender, m.sentAt, m.body.type]), [
    ['loja', NOW + 1000, 'audio'],
    ['cliente', NOW + 2000, 'marcador'],
    ['cliente', NOW + 3000, 'texto'],
    ['loja', NOW + 4000, 'marcador'],
  ]);
  assert.deepEqual(d.messages[0]!.body, { type: 'audio', seconds: 7, playable: true });
  assert.deepEqual(d.messages[1]!.body, { type: 'marcador', kind: 'imagem', caption: 'o modelo azul' });
  assert.deepEqual(d.messages[2]!.body, { type: 'texto', text: 'primeira' });
  assert.deepEqual(d.messages[3]!.body, { type: 'marcador', kind: 'figurinha', caption: null });
  assert.equal(d.total, 4);
  assert.equal(await conversationDetail(s.db, s.store, s.client, 9999), null);
});

test('LER-01 AC06: com contato traz origem, campanha, etapa, status e valor da venda', async () => {
  const s = await setup();
  await s.send({ conversation: 'oi' });
  assert.equal((await s.detail())!.contact, null, 'sem contato fica nulo');
  const [stage] = await s.db.insert(funnelStages).values({ clientId: s.client.id, name: 'Orçamento', position: 1, createdAt: NOW }).returning();
  const [c] = await s.db.insert(contacts).values({ clientId: s.client.id, phone: `+${PHONE}`, name: 'Maria', firstMessageAt: NOW, lastMessageAt: NOW, origem: 'anuncio', campanha: 'Verão', status: 'vendeu', statusAt: NOW, stageId: stage!.id }).returning();
  await s.db.insert(sales).values({ clientId: s.client.id, contactId: c!.id, valorCentavos: 15990, soldAt: NOW, createdAt: NOW, updatedAt: NOW });
  const d = (await s.detail())!;
  assert.deepEqual(d.contact, { name: 'Maria', origem: 'anuncio', campanha: 'Verão', stage: 'Orçamento', status: 'vendeu', saleCents: 15990 });
  // conversa de outra loja não abre
  const other = await createClient(s.db, { name: 'Outra' });
  const otherClient = (await s.db.query.clients.findFirst({ where: eq(clients.id, other.id) }))!;
  assert.equal(await conversationDetail(s.db, s.store, otherClient, d.id), null);
});

test('LER-01 AC07: conteúdo apagado mostra horários e remetentes com o aviso', async () => {
  const s = await setup();
  await s.send({ conversation: 'vai sumir' });
  await s.send({ audioMessage: { seconds: 3 } }, { fromMe: true });
  assert.equal((await s.detail())!.contentCleared, false);
  await clearConversation({ db: s.db, store: s.store }, s.client.id, `+${PHONE}`);
  const d = (await s.detail())!;
  assert.equal(d.contentCleared, true);
  assert.deepEqual(d.messages.map((m) => [m.sender, m.body.type]), [['cliente', 'apagado'], ['loja', 'apagado']]);
  assert.ok(d.messages.every((m) => m.sentAt > 0));
  // apagar para todos não conta como apagado: mostra o marcador do remetente
  const s2 = await setup();
  await s2.send({ conversation: 'errei' });
  await applyMessageUpdate(s2.deps, s2.client, { key: { id: 'M1' }, update: { messageStubType: WAMessageStubType.REVOKE } });
  assert.deepEqual((await s2.detail())!.messages[0]!.body, { type: 'revogado', text: '[apagada pelo remetente]' });
});

test('EDGE-05: conversa de milhares de mensagens mostra as mais recentes primeiro, 200 por página', async () => {
  const s = await setup();
  const [conv] = await s.db.insert(conversations).values({ clientId: s.client.id, phone: '+5511900009999', startedBy: 'cliente', startedAt: NOW, firstClientAt: NOW, lastMessageAt: NOW + 449 * 1000, lastSender: 'cliente' }).returning();
  for (let i = 0; i < 450; i++) await s.db.insert(conversationMessages).values({ conversationId: conv!.id, clientId: s.client.id, waId: `B${i}`, sender: 'cliente', sentAt: NOW + i * 1000, kind: 'texto' });
  const first = (await conversationDetail(s.db, s.store, s.client, conv!.id, 1))!;
  assert.equal(MESSAGES_PER_PAGE, 200);
  assert.deepEqual([first.total, first.pages, first.page, first.messages.length], [450, 3, 1, 200]);
  assert.equal(first.messages[0]!.sentAt, NOW + 250 * 1000, 'a página 1 começa 200 mensagens antes da última');
  assert.equal(first.messages[199]!.sentAt, NOW + 449 * 1000, 'e termina na mais recente, em ordem de horário');
  const third = (await conversationDetail(s.db, s.store, s.client, conv!.id, 3))!;
  assert.deepEqual([third.messages.length, third.messages[0]!.sentAt], [50, NOW]);
  assert.equal((await conversationDetail(s.db, s.store, s.client, conv!.id, 99))!.page, 3, 'além do fim volta para a última');
  assert.equal((await conversationDetail(s.db, s.store, s.client, conv!.id, -1))!.page, 1);
});

test('EDGE-03/LER-01: conteúdo que não decifra vira "ilegível" naquela mensagem e as outras seguem', async () => {
  const s = await setup();
  await s.send({ conversation: 'texto bom' });
  await s.send({ conversation: 'texto da chave velha' });
  await s.send({ audioMessage: { seconds: 2 } });
  s.store.close();
  const other = openContentStore({ ...s.storeOpts, key: randomBytes(32) });
  other.putText(s.client.id, 1, 'texto bom'); // reescrito com a chave nova
  const d = (await conversationDetail(s.db, other, s.client, (await s.conv()).id))!;
  assert.deepEqual(d.messages.map((m) => m.body.type), ['texto', 'ilegivel', 'ilegivel']);
  assert.equal(await conversationAudio(s.db, other, s.client, d.id, d.messages[2]!.id), 'ilegivel');
});

test('conversationAudio: devolve o áudio decifrado só da conversa e da loja certas', async () => {
  const s = await setup();
  await s.send({ conversation: 'texto' });
  const audioId = await s.send({ audioMessage: { seconds: 2 } }, { fromMe: true });
  const d = (await s.detail())!;
  const got = await conversationAudio(s.db, s.store, s.client, d.id, audioId);
  assert.ok(got && got !== 'ilegivel');
  if (got && got !== 'ilegivel') assert.deepEqual([got.bytes.toString(), got.mime], ['som-aberto', 'audio/ogg']);
  assert.equal(await conversationAudio(s.db, s.store, s.client, d.id, d.messages[0]!.id), null, 'texto não é áudio');
  assert.equal(await conversationAudio(s.db, s.store, s.client, d.id + 1, audioId), null, 'outra conversa');
  assert.equal(await conversationAudio(s.db, s.store, s.client, d.id, 9999), null);
  assert.equal(await conversationAudio(s.db, null, s.client, d.id, audioId), null, 'sem chave');
  const other = await createClient(s.db, { name: 'Outra' });
  const otherClient = (await s.db.query.clients.findFirst({ where: eq(clients.id, other.id) }))!;
  assert.equal(await conversationAudio(s.db, s.store, otherClient, d.id, audioId), null, 'outra loja');
  await clearConversation({ db: s.db, store: s.store }, s.client.id, `+${PHONE}`);
  assert.equal(await conversationAudio(s.db, s.store, s.client, d.id, audioId), null, 'depois de limpar');
});
