import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, sales } from '../src/db/schema.js';
import { createClient, createUser } from '../src/services/accounts.js';
import { markNotBought, markSold, reopen } from '../src/services/panel.js';
import { deleteSale, updateSale } from '../src/services/sales.js';
import { fromLocal } from '../src/lib/time.js';
import { clearConversation } from '../src/services/conversations/lifecycle.js';
import { resolveResultsPeriod } from '../src/services/results.js';
import { loadResults, SHORTCUTS, type ResultsDto } from '../src/services/resultsDto.js';
import { countOverdueWaits, dismissWait } from '../src/services/waits.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { addDays, localDate } from '../src/lib/time.js';
import { addContact, newClient, newDb, NOW, TZ } from './resultsSeed.js';
import { setup } from './helpers.js';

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

  // A second store, so the cases above do not mix with these.
  const other = await store();
  {
  const { db, client } = other;
  const user = await createUser(db, { username: 'vendedora', password: 'senha-123456', role: 'client', clientId: client.id });
  const mark = TEN + 10 * MIN; // before the deadline of 10:30
  const nextDay = at('2026-11-28', '09:00');
  const lead = async () => (await addLead(db, client, [['c', TEN]])).contactId;
  const count = () => countOverdueWaits(db, client, YESTERDAY, NOW);

  const reopened = await lead();
  await markNotBought(db, client.id, reopened, mark);
  assert.equal(await count(), 0);
  await reopen(db, client.id, reopened, nextDay);
  assert.equal(await count(), 0, 'reaberto');

  const remarked = await lead();
  await markNotBought(db, client.id, remarked, mark);
  await markNotBought(db, client.id, remarked, nextDay);
  assert.equal(await count(), 0, 'marcado de novo');

  const resold = await lead();
  await markNotBought(db, client.id, resold, mark);
  await markSold(db, client.id, resold, 1000, user.id, nextDay);
  assert.equal(await count(), 0, 'vendeu depois');
  await reopen(db, client.id, resold, nextDay + MIN);
  assert.equal(await count(), 0, 'venda desfeita');

  const deleted = await lead();
  await markSold(db, client.id, deleted, 1000, user.id, mark);
  const [sale] = await db.select().from(sales).where(eq(sales.contactId, deleted));
  await deleteSale(db, client.id, sale!.id, nextDay);
  assert.equal(await count(), 0, 'venda excluída pelo gestor');

  // A sale moved by the admin onto a lead that was already marked overwrites that mark too.
  const source = (await addLead(db, client, [['c', TEN], ['l', TEN + MIN]])).contactId;
  const target = await addLead(db, client, [['c', TEN]]);
  await markNotBought(db, client.id, target.contactId, mark);
  await markSold(db, client.id, source, 1000, user.id, mark);
  const [moving] = await db.select().from(sales).where(eq(sales.contactId, source));
  await updateSale(db, client, moving!.id, { valorCentavos: 1000, soldAt: mark, phone: target.phone }, nextDay);
  assert.equal(await count(), 0, 'venda movida pelo gestor');

  // Marked and reopened before the deadline: the lead was open when it fell due.
  const quick = await lead();
  await markNotBought(db, client.id, quick, mark);
  await reopen(db, client.id, quick, TEN + 20 * MIN);
  assert.equal(await count(), 1);
  }
});

test('ALRT C56: conversa limpa com espera sem resposta não conta', async () => {
  const { db, client } = await store();
  const unanswered = await addLead(db, client, [['c', TEN]]);
  const answered = await addLead(db, client, [['c', TEN], ['l', TEN + 60 * MIN]]);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 2);
  for (const lead of [unanswered, answered]) await clearConversation({ db, store: null }, client.id, lead.phone);
  assert.equal(await countOverdueWaits(db, client, YESTERDAY, NOW), 1);
});

const today = () => localDate(Date.now(), TZ);
const yesterday = () => addDays(today(), -1);
const tile = (page: ResultsDto, label: string) => [...page.cartoes, ...(page.atendimento?.vazio === false ? page.atendimento.cartoes : [])].find((c) => c.rotulo === label)?.valor ?? null;

async function screen() {
  const ctx = await setup();
  const client = await alertStore(ctx.db, ctx.client);
  // The store is read again at each call: some cases change it in between.
  const get = async (query = '') => {
    const now = (await ctx.db.select().from(clients).where(eq(clients.id, client.id)))[0]!;
    return loadResults(ctx.db, now, Object.fromEntries(new URLSearchParams(query)));
  };
  return { ...ctx, client, get };
}

/** A zone whose date is not Sao Paulo's right now: one of these two always differs. */
const FAR_ZONE = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].find((tz) => localDate(Date.now(), tz) !== today())!;

async function farScreen() {
  const s = await screen();
  const client = await alertStore(s.db, s.client, { timezone: FAR_ZONE });
  return { ...s, client, farToday: localDate(Date.now(), FAR_ZONE) };
}

