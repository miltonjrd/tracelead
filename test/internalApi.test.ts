import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clicks, clients, contacts, conversationBlocks, conversationMessages, conversations } from '../src/db/schema.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { loadAuthState } from '../src/services/whatsappAuthState.js';
import { buildInternalApi, startInternalApi } from '../src/internalApi.js';
import { setup } from './helpers.js';
import { addLead, MIN } from './alertSeed.js';
import { backupStore, endStoreConversation, ignoreStoreContact, pauseStore, readConversation, resumeStore, saveStoreAnalysis, syncStoreSpend, systemState } from '../web/lib/worker.js';
import { jobRuns } from '../src/db/schema.js';

const TOKEN = 'segredo-interno';
const auth = { authorization: `Bearer ${TOKEN}` };

async function internal(env: Record<string, string> = {}) {
  const ctx = await setup({ env });
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
  const api = buildInternalApi({ token: TOKEN, db: ctx.db, sessions: ctx.sessions });
  const call = (method: 'GET' | 'POST', path = '', headers: Record<string, string> = auth, id = ctx.client.id, payload?: object) =>
    api.inject({ method, url: `/internal/whatsapp/${id}${path}`, headers, ...(payload ? { payload } : {}) });
  return { ...ctx, api, call };
}

test('C21: sem o token correto a API interna responde 401 e não toca nas sessões', async () => {
  const s = await internal();
  for (const headers of [{}, { authorization: 'Bearer errado' }, { authorization: TOKEN }] as Record<string, string>[]) {
    for (const [method, path] of [['GET', ''], ['POST', '/conectar'], ['POST', '/desconectar']] as const) {
      const res = await s.call(method, path, headers);
      assert.equal(res.statusCode, 401);
      assert.deepEqual(res.json(), { error: 'não autorizado' });
    }
  }
  assert.equal(s.fake.socks.length, 0);
  assert.equal(s.sessions.status(s.client.id).state, 'desconectado');

  await s.call('POST', '/conectar');
  const sock = s.fake.last();
  await s.call('POST', '/desconectar', {});
  assert.equal(sock.loggedOut, false);
});

test('C22: sem INTERNAL_API_TOKEN a API interna não abre porta', async () => {
  const s = await setup();
  assert.equal(await startInternalApi({ token: '', port: 0, host: '127.0.0.1', db: s.db, sessions: s.sessions }), null);
  const on = await startInternalApi({ token: TOKEN, port: 0, host: '127.0.0.1', db: s.db, sessions: s.sessions });
  assert.ok(on?.server.listening);
  await on.close();
});

test('API interna devolve estado, QR e último evento, e comanda a conexão', async () => {
  const s = await internal();
  assert.deepEqual((await s.call('GET')).json(), { status: { state: 'desconectado' }, lastEventAt: null });
  assert.deepEqual((await s.call('POST', '/conectar')).json().status, { state: 'conectando' });
  s.fake.last().qr('QR-1');
  const qr = (await s.call('GET')).json();
  assert.deepEqual(qr.status, { state: 'aguardando_qr', qr: 'QR-1' });
  assert.equal(typeof qr.lastEventAt, 'number');
  const sock = s.fake.last();
  assert.deepEqual((await s.call('POST', '/desconectar')).json().status, { state: 'desconectado' });
  assert.equal(sock.loggedOut, true);
});

test('API interna responde 409 no limite, 404 sem cliente e não conecta loja cloud', async () => {
  const s = await internal({ BAILEYS_MAX_SESSIONS: '1' });
  const [other] = await s.db.insert(clients).values({ ...s.client, id: undefined, publicKey: 'outra', whatsappPhoneNumberId: null, whatsappMode: 'baileys' }).returning();
  await s.call('POST', '/conectar');
  const full = await s.call('POST', '/conectar', auth, other!.id);
  assert.equal(full.statusCode, 409);
  assert.deepEqual(full.json(), { error: 'Limite de conexões atingido' });
  assert.equal((await s.call('GET', '', auth, 999)).statusCode, 404);

  await s.call('POST', '/desconectar');
  await s.db.update(clients).set({ whatsappMode: 'cloud' }).where(eq(clients.id, s.client.id));
  const before = s.fake.socks.length;
  assert.equal((await s.call('POST', '/conectar')).statusCode, 200);
  assert.equal(s.fake.socks.length, before);
});

