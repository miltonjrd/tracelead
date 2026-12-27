import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { createUser } from '../src/services/accounts.js';
import { createStage, setContactStage } from '../src/services/funnel.js';
import { listPanel, markNotBought, markSold, OPEN_WINDOW_MS, parsePanelQuery } from '../src/services/panel.js';
import { expiry, periodShortcuts, toPanelDto, when, listHref } from '../src/services/panelView.js';
import { addContact, newClient, newDb, NOW, TZ } from './resultsSeed.js';

const nbsp = (s: string | null) => s?.replace(/ /g, ' ') ?? null;

async function store() {
  const db = newDb();
  const client = await newClient(db);
  const user = await createUser(db, { username: 'loja', password: 'loja-pass-123', role: 'client', clientId: client.id });
  return { db, client, userId: user.id };
}

async function dto(db: ReturnType<typeof newDb>, client: Awaited<ReturnType<typeof newClient>>, now = NOW, query = {}) {
  return toPanelDto(await listPanel(db, client, now, query), client, now);
}

test('NPC-01 AC3: "when" writes today, yesterday, the day before and older dates in the store zone', () => {
  const client = { timezone: TZ } as never;
  assert.equal(when(fromLocal('2026-11-28', TZ, '22:02'), client, NOW), 'Hoje, às 22:02');
  assert.equal(when(fromLocal('2026-11-27', TZ, '09:30'), client, NOW), 'Ontem, às 09:30');
  assert.equal(when(fromLocal('2026-11-26', TZ, '09:30'), client, NOW), 'Anteontem, às 09:30');
  assert.equal(when(fromLocal('2026-03-12', TZ, '14:30'), client, NOW), 'Dia 12 de março, às 14:30');
  // 23:30 on the 27th in São Paulo is already the 28th in UTC: the store zone wins.
  assert.equal(when(fromLocal('2026-11-27', TZ, '23:30'), client, NOW), 'Ontem, às 23:30');
});

test('NPC-01 AC3: the row says when the contact came and when the last message was', async () => {
  const { db, client } = await store();
  const at = fromLocal('2026-11-28', TZ, '22:02');
  const id = await addContact(db, client, '2026-11-28');
  await db.update(contacts).set({ firstMessageAt: at, lastMessageAt: at + 5 * 60_000 }).where(eq(contacts.id, id));
  const now = fromLocal('2026-11-28', TZ, '23:00');
  const [row] = (await dto(db, client, now)).pendentes;
  assert.equal(row!.quando, 'Hoje, às 22:02 · última: hoje, às 22:07');
  await db.update(contacts).set({ lastMessageAt: at + 30_000 }).where(eq(contacts.id, id));
  assert.equal((await dto(db, client, now)).pendentes[0]!.quando, 'Hoje, às 22:02');
});

const D = 24 * 3_600_000;
/** A contact whose last message leaves `left` ms before the window closes. */
const leaving = (left: number) => NOW - OPEN_WINDOW_MS + left;

test('NPC-01 AC3: "Sai da lista" counts the days left and hides when far or already past', () => {
  assert.equal(expiry(leaving(2 * D + 1), NOW), null);
  assert.equal(expiry(leaving(2 * D), NOW), 'Sai da lista em 2 dias');
  assert.equal(expiry(leaving(D + 1), NOW), 'Sai da lista em 2 dias');
  assert.equal(expiry(leaving(D), NOW), 'Sai da lista em 1 dias');
  assert.equal(expiry(leaving(D - 1), NOW), 'Sai da lista hoje');
  assert.equal(expiry(leaving(0), NOW), null);
  assert.equal(expiry(leaving(-1), NOW), null);
});

test('NPC-01 AC3: an open contact near the end of its window carries "Sai da lista em 2 dias"', async () => {
  const { db, client } = await store();
  const id = await addContact(db, client, '2026-11-28');
  const now = fromLocal('2026-11-28', TZ, '12:00');
  const last = now - OPEN_WINDOW_MS + 1.5 * D;
  await db.update(contacts).set({ lastMessageAt: last, statusAt: last }).where(eq(contacts.id, id));
  const [row] = (await dto(db, client, now)).pendentes;
  assert.equal(row!.saiDaLista, 'Sai da lista em 2 dias');
  await db.update(contacts).set({ lastMessageAt: now, statusAt: now }).where(eq(contacts.id, id));
  assert.equal((await dto(db, client, now)).pendentes[0]!.saiDaLista, null);
});

test('NPC-01 AC3: a sold row says "Vendeu R$ 150,00" and the day total says "Total do dia · 1 venda"', async () => {
  const { db, client, userId } = await store();
  const id = await addContact(db, client, '2026-11-28', { name: 'Maria' });
  await markSold(db, client.id, id, 15000, userId, NOW);
  const out = await dto(db, client);
  const [row] = out.marcados;
  assert.equal(row!.estado, 'vendeu');
  assert.equal(nbsp(row!.venda), 'R$ 150,00');
  assert.equal(out.totalMarcados?.texto, 'Total do dia · 1 venda');
  assert.equal(out.totalMarcados?.centavos, 15000);
  assert.equal(nbsp(out.totalMarcados?.valor ?? null), 'R$ 150,00');
  assert.equal(out.tituloMarcados, 'Marcados hoje');
  assert.equal(out.pendentes.length, 0);
});

