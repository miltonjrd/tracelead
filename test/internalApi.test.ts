import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { buildInternalApi, startInternalApi } from '../src/internalApi.js';
import { setup } from './helpers.js';

const TOKEN = 'segredo-interno';
const auth = { authorization: `Bearer ${TOKEN}` };

async function internal(env: Record<string, string> = {}) {
  const ctx = await setup({ env });
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
  const api = buildInternalApi({ token: TOKEN, db: ctx.db, sessions: ctx.sessions });
  const call = (method: 'GET' | 'POST', path = '', headers: Record<string, string> = auth, id = ctx.client.id) =>
    api.inject({ method, url: `/internal/whatsapp/${id}${path}`, headers });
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