test('telefone válido na API interna abre a sessão e pede o código do número com 55', async () => {
  const s = await internal();
  const res = await s.call('POST', '/conectar', auth, s.client.id, { telefone: '(11) 91234-5678' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().status, { state: 'conectando' });
  s.fake.last().qr('QR-1');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.fake.last().pairingPhones, ['5511912345678']);
});

test('telefone inválido na API interna dá 400 e não abre sessão', async () => {
  const s = await internal();
  for (const telefone of ['123', '', 'abc', 11912345678]) {
    const res = await s.call('POST', '/conectar', auth, s.client.id, { telefone });
    assert.equal(res.statusCode, 400, String(telefone));
  }
  assert.equal(s.fake.socks.length, 0);
  assert.equal(s.sessions.status(s.client.id).state, 'desconectado');
});

test('a API interna entrega o código só à loja dona', async () => {
  const s = await internal();
  const [other] = await s.db.insert(clients).values({ ...s.client, id: undefined, publicKey: 'outra', whatsappPhoneNumberId: null, whatsappMode: 'baileys' }).returning();
  await s.call('POST', '/conectar', auth, s.client.id, { telefone: '11912345678' });
  s.fake.last().qr('QR-1');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual((await s.call('GET')).json().status, { state: 'aguardando_codigo', code: 'ABCD1234' });
  assert.deepEqual((await s.call('GET', '', auth, other!.id)).json().status, { state: 'desconectado' });
  assert.equal((await s.call('GET', '', {})).statusCode, 401);
  assert.doesNotMatch((await s.call('GET', '', { authorization: 'Bearer errado' })).body, /ABCD1234/);
});

/** A store with a saved login and a running API, reached the way the Next app reaches it. */
async function stores() {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-int-'));
  const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const ctx = await internal();
  const auth_ = await loadAuthState(ctx.db, ctx.client.id);
  auth_.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await auth_.saveCreds();
  const api = (await startInternalApi({ token: TOKEN, port: 0, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, contentStore: content, config: ctx.config }))!;
  const target = { url: `http://127.0.0.1:${(api.server.address() as { port: number }).port}`, token: TOKEN };
  return { ...ctx, content, target, close: () => api.close() };
}

test('NAD-02 AC13: pausar fecha a conexão mantendo o login, e retomar reabre só a loja ativa por QR code', async () => {
  const s = await stores();
  try {
    await s.sessions.connect(s.client.id);
    const sock = s.fake.last();
    assert.equal(await pauseStore(s.target, s.client.id), 'ok');
    assert.deepEqual([sock.ended, sock.loggedOut, s.sessions.status(s.client.id).state], [true, false, 'desconectado']);

    for (const set of [{ active: false }, { active: true, whatsappMode: 'cloud' as const }]) {
      await s.db.update(clients).set(set).where(eq(clients.id, s.client.id));
      assert.equal(await resumeStore(s.target, s.client.id), 'ok');
      assert.equal(s.fake.socks.length, 1, JSON.stringify(set));
    }
    await s.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, s.client.id));
    assert.equal(await resumeStore(s.target, s.client.id), 'ok');
    assert.equal(s.fake.socks.length, 2);
    assert.equal(s.sessions.status(s.client.id).state, 'conectando');
  } finally {
    await s.close();
  }
});

test('NAD-02 AC9: ignorar apaga o registrado da conversa e o texto guardado, e bloqueia o número', async () => {
  const s = await stores();
  try {
    const lead = await addLead(s.db, s.client, [['c', Date.now() - MIN]]);
    const [message] = await s.db.select().from(conversationMessages);
    s.content.putText(s.client.id, message!.id, 'quero o preço');
    assert.equal(await ignoreStoreContact(s.target, s.client.id, lead.contactId), 'ok');
    assert.equal(s.content.getText(message!.id), null);
    assert.deepEqual(await s.db.select().from(conversations), []);
    assert.deepEqual((await s.db.select().from(conversationBlocks)).map((b) => [b.phone, b.kind]), [[lead.phone, 'ignorada']]);
    assert.equal((await s.db.select().from(contacts)).length, 1, 'o contato fica');
  } finally {
    await s.close();
  }
});

