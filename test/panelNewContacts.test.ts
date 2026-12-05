import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts } from '../src/db/schema.js';
import { createStage, setContactStage } from '../src/services/funnel.js';
import { countNewContacts, listPanel, markNotBought, type PanelQuery } from '../src/services/panel.js';
import { fromLocal } from '../src/lib/time.js';
import { addContact, newClient, newDb, NOW, TZ } from './resultsSeed.js';

const SINCE = fromLocal('2026-11-20', TZ, '00:00');

async function store() {
  const db = newDb();
  const client = await newClient(db);
  return { db, client };
}

/** Whatever `countNewContacts` counts must be what a reload of the list would show beyond `since`. */
async function sameAsList(db: ReturnType<typeof newDb>, client: Awaited<ReturnType<typeof newClient>>, query: PanelQuery) {
  const list = await listPanel(db, client, NOW, { ...query, size: 100 });
  return list.pendentes.filter((r) => r.contact.firstMessageAt > SINCE).length;
}

test('NPC-04 AC7: counts the open contacts newer than the reading, and none when there is no new one', async () => {
  const { db, client } = await store();
  await addContact(db, client, '2026-11-18');
  assert.equal(await countNewContacts(db, client, {}, SINCE, NOW), 0);
  await addContact(db, client, '2026-11-26');
  await addContact(db, client, '2026-11-27');
  assert.equal(await countNewContacts(db, client, {}, SINCE, NOW), 2);
});

test('NPC-04 AC7: the search box filters the count by name and phone', async () => {
  const { db, client } = await store();
  const id = await addContact(db, client, '2026-11-26', { name: 'Maria Souza' });
  await addContact(db, client, '2026-11-27', { name: 'Pedro' });
  assert.equal(await countNewContacts(db, client, { q: 'maria' }, SINCE, NOW), 1);
  const [{ phone }] = await db.select({ phone: contacts.phone }).from(contacts).where(eq(contacts.id, id));
  assert.equal(await countNewContacts(db, client, { q: phone.slice(-6) }, SINCE, NOW), 1);
  assert.equal(await countNewContacts(db, client, { q: 'ninguem' }, SINCE, NOW), 0);
});

test('NPC-04 AC7: origem and etapa filter the count', async () => {
  const { db, client } = await store();
  const stage = await createStage(db, client.id, 'Visita');
  await addContact(db, client, '2026-11-26', { origem: 'site' });
  const withStage = await addContact(db, client, '2026-11-27', { origem: 'anuncio' });
  await setContactStage(db, client.id, withStage, stage.id);
  assert.equal(await countNewContacts(db, client, { origem: 'site' }, SINCE, NOW), 1);
  assert.equal(await countNewContacts(db, client, { origem: 'maps' }, SINCE, NOW), 0);
  assert.equal(await countNewContacts(db, client, { etapa: String(stage.id) }, SINCE, NOW), 1);
  assert.equal(await countNewContacts(db, client, { etapa: 'sem' }, SINCE, NOW), 1);
});

test('NPC-04 AC7: the period filter limits the count to the days asked', async () => {
  const { db, client } = await store();
  await addContact(db, client, '2026-11-24');
  await addContact(db, client, '2026-11-26');
  assert.equal(await countNewContacts(db, client, { de: '2026-11-26', ate: '2026-11-26' }, SINCE, NOW), 1);
  assert.equal(await countNewContacts(db, client, { de: '2026-11-24', ate: '2026-11-24' }, SINCE, NOW), 1);
  assert.equal(await countNewContacts(db, client, { de: '2026-11-27' }, SINCE, NOW), 0);
});

test('NPC-04 AC7: a marked contact and a contact of another store do not count', async () => {
  const { db, client } = await store();
  const other = await newClient(db, 'Loja B');
  const marked = await addContact(db, client, '2026-11-26');
  await addContact(db, client, '2026-11-27');
  await addContact(db, other, '2026-11-27');
  await markNotBought(db, client.id, marked, NOW);
  assert.equal(await countNewContacts(db, client, {}, SINCE, NOW), 1);
});

test('NPC-04 AC7: the count equals the list rows newer than the reading for every filter', async () => {
  const { db, client } = await store();
  const stage = await createStage(db, client.id, 'Visita');
  const a = await addContact(db, client, '2026-11-25', { origem: 'site', name: 'Ana' });
  await addContact(db, client, '2026-11-26', { origem: 'anuncio', name: 'Ana Paula' });
  await addContact(db, client, '2026-11-18', { origem: 'site' });
  await setContactStage(db, client.id, a, stage.id);
  for (const query of [{}, { q: 'ana' }, { origem: 'site' as const }, { etapa: String(stage.id) }, { de: '2026-11-25', ate: '2026-11-25' }]) {
    assert.equal(await countNewContacts(db, client, query, SINCE, NOW), await sameAsList(db, client, query), JSON.stringify(query));
  }
});
