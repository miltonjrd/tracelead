import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { hoursFromColumn } from '../src/lib/businessHours.js';
import { formFields, saveAnalysisForm, systemView } from '../src/services/adminSystemView.js';
import { createClient } from '../src/services/accounts.js';
import { overdueLeads } from '../src/services/waits.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { setup } from './helpers.js';

const OFF_NOTE = 'Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”.';
const CLOUD_NOTE = 'Sem alerta de lead sem resposta no modo Cloud API.';
const DAYS: Record<string, string> = {};
for (const i of [0, 1, 2, 3, 4, 5, 6]) Object.assign(DAYS, { [`inicio_${i}`]: '00:00', [`fim_${i}`]: '23:59' });

/** The screen is Next's (`web/adminSystem.test.ts`): here, what it draws and what its "Salvar" calls. */
async function screen() {
  const ctx = await setup();
  const client = await alertStore(ctx.db, ctx.client);
  const fresh = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, client.id) }))!;
  const get = async () => (await systemView(ctx.db, ctx.config, await fresh(), { status: { state: 'desconectado' }, health: [], keyConfigured: false })).conversas;
  const post = async (data: Record<string, string>) => saveAnalysisForm(ctx.db, null, await fresh(), formFields({ ...DAYS, modo: 'metrics', ...data }), { username: 'admin' });
  return { ...ctx, client, get, post, fresh };
}

test('ALRT C38: o prazo é 30 para toda loja não alterada', async () => {
  const s = await screen();
  assert.equal((await createClient(s.db, { name: 'Outra' })).alertMinutes, 30);
  assert.equal((await s.get()).prazo, 30);
});

test('ALRT C39: prazo inteiro de 5 a 480 salvo vale na consulta seguinte', async () => {
  const s = await screen();
  const now = Date.now();
  await addLead(s.db, s.client, [['c', now - 20 * MIN]]);
  // 00:00-23:59 leaves one closed minute a day, so the margins here are wider than that.
  assert.equal((await overdueLeads(s.db, await s.fresh(), now)).length, 0);
  assert.equal((await s.post({ prazo: '5' })).ok, true);
  assert.equal((await overdueLeads(s.db, await s.fresh(), now)).length, 1);
  assert.equal((await s.post({ prazo: '480' })).ok, true);
  assert.equal((await s.fresh()).alertMinutes, 480);
  assert.equal((await s.get()).prazo, 480);
});

test('ALRT C40: prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada', async () => {
  const s = await screen();
  const before = await s.fresh();
  for (const prazo of ['4', '481', '30,5', '30.5', '-10', 'abc', '']) {
    const res = await s.post({ prazo, modo: 'off', inicio_1: '09:00' });
    assert.deepEqual(res, { ok: false, erro: 'O prazo do alerta vai de 5 a 480 minutos.' }, `prazo "${prazo}"`);
    const after = await s.fresh();
    assert.equal(after.alertMinutes, 30);
    assert.equal(after.conversationMode, 'metrics');
    assert.deepEqual(hoursFromColumn(after.businessHours), hoursFromColumn(before.businessHours));
  }
});

test('ALRT C41: loja Desligado mostra em Sistema que não há alerta e como ligar', async () => {
  const s = await screen();
  assert.ok(!(await s.get()).semAlerta.includes(OFF_NOTE));
  await alertStore(s.db, s.client, { conversationMode: 'off' });
  assert.ok((await s.get()).semAlerta.includes(OFF_NOTE));
});

test('ALRT C42: loja Cloud API mostra em Sistema que não há alerta nesse modo', async () => {
  const s = await screen();
  assert.ok(!(await s.get()).semAlerta.includes(CLOUD_NOTE));
  await alertStore(s.db, s.client, { whatsappMode: 'cloud' });
  assert.ok((await s.get()).semAlerta.includes(CLOUD_NOTE));
});