test('NAD-02 AC17: os comandos da loja recusam token errado, loja e contato inexistentes sem fazer nada, e dizem quando o worker não responde', async () => {
  const s = await stores();
  try {
    await s.sessions.connect(s.client.id);
    const lead = await addLead(s.db, s.client, [['c', Date.now() - MIN]]);
    const [other] = await s.db.insert(clients).values({ ...s.client, id: undefined, publicKey: 'outra', whatsappPhoneNumberId: null }).returning();
    const bad = { ...s.target, token: 'errado' };
    assert.equal(await pauseStore(bad, s.client.id), 'unavailable');
    assert.equal(await resumeStore(bad, s.client.id), 'unavailable');
    assert.equal(await ignoreStoreContact(bad, s.client.id, lead.contactId), 'unavailable');
    assert.equal(await pauseStore(s.target, 999), 'notfound');
    assert.equal(await resumeStore(s.target, 999), 'notfound');
    assert.equal(await ignoreStoreContact(s.target, 999, lead.contactId), 'notfound');
    assert.equal(await ignoreStoreContact(s.target, s.client.id, 999), 'notfound');
    // A contact of another store is no contact of this one.
    assert.equal(await ignoreStoreContact(s.target, other!.id, lead.contactId), 'notfound');
    assert.equal(s.sessions.status(s.client.id).state, 'conectando');
    assert.equal((await s.db.select().from(conversations)).length, 1);
    assert.deepEqual(await s.db.select().from(conversationBlocks), []);
    for (const path of ['pausar', 'retomar', 'ignorar']) {
      const res = await s.api.inject({ method: 'POST', url: `/internal/lojas/${s.client.id}/${path}` });
      assert.equal(res.statusCode, 401, path);
    }
    assert.equal(await pauseStore({ url: 'http://127.0.0.1:1', token: TOKEN }, s.client.id), 'unavailable');
  } finally {
    await s.close();
  }
});

/** A store in "Conteúdo" with one chat whose text is stored, and the API that opens it. */
async function chat() {
  const s = await stores();
  await s.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, s.client.id));
  const lead = await addLead(s.db, s.client, [['c', Date.now() - MIN]]);
  const [message] = await s.db.select().from(conversationMessages);
  await s.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, message!.id));
  s.content.putText(s.client.id, message!.id, 'quero o preço');
  return { ...s, lead, message: message!, api: s.api, base: `${s.target.url}/internal/lojas/${s.client.id}` };
}

test('NAR-01 AC23: a conversa e os demais comandos saem sem cache e só com o token', async () => {
  const s = await chat();
  try {
    const url = `${s.base}/conversas/${s.lead.conversationId}`;
    const ok = await fetch(url, { headers: auth });
    assert.deepEqual([ok.status, ok.headers.get('cache-control')], [200, 'no-store']);
    assert.match(await ok.text(), /quero o preço/);
    for (const [method, path] of [['GET', `conversas/${s.lead.conversationId}`], ['POST', `conversas/${s.lead.conversationId}/limpar`], ['POST', `conversas/${s.lead.conversationId}/ignorar`], ['GET', 'sistema'], ['POST', 'analise'], ['POST', 'backup'], ['POST', 'gasto']]) {
      const res = await fetch(`${s.base}/${path}`, { method, headers: { authorization: 'Bearer errado' } });
      assert.deepEqual([res.status, res.headers.get('cache-control'), await res.json()], [401, 'no-store', { error: 'não autorizado' }], path);
    }
    assert.equal(s.content.getText(s.message.id), 'quero o preço');
    assert.deepEqual(await s.db.select().from(jobRuns), []);
  } finally {
    await s.close();
  }
});

