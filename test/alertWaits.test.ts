import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overdueLeads, waitsOf } from '../src/services/waits.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { newClient, newDb, NOW } from './resultsSeed.js';

const cli = (sentAt: number) => ({ sender: 'cliente' as const, sentAt });
const loja = (sentAt: number) => ({ sender: 'loja' as const, sentAt });

async function store() {
  const db = newDb();
  return { db, client: await alertStore(db, await newClient(db)) };
}

test('esperas: a resposta da loja encerra e a próxima mensagem abre outra', () => {
  assert.deepEqual(waitsOf([cli(1), cli(2), loja(3), cli(4)], []), [
    { startAt: 1, lastClientAt: 2, endedAt: 3, dismissed: false },
    { startAt: 4, lastClientAt: 4, endedAt: null, dismissed: false },
  ]);
});

test('ALRT C60: contato sem conversa registrada fica fora', async () => {
  const { db, client } = await store();
  const { addContact } = await import('./resultsSeed.js');
  await addContact(db, client, '2026-11-28');
  assert.deepEqual(await overdueLeads(db, client, NOW + 60 * MIN), []);
});

test('ALRT C61: conversa sem nenhuma resposta começa a espera na primeira mensagem do lead', async () => {
  const { db, client } = await store();
  await addLead(db, client, [['c', NOW - 50 * MIN], ['c', NOW - 5 * MIN]]);
  const [lead] = await overdueLeads(db, client, NOW);
  assert.equal(lead!.startAt, NOW - 50 * MIN);
});

test('esperas: o prazo da loja decide quando entra', async () => {
  const { db, client } = await store();
  await addLead(db, client, [['c', NOW - 29 * MIN]]);
  assert.equal((await overdueLeads(db, client, NOW)).length, 0);
  assert.equal((await overdueLeads(db, client, NOW + MIN)).length, 1);
});
