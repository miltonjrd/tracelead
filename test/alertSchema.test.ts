import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { leadWaitDismissals } from '../src/db/schema.js';
import { ignoreContact } from '../src/services/conversations/lifecycle.js';
import { newClient, newDb } from './resultsSeed.js';

test('esquema: a loja nova nasce com prazo de 30 minutos', async () => {
  const db = newDb();
  assert.equal((await newClient(db)).alertMinutes, 30);
});

test('esquema: "Ignorar contato" apaga as dispensas do número, só nessa loja', async () => {
  const db = newDb();
  const a = await newClient(db, 'Loja A');
  const b = await newClient(db, 'Loja B');
  for (const c of [a, b]) await db.insert(leadWaitDismissals).values({ clientId: c.id, phone: '+5511999990000', upToAt: 1, createdAt: 1 });
  await ignoreContact({ db, store: null }, a.id, '+5511999990000');
  const left = await db.select().from(leadWaitDismissals).where(eq(leadWaitDismissals.phone, '+5511999990000'));
  assert.deepEqual(left.map((r) => r.clientId), [b.id]);
});