test('NPC-01 AC3: the total counts several sales in the plural, in the period when one is set', async () => {
  const { db, client, userId } = await store();
  for (const v of [10000, 5000]) {
    const id = await addContact(db, client, '2026-11-28');
    await markSold(db, client.id, id, v, userId, NOW);
  }
  const lost = await addContact(db, client, '2026-11-28');
  await markNotBought(db, client.id, lost, NOW);
  assert.equal((await dto(db, client)).totalMarcados?.texto, 'Total do dia · 2 vendas');
  const out = await dto(db, client, NOW, { de: '2026-11-28', ate: '2026-11-28' });
  assert.equal(out.totalMarcados?.texto, 'Total do período · 2 vendas');
  assert.equal(out.tituloMarcados, 'Marcados');
  assert.equal(out.periodo, true);
  assert.equal(out.periodoRotulo, 'de 28/11/2026');
  assert.equal(out.marcados.find((r) => r.id === lost)?.estado, 'nao_comprou');
  assert.equal(out.marcados.find((r) => r.id === lost)?.venda, null);
});

test('NPC-01 AC3: a row carries title, phone, WhatsApp link, origin label and stage', async () => {
  const { db, client } = await store();
  const stage = await createStage(db, client.id, 'Visita');
  const named = await addContact(db, client, '2026-11-28', { name: 'Maria', origem: 'site' });
  const anon = await addContact(db, client, '2026-11-27', { origem: 'anuncio', clickId: null });
  await setContactStage(db, client.id, named, stage.id);
  const out = await dto(db, client);
  const a = out.pendentes.find((r) => r.id === named)!;
  const b = out.pendentes.find((r) => r.id === anon)!;
  assert.equal(a.titulo, 'Maria');
  assert.match(a.telefone!, /^\+?\d|^\(/);
  assert.match(a.linkWhatsApp, /^https:\/\/wa\.me\/\d+$/);
  assert.deepEqual(a.origem, { valor: 'site', rotulo: 'Site', editavel: true });
  assert.equal(a.etapaId, stage.id);
  assert.equal(b.telefone, null);
  assert.equal(b.titulo.includes('Maria'), false);
  assert.equal(b.origem.rotulo, 'Anúncio');
  assert.deepEqual(out.etapas.find((e) => e.id === stage.id), { id: stage.id, nome: 'Visita' });
});

test('NPC-01 AC3: totals, pagination and filters follow the page asked', async () => {
  const { db, client } = await store();
  for (let i = 0; i < 17; i++) await addContact(db, client, '2026-11-28');
  const out = await dto(db, client, NOW, { page: 2, q: '' });
  assert.equal(out.totalPendentes, 17);
  assert.equal(out.pagina, 2);
  assert.equal(out.paginas, 2);
  assert.equal(out.porPagina, 15);
  assert.equal(out.pendentes.length, 2);
  assert.equal(out.agora, NOW);
  assert.deepEqual(out.filtros, { q: '', origem: '', etapa: '', de: '', ate: '' });
});

test('NPC-01 AC3: an empty list has no rows, no total and tells whether the store never had a contact', async () => {
  const { db, client } = await store();
  const data = await listPanel(db, client, NOW, {});
  const finished = toPanelDto(data, client, NOW);
  assert.deepEqual([finished.pendentes, finished.marcados, finished.totalMarcados, finished.totalPendentes], [[], [], null, 0]);
  assert.equal(finished.semContatoAinda, false);
  assert.equal(toPanelDto(data, client, NOW, { hasContacts: false }).semContatoAinda, true);
});

test('NPC-01 AC4: the period shortcuts are Hoje, Ontem, 7 dias and 30 dias with De and até', () => {
  assert.deepEqual(periodShortcuts('2026-11-28'), [
    { label: 'Hoje', de: '', ate: '' },
    { label: 'Ontem', de: '2026-11-27', ate: '2026-11-27' },
    { label: '7 dias', de: '2026-11-22', ate: '2026-11-28' },
    { label: '30 dias', de: '2026-10-30', ate: '2026-11-28' },
  ]);
});

test('NPC-01 AC3: the shortcuts follow the store zone day, not the UTC day', async () => {
  const { db, client } = await store();
  await db.update(clients).set({ timezone: 'Asia/Tokyo' }).where(eq(clients.id, client.id));
  const tokyo = { ...client, timezone: 'Asia/Tokyo' };
  const now = Date.UTC(2026, 10, 28, 20, 0); // 05:00 of the 29th in Tokyo
  const out = toPanelDto(await listPanel(db, tokyo, now, {}), tokyo, now);
  assert.equal(out.atalhos[1]!.de, '2026-11-28');
});

test('a ordem escolhida vale antes do corte da página e segue nos endereços; lixo cai na ordem de sempre', () => {
  assert.deepEqual([parsePanelQuery({ ordem: 'contato', dir: 'desc' }).ordem, parsePanelQuery({ ordem: 'x', dir: 'y' }).ordem], ['contato', '']);
  assert.equal(listHref({ q: '', origem: '', etapa: '', de: '', ate: '', size: 15, sort: { ordem: 'data', dir: 'asc' } }, 2), '/painel?ordem=data&dir=asc&pagina=2');
});