/** The screen shows exactly that one day, with that shortcut marked and no other. */
function assertDay(page: ResultsDto, day: string, shortcut: string, label: string) {
  assert.equal(page.periodo.atalho, shortcut);
  assert.deepEqual(SHORTCUTS.filter((s) => s.chave === page.periodo.atalho).map((s) => s.rotulo), [label]);
  assert.equal(page.periodo.de, day);
  assert.equal(page.periodo.ate, day);
}

test('ALRT C50: Hoje mostra o dia atual no fuso da loja com o atalho marcado', async () => {
  const s = await screen();
  await addContact(s.db, s.client, today());
  await addContact(s.db, s.client, yesterday());
  await addContact(s.db, s.client, yesterday());
  const page = await s.get('?atalho=hoje');
  assertDay(page, today(), 'hoje', 'Hoje');
  assert.equal(tile(page, 'Conversas'), '1');
  const far = await farScreen();
  assertDay(await far.get('?atalho=hoje'), far.farToday, 'hoje', 'Hoje');
});

test('ALRT C51: Ontem mostra o dia anterior com o atalho marcado', async () => {
  const s = await screen();
  await addContact(s.db, s.client, today());
  await addContact(s.db, s.client, yesterday());
  await addContact(s.db, s.client, yesterday());
  const page = await s.get('?atalho=ontem');
  assertDay(page, yesterday(), 'ontem', 'Ontem');
  assert.equal(tile(page, 'Conversas'), '2');
  const far = await farScreen();
  assertDay(await far.get('?atalho=ontem'), addDays(far.farToday, -1), 'ontem', 'Ontem');
});

test('ALRT C52: o cartão Não comprou conta os contatos hoje Não comprou marcados no período', async () => {
  const s = await screen();
  // addContact marks at 10:00 of the day given.
  await addContact(s.db, s.client, yesterday(), { status: 'nao_comprou' });
  await addContact(s.db, s.client, yesterday(), { status: 'nao_comprou' });
  await addContact(s.db, s.client, yesterday(), { status: 'aberto' });
  await addContact(s.db, s.client, yesterday(), { status: 'vendeu' });
  await addContact(s.db, s.client, addDays(today(), -2), { status: 'nao_comprou' });
  // An older contact marked yesterday counts by the mark, not by the first message.
  const old = await addContact(s.db, s.client, addDays(today(), -20), { status: 'nao_comprou' });
  await s.db.update(contacts).set({ statusAt: at(yesterday(), '16:00') }).where(eq(contacts.id, old));
  const otherStore = await createClient(s.db, { name: 'Loja B' });
  await addContact(s.db, otherStore, yesterday(), { status: 'nao_comprou' });
  assert.equal(tile(await s.get('?atalho=ontem'), 'Não comprou'), '3');
  assert.equal(tile(await s.get('?atalho=hoje'), 'Não comprou'), '0');
  // Marked today: after the end of "Ontem".
  const late = await addContact(s.db, s.client, yesterday(), { status: 'nao_comprou' });
  await s.db.update(contacts).set({ statusAt: at(today(), '00:00') }).where(eq(contacts.id, late));
  assert.equal(tile(await s.get('?atalho=ontem'), 'Não comprou'), '3');
  assert.equal(tile(await s.get('?atalho=hoje'), 'Não comprou'), '1');
});

test('ALRT C53: Esperas acima do prazo conta as que estouraram no período, mesmo respondidas depois, só em loja com alerta', async () => {
  const s = await screen();
  const ten = at(yesterday(), '10:00');
  await addLead(s.db, s.client, [['c', ten], ['l', ten + 90 * MIN]]);
  await addLead(s.db, s.client, [['c', ten]]);
  await addLead(s.db, s.client, [['c', ten], ['l', ten + 5 * MIN]]);
  assert.equal(tile(await s.get('?atalho=ontem'), 'Esperas acima do prazo'), '2');
  // Still inside the deadline: not counted today.
  await addLead(s.db, s.client, [['c', Date.now() - MIN]]);
  assert.equal(tile(await s.get('?atalho=hoje'), 'Esperas acima do prazo'), '0');
  // Cloud API still shows the attendance block, but the store has no alert.
  await alertStore(s.db, s.client, { whatsappMode: 'cloud' });
  const cloud = await s.get('?atalho=ontem');
  assert.equal(tile(cloud, 'Conversas atendidas') !== null, true);
  assert.equal(tile(cloud, 'Esperas acima do prazo'), null);
});

test('ALRT C57: período sem conversa nova mas com espera estourada mostra os cartões de Atendimento', async () => {
  const s = await screen();
  // The chat began 5 days ago and was answered then; the lead wrote again yesterday and nobody answered.
  const first = at(addDays(today(), -5), '10:00');
  await addLead(s.db, s.client, [['c', first], ['l', first + 5 * MIN], ['c', at(yesterday(), '10:00')]]);
  const page = await s.get('?atalho=ontem');
  assert.equal(page.atendimento!.vazio, false);
  assert.equal(tile(page, 'Esperas acima do prazo'), '1');
  assert.equal(tile(page, 'Conversas atendidas'), '0');
  const quiet = await s.get('?atalho=hoje');
  assert.equal(quiet.atendimento!.vazio, true);
  assert.equal(tile(quiet, 'Esperas acima do prazo'), null);
});
