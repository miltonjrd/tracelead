import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { hoursFromColumn } from '../src/lib/businessHours.js';
import { createClient } from '../src/services/accounts.js';
import { overdueLeads } from '../src/services/waits.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { form, login, setup } from './helpers.js';

const OFF_NOTE = 'Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”.';
const CLOUD_NOTE = 'Sem alerta de lead sem resposta no modo Cloud API.';
const DAYS: Record<string, string> = {};
for (const i of [0, 1, 2, 3, 4, 5, 6]) Object.assign(DAYS, { [`inicio_${i}`]: '00:00', [`fim_${i}`]: '23:59' });

async function screen() {
  const ctx = await setup();
  const client = await alertStore(ctx.db, ctx.client);
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const url = `/admin/c/${client.id}/sistema`;
  const get = () => ctx.app.inject({ method: 'GET', url, headers: { cookie: admin } });
  const post = (data: Record<string, string>) => ctx.app.inject({ method: 'POST', url: `${url}/conversas`, ...form(admin, { ...DAYS, modo: 'metrics', ...data }) });
  const fresh = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, client.id) }))!;
  return { ...ctx, client, get, post, fresh };
}

test('ALRT C38: o prazo é 30 para toda loja não alterada', async () => {
  const s = await screen();
  assert.equal((await createClient(s.db, { name: 'Outra' })).alertMinutes, 30);
  assert.match((await s.get()).body, /name="prazo"[^>]*value="30"/);
});

test('ALRT C39: prazo inteiro de 5 a 480 salvo vale na consulta seguinte', async () => {
  const s = await screen();
  const now = Date.now();
  await addLead(s.db, s.client, [['c', now - 20 * MIN]]);
  // 00:00-23:59 leaves one closed minute a day, so the margins here are wider than that.
  assert.equal((await overdueLeads(s.db, await s.fresh(), now)).length, 0);
  assert.equal((await s.post({ prazo: '5' })).statusCode, 303);
  assert.equal((await overdueLeads(s.db, await s.fresh(), now)).length, 1);
  assert.equal((await s.post({ prazo: '480' })).statusCode, 303);
  assert.equal((await s.fresh()).alertMinutes, 480);
  assert.match((await s.get()).body, /name="prazo"[^>]*value="480"/);
});

test('ALRT C40: prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada', async () => {
  const s = await screen();
  const before = await s.fresh();
  for (const prazo of ['4', '481', '30,5', '30.5', '-10', 'abc', '']) {
    const res = await s.post({ prazo, modo: 'off', inicio_1: '09:00' });
    assert.equal(res.statusCode, 400, `prazo "${prazo}"`);
    assert.match(res.body, /O prazo do alerta vai de 5 a 480 minutos\./);
    const after = await s.fresh();
    assert.equal(after.alertMinutes, 30);
    assert.equal(after.conversationMode, 'metrics');
    assert.deepEqual(hoursFromColumn(after.businessHours), hoursFromColumn(before.businessHours));
  }
});

test('ALRT C41: loja Desligado mostra em Sistema que não há alerta e como ligar', async () => {
  const s = await screen();
  assert.ok(!(await s.get()).body.includes(OFF_NOTE));
  await alertStore(s.db, s.client, { conversationMode: 'off' });
  assert.ok((await s.get()).body.includes(OFF_NOTE));
});

test('ALRT C42: loja Cloud API mostra em Sistema que não há alerta nesse modo', async () => {
  const s = await screen();
  assert.ok(!(await s.get()).body.includes(CLOUD_NOTE));
  await alertStore(s.db, s.client, { whatsappMode: 'cloud' });
  assert.ok((await s.get()).body.includes(CLOUD_NOTE));
});
