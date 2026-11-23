import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { decryptText } from '../src/lib/crypto.js';
import { clients, conversationMessages, type ConversationMode } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { openContentStore, UNREADABLE, type ContentStore } from '../src/services/conversations/contentStore.js';
import { recordMessage, type RecordContext } from '../src/services/conversations/recorder.js';

const PHONE = '5511988887777';
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const notOld: RecordContext = { fromMe: false, hasRef: false, oldChat: async () => false };
const fromStore: RecordContext = { ...notOld, fromMe: true };

function wa(id: string, atMs: number, message: object): WAMessage {
  return { key: { remoteJid: `${PHONE}@s.whatsapp.net`, id }, messageTimestamp: Math.floor(atMs / 1000), message } as WAMessage;
}

async function setup(opts: { mode?: ConversationMode; downloadAudio?: (m: WAMessage) => Promise<Buffer>; audioTimeoutMs?: number; store?: ContentStore | null } = {}) {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: opts.mode ?? 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-rec-'));
  const key = randomBytes(32);
  const storeOpts = { dbPath: join(dir, 'conversations.db'), audioDir: join(dir, 'audio'), key };
  const store = opts.store === undefined ? openContentStore(storeOpts) : opts.store;
  const logs: unknown[] = [];
  const capture = (obj: object, msg: string) => void logs.push({ obj, msg });
  const log = { info: capture, warn: capture, error: capture };
  const deps = { db, log, content: { store, downloadAudio: opts.downloadAudio, audioTimeoutMs: opts.audioTimeoutMs } };
  const states = async () => (await db.select().from(conversationMessages).orderBy(conversationMessages.id)).map((r) => [r.waId, r.content]);
  return { db, client, dir, storeOpts, store, deps, logs, states, key };
}

const allBytes = (dir: string): Buffer => {
  const walk = (d: string): Buffer[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [readFileSync(join(d, e.name))]));
  return Buffer.concat(walk(dir));
};

test('ARQ-01 AC03: loja em Conteúdo guarda o texto cifrado em arquivo SQLite separado do banco principal', async () => {
  const { db, client, dir, store, deps, states, key } = await setup();
  const r = await recordMessage(deps, client, wa('T1', T0, { conversation: 'Preciso de um orçamento reconhecivel' }), PHONE, notOld);
  assert.equal(r.status, 'registrada');
  if (r.status !== 'registrada') return;
  assert.equal(store!.getText(r.messageId), 'Preciso de um orçamento reconhecivel');
  assert.deepEqual(await states(), [['T1', 'guardado']]);
  store!.close();
  assert.ok(existsSync(join(dir, 'conversations.db')));
  assert.equal(allBytes(dir).includes(Buffer.from('reconhecivel')), false, 'o arquivo não tem o texto em claro');
  // o que está no arquivo é o formato AES-256-GCM: versão, IV de 12 bytes, tag de 16 e o texto cifrado do mesmo tamanho
  const raw = new Database(join(dir, 'conversations.db'), { readonly: true });
  const body = (raw.prepare('select body from message_contents where message_id = ?').get(r.messageId) as { body: Buffer }).body;
  raw.close();
  assert.equal(body[0], 1);
  assert.equal(body.length, 1 + 12 + 16 + Buffer.byteLength('Preciso de um orçamento reconhecivel'));
  assert.equal(decryptText(key, body), 'Preciso de um orçamento reconhecivel');
  assert.equal(decryptText(randomBytes(32), body), null, 'outra chave não abre');
  const main = db.$client as Database.Database;
  const dump = JSON.stringify(main.prepare('select * from conversation_messages').all());
  assert.equal(dump.includes('reconhecivel'), false, 'o banco principal não tem o texto');
});

