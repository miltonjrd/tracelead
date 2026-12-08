import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db/client.js';
import { createClient } from '../src/services/accounts.js';
import { WhatsAppSessions } from '../src/services/whatsappSessions.js';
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
