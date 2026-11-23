import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { clients, conversationMessages, conversations, readingNotes } from '../src/db/schema.js';
import { recentRuns, runJob } from '../src/jobs/runs.js';
import { hoursFromColumn } from '../src/lib/businessHours.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { recordMessage } from '../src/services/conversations/recorder.js';
import { form, login, setup } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const DEFAULT_DAYS = { fechado_0: '1', inicio_0: '08:00', fim_0: '18:00' } as Record<string, string>;
for (const i of [1, 2, 3, 4, 5, 6]) Object.assign(DEFAULT_DAYS, { [`inicio_${i}`]: '08:00', [`fim_${i}`]: '18:00' });

async function screen(withKey = true) {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-set-'));
  const audioDir = join(dir, 'audio');
  const contentStore = withKey ? openContentStore({ dbPath: join(dir, 'c.db'), audioDir, key: randomBytes(32) }) : null;
  const ctx = await setup({ contentStore });
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const url = `/admin/c/${ctx.client.id}/sistema`;
  const get = (query = '') => ctx.app.inject({ method: 'GET', url: `${url}${query}`, headers: { cookie: admin } });
  const post = (data: Record<string, string>) => ctx.app.inject({ method: 'POST', url: `${url}/conversas`, ...form(admin, { ...DEFAULT_DAYS, ...data }) });
  const fresh = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  return { ...ctx, contentStore, audioDir, admin, get, post, fresh, url };
}

test('CFG-01 AC01: loja nova mostra o modo "Desligado" na tela de sistema', async () => {
  const s = await screen();
  const res = await s.get();
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /Análise de conversas/);
  assert.match(res.body, /value="off" checked/);
  assert.doesNotMatch(res.body, /value="metrics" checked/);
  assert.match(res.body, /Desligado/);
  assert.match(res.body, /Só horários/);
  assert.match(res.body, /Conteúdo/);
  assert.equal((await s.fresh()).conversationMode, 'off');
});

test('CFG-01 AC02: horário comercial dia a dia, padrão segunda a sábado das 8h às 18h, com "fechado"', async () => {
  const s = await screen();
  const res = await s.get();
  for (const i of [1, 2, 3, 4, 5, 6]) {
    assert.match(res.body, new RegExp(`name="inicio_${i}" value="08:00"`));
    assert.match(res.body, new RegExp(`name="fim_${i}" value="18:00"`));
    assert.doesNotMatch(res.body, new RegExp(`name="fechado_${i}" value="1" checked`));
  }
  assert.match(res.body, /name="fechado_0" value="1" checked/, 'domingo fechado');
  const saved = await s.post({ modo: 'metrics', inicio_1: '09:30', fim_1: '12:00', fechado_6: '1', inicio_0: '10:00', fim_0: '14:00', fechado_0: '' });
  assert.equal(saved.statusCode, 303);
  assert.match(String(saved.headers.location), /ok=conversasSalvas/);
  const hours = hoursFromColumn((await s.fresh()).businessHours);
  assert.deepEqual(hours[1], { start: '09:30', end: '12:00' });
  assert.deepEqual(hours[0], { start: '10:00', end: '14:00' });
  assert.equal(hours[6], null);
  const after = await s.get('?ok=conversasSalvas');
  assert.match(after.body, /name="inicio_1" value="09:30"/);
  assert.match(after.body, /name="fechado_6" value="1" checked/);
  assert.match(after.body, /Análise de conversas salva/);
});

test('CFG-01 AC04: trocar o modo vale para as mensagens seguintes e não apaga o que já foi registrado', async () => {
  const s = await screen();
  await s.post({ modo: 'metrics' });
  const client = await s.fresh();
  const deps = { db: s.db, log: { info() {}, warn() {}, error() {} } };
  const ctx = { fromMe: false, hasRef: false, oldChat: async () => false };
  const msg = (id: string) => ({ key: { remoteJid: '5511988887777@s.whatsapp.net', id }, messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: 'oi' } }) as WAMessage;
  assert.equal((await recordMessage(deps, client, msg('A'), '5511988887777', ctx)).status, 'registrada');
  await s.post({ modo: 'off' });
  const off = await s.fresh();
  assert.equal(off.conversationMode, 'off');
  assert.equal((await recordMessage(deps, off, msg('B'), '5511988887777', ctx)).status, 'ignorada', 'nova mensagem com a loja desligada');
  assert.deepEqual((await s.db.select().from(conversationMessages)).map((m) => m.waId), ['A'], 'o que já estava registrado continua');
  assert.equal((await s.db.select().from(conversations)).length, 1);
});

test('CFG-01 AC05: início depois do fim é recusado com o erro, e nada é salvo', async () => {
  const s = await screen();
  const bad = await s.post({ modo: 'metrics', inicio_2: '18:00', fim_2: '08:00' });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.body, /O início precisa ser antes do fim/);
  assert.match(bad.body, /name="inicio_2" value="18:00"/, 'o que foi digitado volta na tela');
  const client = await s.fresh();
  assert.equal(client.conversationMode, 'off');
  assert.equal(client.businessHours, null);
  assert.equal((await s.post({ modo: 'metrics', inicio_3: '', fim_3: '' })).statusCode, 400, 'horário vazio');
  assert.equal((await s.post({ modo: 'invalido' })).statusCode, 400, 'modo desconhecido');
  assert.equal((await s.fresh()).conversationMode, 'off');
});