test('ARQ-01 AC04: áudio e nota de voz viram arquivo cifrado em audio/, fora do SQLite', async () => {
  const bytes = Buffer.concat([Buffer.from('OggS-som-reconhecivel'), randomBytes(2000)]);
  const { client, dir, storeOpts, store, deps, states } = await setup({ downloadAudio: async () => bytes });
  const voice = await recordMessage(deps, client, wa('V1', T0, { audioMessage: { ptt: true, seconds: 9 } }), PHONE, notOld);
  const plain = await recordMessage(deps, client, wa('V2', T0 + 1000, { audioMessage: { ptt: false, seconds: 30 } }), PHONE, fromStore);
  assert.ok(voice.status === 'registrada' && plain.status === 'registrada');
  if (voice.status !== 'registrada' || plain.status !== 'registrada') return;
  assert.deepEqual(store!.getAudio(client.id, voice.messageId), bytes);
  assert.deepEqual(store!.getAudio(client.id, plain.messageId), bytes);
  assert.deepEqual(await states(), [['V1', 'guardado'], ['V2', 'guardado']]);
  assert.deepEqual(readdirSync(join(storeOpts.audioDir, String(client.id))).sort(), [`${voice.messageId}.enc`, `${plain.messageId}.enc`].sort());
  store!.close();
  assert.equal(allBytes(dir).includes(Buffer.from('som-reconhecivel')), false);
});

test('ARQ-01 AC05: download que falha ou passa do limite marca indisponível e a conversa segue', async () => {
  let n = 0;
  const { client, store, deps, states } = await setup({
    audioTimeoutMs: 30,
    downloadAudio: async () => {
      n++;
      if (n === 1) throw new Error('mídia expirou');
      if (n === 2) return new Promise<Buffer>(() => {}); // nunca responde
      return Buffer.from('ok');
    },
  });
  const a = await recordMessage(deps, client, wa('F1', T0, { audioMessage: { seconds: 5 } }), PHONE, notOld);
  const b = await recordMessage(deps, client, wa('F2', T0 + 1000, { audioMessage: { seconds: 5 } }), PHONE, notOld);
  const c = await recordMessage(deps, client, wa('F3', T0 + 2000, { audioMessage: { seconds: 5 } }), PHONE, notOld);
  const next = await recordMessage(deps, client, wa('F4', T0 + 3000, { conversation: 'e aí?' }), PHONE, notOld);
  assert.deepEqual(await states(), [['F1', 'indisponivel'], ['F2', 'indisponivel'], ['F3', 'guardado'], ['F4', 'guardado']]);
  assert.ok(c.status === 'registrada' && next.status === 'registrada');
  if (a.status === 'registrada') assert.equal(store!.getAudio(client.id, a.messageId), null, 'nada sobra do que falhou');
  if (b.status === 'registrada') assert.equal(store!.getAudio(client.id, b.messageId), null);
});

test('ARQ-01 AC06: imagem, vídeo, documento e figurinha guardam só o tipo e a legenda', async () => {
  let downloads = 0;
  const { client, store, deps, states } = await setup({ downloadAudio: async () => (downloads++, Buffer.from('x')) });
  const img = await recordMessage(deps, client, wa('I1', T0, { imageMessage: {} }), PHONE, notOld);
  const cap = await recordMessage(deps, client, wa('I2', T0 + 1, { imageMessage: { caption: 'o modelo azul' } }), PHONE, notOld);
  await recordMessage(deps, client, wa('I3', T0 + 2, { videoMessage: {} }), PHONE, notOld);
  const doc = await recordMessage(deps, client, wa('I4', T0 + 3, { documentMessage: { caption: 'orçamento 12', fileName: 'o.pdf' } }), PHONE, fromStore);
  await recordMessage(deps, client, wa('I5', T0 + 4, { stickerMessage: {} }), PHONE, notOld);
  assert.deepEqual(await states(), [['I1', 'nenhum'], ['I2', 'guardado'], ['I3', 'nenhum'], ['I4', 'guardado'], ['I5', 'nenhum']]);
  assert.equal(downloads, 0, 'só áudio é baixado');
  if (img.status === 'registrada') assert.equal(store!.getText(img.messageId), null);
  if (cap.status === 'registrada') assert.equal(store!.getText(cap.messageId), 'o modelo azul');
  if (doc.status === 'registrada') assert.equal(store!.getText(doc.messageId), 'orçamento 12');
});

