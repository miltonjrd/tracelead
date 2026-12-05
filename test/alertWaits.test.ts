import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dismissWait, overdueLeads, waitsOf } from '../src/services/waits.js';
import { leadWaitDismissals } from '../src/db/schema.js';
import { addLead, addMessage, alertStore, MIN } from './alertSeed.js';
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

test('ALRT C34: mensagem nova de um dispensado começa uma espera nova nela', async () => {
  const { db, client } = await store();
  const lead = await addLead(db, client, [['c', NOW - 90 * MIN]]);
  assert.equal(await dismissWait(db, client.id, lead.contactId, NOW - 90 * MIN), true);
  assert.equal((await overdueLeads(db, client, NOW)).length, 0);
  await addMessage(db, client, lead.conversationId, ['c', NOW - 40 * MIN]);
  assert.deepEqual((await overdueLeads(db, client, NOW)).map((l) => l.startAt), [NOW - 40 * MIN]);
});

test('ALRT C35: a dispensa vale só até a mensagem que a tela mostrava', async () => {
  const { db, client } = await store();
  // A message the screen had not shown yet stays pending.
  const unseen = await addLead(db, client, [['c', NOW - 90 * MIN], ['c', NOW - 40 * MIN]]);
  await dismissWait(db, client.id, unseen.contactId, NOW - 90 * MIN);
  assert.deepEqual((await overdueLeads(db, client, NOW)).map((l) => l.startAt), [NOW - 40 * MIN]);
  // A wait the store already answered: the later one is untouched.
  const ended = await addLead(db, client, [['c', NOW - 200 * MIN], ['l', NOW - 190 * MIN], ['c', NOW - 60 * MIN]]);
  await dismissWait(db, client.id, ended.contactId, NOW - 200 * MIN);
  assert.ok((await overdueLeads(db, client, NOW)).some((l) => l.contactId === ended.contactId && l.startAt === NOW - 60 * MIN));
});

test('ALRT C36: dispensa repetida não dá erro e grava uma linha', async () => {
  const { db, client } = await store();
  const lead = await addLead(db, client, [['c', NOW - 90 * MIN]]);
  assert.equal(await dismissWait(db, client.id, lead.contactId, NOW - 90 * MIN), true);
  assert.equal(await dismissWait(db, client.id, lead.contactId, NOW - 90 * MIN), true);
  assert.equal((await db.select().from(leadWaitDismissals)).length, 1);
});

test('dispensa: um instante no futuro é cortado na última mensagem do lead', async () => {
  const { db, client } = await store();
  const lead = await addLead(db, client, [['c', NOW - 90 * MIN]]);
  await dismissWait(db, client.id, lead.contactId, NOW + 999 * MIN);
  assert.deepEqual((await db.select().from(leadWaitDismissals)).map((r) => r.upToAt), [NOW - 90 * MIN]);
});