test('CFG-01 AC06: a tela mostra a última mensagem registrada, os áudios indisponíveis em 7 dias e a retenção', async () => {
  const s = await screen();
  assert.match((await s.get()).body, /Última mensagem registrada<\/dt><dd>nenhuma ainda/);
  const now = Date.now();
  const [conv] = await s.db.insert(conversations).values({ clientId: s.client.id, phone: '+5511900000001', startedBy: 'cliente', startedAt: now, firstClientAt: now, lastMessageAt: now, lastSender: 'cliente' }).returning();
  const add = (waId: string, kind: 'audio' | 'texto', content: 'indisponivel' | 'guardado', at: number) =>
    s.db.insert(conversationMessages).values({ conversationId: conv!.id, clientId: s.client.id, waId, sender: 'cliente', sentAt: at, kind, content });
  await add('a1', 'audio', 'indisponivel', now - DAY);
  await add('a2', 'audio', 'indisponivel', now - 6 * DAY);
  await add('a3', 'audio', 'indisponivel', now - 8 * DAY);
  await add('a4', 'audio', 'guardado', now - DAY);
  await add('t1', 'texto', 'indisponivel', now - DAY);
  await runJob(s.db, 'retention', null, async () => '2 conversas e 1 áudios apagados');
  assert.equal((await recentRuns(s.db, 'retention', null)).length, 1);
  const body = (await s.get()).body;
  assert.match(body, /Áudios indisponíveis nos últimos 7 dias<\/dt><dd>2</);
  assert.doesNotMatch(body, /Última mensagem registrada<\/dt><dd>nenhuma/);
  assert.match(body, /2 conversas e 1 áudios apagados/);
  assert.match(body, /Roda todo dia às 4h/);
});

test('ARQ-01 AC01: "Conteúdo" exige a marcação de que a loja autorizou, e grava quem marcou e quando', async () => {
  const s = await screen();
  const refused = await s.post({ modo: 'content' });
  assert.equal(refused.statusCode, 400);
  assert.match(refused.body, /Marque que a loja autorizou/);
  assert.equal((await s.fresh()).conversationMode, 'off');
  const before = Date.now();
  const ok = await s.post({ modo: 'content', aceite: '1' });
  assert.equal(ok.statusCode, 303);
  const client = await s.fresh();
  assert.equal(client.conversationMode, 'content');
  assert.equal(client.conversationConsentBy, 'admin');
  assert.ok(client.conversationConsentAt! >= before && client.conversationConsentAt! <= Date.now());
  assert.match((await s.get()).body, /autorizado por <strong>admin<\/strong>/);
});

test('ARQ-01 AC02: sem CONVERSATION_KEY o "Conteúdo" não liga e o aviso aparece', async () => {
  const s = await screen(false);
  const page = await s.get();
  assert.match(page.body, /CONVERSATION_KEY/);
  assert.match(page.body, /value="content"[^>]*disabled/);
  const res = await s.post({ modo: 'content', aceite: '1' });
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /CONVERSATION_KEY/);
  assert.equal((await s.fresh()).conversationMode, 'off');
  assert.equal((await s.post({ modo: 'metrics' })).statusCode, 303, 'Só horários não precisa de chave');
});

test('ARQ-01 AC11: sair de "Conteúdo" pede confirmação e apaga todo o texto e áudio da loja, mantendo horários e fichas', async () => {
  const s = await screen();
  await s.post({ modo: 'content', aceite: '1' });
  const client = await s.fresh();
  const store = s.contentStore!;
  const deps = { db: s.db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som') } };
  const ctx = { fromMe: false, hasRef: false, oldChat: async () => false };
  const send = (id: string, message: object) =>
    recordMessage(deps, client, { key: { remoteJid: '5511988887777@s.whatsapp.net', id }, messageTimestamp: Math.floor(Date.now() / 1000), message } as WAMessage, '5511988887777', ctx);
  const t = await send('T1', { conversation: 'texto guardado' });
  const a = await send('A1', { audioMessage: { seconds: 3 } });
  if (t.status !== 'registrada' || a.status !== 'registrada') return assert.fail('devia registrar');
  const conv = (await s.db.select().from(conversations))[0]!;
  await s.db.insert(readingNotes).values({ conversationId: conv.id, leadQuality: 'bom', observation: 'fica', updatedAt: Date.now() });

  const noConfirm = await s.post({ modo: 'metrics' });
  assert.equal(noConfirm.statusCode, 400);
  assert.match(noConfirm.body, /marque que o texto e os áudios guardados desta loja serão apagados/);
  assert.equal(store.getText(t.messageId), 'texto guardado', 'nada foi apagado sem confirmar');
  assert.equal((await s.fresh()).conversationMode, 'content');

  const done = await s.post({ modo: 'metrics', apagar: '1' });
  assert.equal(done.statusCode, 303);
  assert.match(String(done.headers.location), /ok=conversasApagadas/);
  assert.equal(store.getText(t.messageId), null);
  assert.equal(store.getAudio(client.id, a.messageId), null);
  const clientDir = join(s.audioDir, String(client.id));
  assert.deepEqual(existsSync(clientDir) ? readdirSync(clientDir) : [], []);
  assert.deepEqual((await s.db.select().from(conversationMessages).orderBy(conversationMessages.id)).map((m) => [m.kind, m.content]), [['texto', 'apagado'], ['audio', 'apagado']]);
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
  const after = await s.fresh();
  assert.equal(after.conversationMode, 'metrics');
  assert.equal(after.conversationConsentBy, null, 'um novo aceite será exigido');
  assert.match((await s.get('?ok=conversasApagadas')).body, /Análise de conversas salva\. O texto e os áudios guardados desta loja foram apagados/);
});