test('EDGE-02: disco que não grava ou chave ausente marcam indisponível sem derrubar o lote', async () => {
  const broken = { putText: () => { throw new Error('ENOSPC'); }, putAudio: () => { throw new Error('ENOSPC'); }, deleteMessages: () => { throw new Error('ENOSPC'); } } as unknown as ContentStore;
  const a = await setup({ store: broken, downloadAudio: async () => Buffer.from('x') });
  await recordMessage(a.deps, a.client, wa('D1', T0, { conversation: 'oi' }), PHONE, notOld);
  await recordMessage(a.deps, a.client, wa('D2', T0 + 1, { audioMessage: { seconds: 3 } }), PHONE, notOld);
  const after = await recordMessage(a.deps, a.client, wa('D3', T0 + 2, { imageMessage: {} }), PHONE, notOld);
  assert.deepEqual(await a.states(), [['D1', 'indisponivel'], ['D2', 'indisponivel'], ['D3', 'nenhum']]);
  assert.equal(after.status, 'registrada');

  const noKey = await setup({ store: null });
  await recordMessage(noKey.deps, noKey.client, wa('K1', T0, { conversation: 'oi' }), PHONE, notOld);
  assert.deepEqual(await noKey.states(), [['K1', 'indisponivel']]);
});

test('EDGE-03: conteúdo adulterado no armazém volta ilegível, sem lançar', async () => {
  const { client, storeOpts, store, deps } = await setup();
  const r = await recordMessage(deps, client, wa('X1', T0, { conversation: 'texto original' }), PHONE, notOld);
  if (r.status !== 'registrada') return assert.fail('devia registrar');
  store!.close();
  const raw = new Database(storeOpts.dbPath);
  raw.prepare('update message_contents set body = ? where message_id = ?').run(Buffer.from('lixo que não é nosso'), r.messageId);
  raw.close();
  const reopened = openContentStore(storeOpts);
  assert.equal(reopened.getText(r.messageId), UNREADABLE);
});

test('EDGE-04: trocar a CONVERSATION_KEY deixa o conteúdo guardado ilegível', async () => {
  const { client, storeOpts, store, deps } = await setup({ downloadAudio: async () => Buffer.from('som') });
  const t = await recordMessage(deps, client, wa('Y1', T0, { conversation: 'antes da troca' }), PHONE, notOld);
  const a = await recordMessage(deps, client, wa('Y2', T0 + 1, { audioMessage: { seconds: 2 } }), PHONE, notOld);
  if (t.status !== 'registrada' || a.status !== 'registrada') return assert.fail('devia registrar');
  store!.close();
  const otherKey = openContentStore({ ...storeOpts, key: randomBytes(32) });
  assert.equal(otherKey.getText(t.messageId), UNREADABLE);
  assert.equal(otherKey.getAudio(client.id, a.messageId), UNREADABLE);
  // e o .env.example avisa disso (EDGE-04): trocar a chave deixa o conteúdo ilegível até a retenção apagá-lo
  const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(env, /CONVERSATION_KEY=/);
  assert.match(env, /trocar a chave, o conteúdo guardado com a antiga fica\n# ilegível até a retenção de 60 dias apagá-lo/);
});

test('registro de conteúdo: loja em Só horários e deps sem conteúdo não guardam nada', async () => {
  const metrics = await setup({ mode: 'metrics' });
  await recordMessage(metrics.deps, metrics.client, wa('M1', T0, { conversation: 'oi' }), PHONE, notOld);
  assert.deepEqual(await metrics.states(), [['M1', 'nenhum']]);
  const wired = await setup();
  await recordMessage({ db: wired.db, log: wired.deps.log }, wired.client, wa('M2', T0, { conversation: 'oi' }), PHONE, notOld);
  assert.deepEqual(await wired.states(), [['M2', 'nenhum']], 'sem deps.content nada é guardado');
});

test('registro de conteúdo: o texto e o áudio nunca vão para o log', async () => {
  const { client, deps, logs } = await setup({
    audioTimeoutMs: 20,
    downloadAudio: async () => {
      throw new Error('falhou');
    },
  });
  await recordMessage(deps, client, wa('L1', T0, { conversation: 'segredo-do-cliente-123' }), PHONE, notOld);
  await recordMessage(deps, client, wa('L2', T0 + 1, { audioMessage: { seconds: 4 } }), PHONE, notOld);
  assert.equal(JSON.stringify(logs).includes('segredo-do-cliente-123'), false);
});
