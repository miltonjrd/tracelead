import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { whatsappAuth } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { QR_TIMEOUT_MS, WhatsAppSessions } from '../src/services/whatsappSessions.js';
import { loadAuthState } from '../src/services/whatsappAuthState.js';
import { FakeTimers, fakeFactory, settle, silentLog } from './fakeWhatsApp.js';

const PHONE = '5511912345678';

async function setup() {
  const db = openDb(':memory:');
  const fake = fakeFactory();
  const log = silentLog();
  const timers = new FakeTimers();
  const sessions = new WhatsAppSessions(db, { maxSessions: 5, socketFactory: fake.factory, log, schedule: timers.schedule });
  const client = await createClient(db, { name: 'Loja' });
  return { db, fake, log, timers, sessions, client };
}

test('com número válido a sessão pede o código e passa a aguardando_codigo', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'conectando' });
  s.fake.last().qr('QR-1');
  await settle();
  assert.deepEqual(s.fake.last().pairingPhones, [PHONE]);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'aguardando_codigo', code: 'ABCD1234' });
});

test('em aguardando_codigo o QR não aparece', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  s.fake.last().qr('QR-2');
  await settle();
  const status = s.sessions.status(s.client.id);
  assert.equal(status.state, 'aguardando_codigo');
  assert.doesNotMatch(JSON.stringify(status), /QR-/);
  assert.equal(s.fake.last().pairingPhones.length, 1);
});

test('conectar sem número abre o QR como antes', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id);
  s.fake.last().qr('QR-1');
  await settle();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'aguardando_qr', qr: 'QR-1' });
  assert.deepEqual(s.fake.last().pairingPhones, []);
});

test('dois pedidos seguidos mantêm uma sessão e um código', async () => {
  const s = await setup();
  await Promise.all([s.sessions.connect(s.client.id, { pairPhone: PHONE }), s.sessions.connect(s.client.id, { pairPhone: PHONE })]);
  s.fake.last().qr('QR-1');
  await settle();
  assert.equal(s.fake.socks.length, 1);
  assert.equal(s.fake.last().pairingPhones.length, 1);
  assert.equal(s.sessions.status(s.client.id).state, 'aguardando_codigo');
});

test('sessão ativa ignora novo pedido de código', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  await s.sessions.connect(s.client.id, { pairPhone: '5521987654321' });
  s.fake.last().qr('QR-2');
  await settle();
  assert.equal(s.fake.socks.length, 1);
  assert.deepEqual(s.fake.last().pairingPhones, [PHONE]);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'aguardando_codigo', code: 'ABCD1234' });
});

const authRows = (s: Awaited<ReturnType<typeof setup>>) => s.db.select().from(whatsappAuth).where(eq(whatsappAuth.clientId, s.client.id));

/** The half-made login that `requestPairingCode` leaves in the saved credentials. */
async function saveHalfLogin(s: Awaited<ReturnType<typeof setup>>) {
  const sock = s.fake.last();
  sock.auth.creds.pairingCode = 'ABCD1234';
  sock.emit('creds.update', {});
  await settle();
  assert.equal((await authRows(s)).length > 0, true, 'o login incompleto foi salvo');
}

test('recusa do WhatsApp volta a desconectado com motivo código e sem login salvo', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().pairingFails = true;
  s.fake.last().qr('QR-1');
  await settle();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'desconectado', motivo: 'codigo' });
  assert.equal(s.fake.last().ended, true);
  assert.deepEqual(await authRows(s), []);
  assert.doesNotMatch(JSON.stringify([s.log.errors, s.log.warns, s.log.infos]), new RegExp(PHONE));
});

test('socket fechado antes do código volta a desconectado com motivo código', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().close(428);
  await settle();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'desconectado', motivo: 'codigo' });
  assert.deepEqual(await authRows(s), []);
  assert.equal(s.timers.pending(), 0);
});

test('aos 2 minutos o código expira e o socket fecha', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  await s.timers.advance(QR_TIMEOUT_MS - 1);
  assert.equal(s.sessions.status(s.client.id).state, 'aguardando_codigo');
  await s.timers.advance(1);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'codigo_expirado' });
  assert.equal(s.fake.last().ended, true);
});

test('expirar ou desconectar durante o código apaga o login incompleto', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  await saveHalfLogin(s);
  await s.timers.advance(QR_TIMEOUT_MS);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'codigo_expirado' });
  assert.deepEqual(await authRows(s), []);

  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-2');
  await settle();
  await saveHalfLogin(s);
  await s.sessions.disconnect(s.client.id);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'desconectado' });
  assert.deepEqual(await authRows(s), []);
});

test('depois do código expirado, conectar sem número abre o QR sem login incompleto', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  await saveHalfLogin(s);
  await s.timers.advance(QR_TIMEOUT_MS);
  await s.sessions.connect(s.client.id);
  assert.equal(s.fake.last().auth.creds.pairingCode, undefined);
  s.fake.last().qr('QR-3');
  await settle();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'aguardando_qr', qr: 'QR-3' });
});

test('o código aceito reabre o socket sem tratar o reinício como falha', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  s.fake.last().close(515);
  await settle();
  assert.equal(s.fake.socks.length, 2);
  s.fake.last().open();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'conectado', phone: '+5511999990000' });
});

/** Saved credentials as `requestPairingCode` leaves them; `finished` adds the `account` that only a completed pairing sets. */
async function seedCodeLogin(s: Awaited<ReturnType<typeof setup>>, finished: boolean) {
  const { state, saveCreds } = await loadAuthState(s.db, s.client.id);
  state.creds.pairingCode = 'ABCD1234';
  state.creds.me = { id: `${PHONE}@s.whatsapp.net`, name: finished ? 'Loja' : '~' };
  if (finished) {
    state.creds.registered = true;
    state.creds.account = {} as typeof state.creds.account;
  }
  await saveCreds();
}

test('reinício com login incompleto abre desconectado e apaga as credenciais', async () => {
  const s = await setup();
  await seedCodeLogin(s, false);
  await s.sessions.startAll();
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'desconectado' });
  assert.equal(s.fake.socks.length, 0);
  assert.deepEqual(await authRows(s), []);
});

test('reinício com login concluído pelo código reabre a sessão como antes', async () => {
  const s = await setup();
  await seedCodeLogin(s, true);
  await s.sessions.startAll();
  assert.equal(s.fake.socks.length, 1);
  assert.equal(s.sessions.status(s.client.id).state, 'conectando');
});

test('com o código aceito a sessão fica conectada com o número do WhatsApp', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  s.fake.last().open(`${PHONE}:3@s.whatsapp.net`);
  assert.deepEqual(s.sessions.status(s.client.id), { state: 'conectado', phone: `+${PHONE}` });
  assert.equal(s.timers.pending(), 1, 'só o aviso de mensagens pendentes fica agendado; o prazo do código foi cancelado');
});

test('o log da sessão não guarda o número digitado nem o código', async () => {
  const s = await setup();
  await s.sessions.connect(s.client.id, { pairPhone: PHONE });
  s.fake.last().qr('QR-1');
  await settle();
  s.fake.last().open('5511900001111:3@s.whatsapp.net');
  s.fake.last().close(428);
  await settle();
  const logged = JSON.stringify([s.log.errors, s.log.warns, s.log.infos]);
  assert.doesNotMatch(logged, new RegExp(`${PHONE}|ABCD1234`));
});