test('NAR-04 AC8: pelo worker a conversa é lida, limpa e ignorada; a de outra loja não existe', async () => {
  const s = await chat();
  try {
    const read = await readConversation(s.target, s.client.id, s.lead.conversationId, null);
    assert.ok(read.kind === 'ok');
    assert.deepEqual(read.body.mensagens.map((m) => m.corpo), [{ tipo: 'texto', texto: 'quero o preço' }]);

    const [other] = await s.db.insert(clients).values({ ...s.client, id: undefined, publicKey: 'outra', whatsappPhoneNumberId: null }).returning();
    assert.equal((await readConversation(s.target, other!.id, s.lead.conversationId, '1')).kind, 'notfound');
    assert.equal((await readConversation(s.target, 999, s.lead.conversationId, null)).kind, 'notfound');
    assert.equal(await endStoreConversation(s.target, other!.id, s.lead.conversationId, 'ignorar'), 'notfound');
    assert.equal(s.content.getText(s.message.id), 'quero o preço');

    assert.equal(await endStoreConversation(s.target, s.client.id, s.lead.conversationId, 'limpar'), 'ok');
    assert.equal(s.content.getText(s.message.id), null);
    assert.equal((await s.db.select().from(conversations)).length, 1);
    assert.equal(await endStoreConversation(s.target, s.client.id, s.lead.conversationId, 'ignorar'), 'ok');
    assert.deepEqual(await s.db.select().from(conversations), []);
    const down = { url: 'http://127.0.0.1:1', token: TOKEN };
    assert.equal((await readConversation(down, s.client.id, 1, null)).kind, 'unavailable');
    assert.equal(await endStoreConversation(down, s.client.id, 1, 'limpar'), 'unavailable');
  } finally {
    await s.close();
  }
});

test('NAR-03 AC5: pelo worker a análise é salva e, saindo de Conteúdo, o texto guardado é apagado', async () => {
  const s = await chat();
  try {
    const week = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`inicio_${i}`, '09:00'], [`fim_${i}`, '17:00']]).flat());
    const refused = await saveStoreAnalysis(s.target, s.client.id, { ...week, modo: 'metrics', prazo: '30' }, 'admin');
    assert.ok(refused.kind === 'ok');
    assert.deepEqual(refused.body.resultado, { ok: false, erro: 'Para sair de “Conteúdo” marque que o texto e os áudios guardados desta loja serão apagados.' });
    assert.equal(s.content.getText(s.message.id), 'quero o preço');

    const saved = await saveStoreAnalysis(s.target, s.client.id, { ...week, modo: 'metrics', apagar: '1', prazo: '30' }, 'admin');
    assert.ok(saved.kind === 'ok' && saved.body.resultado.ok);
    assert.equal(saved.body.resultado.chave, 'conversasApagadas');
    assert.equal(s.content.getText(s.message.id), null);
    assert.equal((await saveStoreAnalysis(s.target, 999, {}, 'admin')).kind, 'notfound');
  } finally {
    await s.close();
  }
});

test('NAR-03 AC11: pelo worker o backup roda e diz que terminou bem, e o estado traz os motivos de saúde', async () => {
  const s = await chat();
  try {
    assert.deepEqual(await backupStore(s.target, s.client.id), { kind: 'ok', body: { ok: true, concluido: true } });
    // No Google Ads credentials: the sync runs and fails, with the reason in its table.
    assert.deepEqual(await syncStoreSpend(s.target, s.client.id), { kind: 'ok', body: { ok: true, concluido: false } });
    assert.deepEqual((await s.db.select().from(jobRuns)).map((r) => [r.job, r.status]), [['backup', 'ok'], ['ad_spend', 'erro']]);

    await s.sessions.connect(s.client.id);
    s.fake.last().open();
    for (let i = 0; i < 5; i++) await s.db.insert(clicks).values({ clientId: s.client.id, ref: `H${i}`, createdAt: Date.now() });
    await s.db.delete(conversations);
    await s.db.delete(contacts);
    const state = await systemState(s.target, s.client.id);
    assert.deepEqual([state!.status.state, state!.health, state!.keyConfigured], ['conectado', ['5 cliques no WhatsApp nas últimas 24 h e nenhuma mensagem recebida.'], true]);
    assert.equal(await systemState({ url: 'http://127.0.0.1:1', token: TOKEN }, s.client.id), null);
  } finally {
    await s.close();
  }
});
