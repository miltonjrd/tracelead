import assert from 'node:assert/strict';
import { test } from 'node:test';
import { count, eq } from 'drizzle-orm';
import { contacts, sales } from '../src/db/schema.js';
import { createUser } from '../src/services/accounts.js';
import { markNotBought, markSold, PanelError, reopen } from '../src/services/panel.js';
import { addContact, newClient, newDb } from './resultsSeed.js';

async function setup() {
  const db = newDb();
  const client = await newClient(db);
  const contactId = await addContact(db, client, '2026-11-28');
  const user = await createUser(db, { username: 'loja', password: 'loja-pass-123', role: 'client', clientId: client.id });
  return { db, client, contactId, userId: user.id };
}

const saleCount = (db: ReturnType<typeof newDb>, contactId: number) =>
  db.select({ n: count() }).from(sales).where(eq(sales.contactId, contactId)).get()!.n;

const REFUSED = { message: 'Esse contato já foi marcado como vendido.' };

test('NPC-02 AC11: a second sale mark of the same contact keeps a single sale', async () => {
  const { db, client, contactId, userId } = await setup();
  await markSold(db, client.id, contactId, 15000, userId);
  await assert.rejects(markSold(db, client.id, contactId, 99900, userId), REFUSED);
  assert.equal(saleCount(db, contactId), 1);
  const [sale] = await db.select().from(sales).where(eq(sales.contactId, contactId));
  assert.equal(sale!.valorCentavos, 15000);
  const contact = await db.query.contacts.findFirst({ where: eq(contacts.id, contactId) });
  assert.equal(contact!.status, 'vendeu');
});

test('NPC-02 AC11: 100 simultaneous sale marks of the same contact end with one sale in the database', async () => {
  const { db, client, contactId, userId } = await setup();
  const results = await Promise.allSettled(Array.from({ length: 100 }, () => markSold(db, client.id, contactId, 15000, userId)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(saleCount(db, contactId), 1);
});

test('NPC-02 AC11: a mark of another store contact is refused and records no sale', async () => {
  const { db, contactId, userId } = await setup();
  const other = await newClient(db, 'Loja B');
  await assert.rejects(markSold(db, other.id, contactId, 15000, userId));
  assert.equal(saleCount(db, contactId), 0);
});

test('NPC-02 AC11: "não comprou" from a stale screen leaves a sold contact alone, so it never gets a second sale', async () => {
  const { db, client, contactId, userId } = await setup();
  await markSold(db, client.id, contactId, 15000, userId);
  await assert.rejects(markNotBought(db, client.id, contactId), /já foi marcado como vendido/);
  assert.equal((await db.query.contacts.findFirst({ where: eq(contacts.id, contactId) }))!.status, 'vendeu');
  await reopen(db, client.id, contactId);
  await markSold(db, client.id, contactId, 15000, userId);
  assert.equal(saleCount(db, contactId), 1);
});

test('NPS-05 AC5: a segunda venda é recusada com a mensagem e a venda gravada fica como estava', async () => {
  const { db, client, contactId, userId } = await setup();
  await markSold(db, client.id, contactId, 15000, userId, 1_000);
  const before = await db.select().from(sales);
  const contact = await db.query.contacts.findFirst({ where: eq(contacts.id, contactId) });
  await assert.rejects(markSold(db, client.id, contactId, 99900, userId, 2_000), { name: 'Error', message: REFUSED.message });
  await assert.rejects(markSold(db, client.id, contactId, 99900, userId, 2_000), PanelError);
  assert.deepEqual(await db.select().from(sales), before);
  assert.deepEqual(await db.query.contacts.findFirst({ where: eq(contacts.id, contactId) }), contact);
});

test('NPS-05 AC5: 100 vendas simultâneas terminam com uma venda e 99 recusas', async () => {
  const { db, client, contactId, userId } = await setup();
  const results = await Promise.allSettled(Array.from({ length: 100 }, () => markSold(db, client.id, contactId, 15000, userId)));
  const refused = results.filter((r) => r.status === 'rejected');
  assert.equal(refused.length, 99);
  for (const r of refused) assert.equal((r.reason as Error).message, REFUSED.message);
  assert.equal(saleCount(db, contactId), 1);
});
