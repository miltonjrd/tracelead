import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromLocal } from '../src/lib/time.js';
import { clearConversation } from '../src/services/conversations/lifecycle.js';
import { resolveResultsPeriod } from '../src/services/results.js';
import { countOverdueWaits, dismissWait } from '../src/services/waits.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { newClient, newDb, NOW, TZ } from './resultsSeed.js';

const at = (date: string, time: string) => fromLocal(date, TZ, time);
/** The day 2026-11-27, while "now" is noon of the 28th. */
const YESTERDAY = { from: at('2026-11-27', '00:00'), to: at('2026-11-28', '00:00') };
const TEN = at('2026-11-27', '10:00');

async function store() {
  const db = newDb();
  return { db, client: await alertStore(db, await newClient(db)) };
}

test('números do dia: hoje e ontem são um dia só', () => {
  assert.deepEqual(resolveResultsPeriod({ atalho: 'hoje' }, '2026-11-28'), { de: '2026-11-28', ate: '2026-11-28', atalho: 'hoje', notice: null });
  assert.deepEqual(resolveResultsPeriod({ atalho: 'ontem' }, '2026-11-28'), { de: '2026-11-27', ate: '2026-11-27', atalho: 'ontem', notice: null });
  assert.equal(resolveResultsPeriod({ atalho: 'toString' }, '2026-11-28').atalho, '7');
});

test('números do dia: contam as esperas que venceram no período, respondidas ou não', async () => {
  const { db, client } = await store();
  await addLead(db, client, [['c', TEN], ['l', TEN + 60 * MIN]]); // answered late: counts
  await addLead(db, client, [['c', TEN], ['l', TEN + 10 * MIN]]); // answered in time
  await addLead(db, client, [['c', TEN], ['l', TEN + 50 * MIN], ['c', TEN + 100 * MIN]]); // two waits
  await addLead(db, client, [['c', at('2026-11-26', '23:40')]]); // starts the day before, falls due in the period
  await addLead(db, client, [['c', at('2026-11-28', '09:00')]]); // today
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 4);
  assert.equal(await countOverdueWaits(db, { ...client, conversationMode: 'off' }, YESTERDAY, NOW), null);
});

test('ALRT C54: espera dispensada não conta', async () => {
  const { db, client } = await store();
  const lead = await addLead(db, client, [['c', TEN]]);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 1);
  await dismissWait(db, client.id, lead.contactId, TEN);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 0);
});

test('ALRT C55: contato já marcado quando o prazo venceria não conta', async () => {
  const { db, client } = await store();
  await addLead(db, client, [['c', TEN]], { status: 'vendeu', statusAt: TEN + 10 * MIN });
  await addLead(db, client, [['c', TEN]], { status: 'nao_comprou', statusAt: TEN + 30 * MIN });
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 0);
  // Marked only after the deadline had passed: the lead did wait too long.
  await addLead(db, client, [['c', TEN]], { status: 'nao_comprou', statusAt: TEN + 90 * MIN });
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 1);
});

test('ALRT C56: conversa limpa com espera sem resposta não conta', async () => {
  const { db, client } = await store();
  const unanswered = await addLead(db, client, [['c', TEN]]);
  const answered = await addLead(db, client, [['c', TEN], ['l', TEN + 60 * MIN]]);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 2);
  for (const lead of [unanswered, answered]) await clearConversation({ db, store: null }, client.id, lead.phone);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 1);
});
