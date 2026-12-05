import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveResultsPeriod, resultsReport } from '../src/services/results.js';
import { addContact, addSale, deleteSale, newClient, newDb } from './resultsSeed.js';

const period = resolveResultsPeriod({}, '2026-11-28'); // 2026-11-22 a 2026-11-28

async function seeded() {
  const db = newDb();
  const client = await newClient(db);
  const a = await addContact(db, client, '2026-11-23', { status: 'vendeu' });
  const b = await addContact(db, client, '2026-11-24', { status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { status: 'nao_comprou' });
  await addContact(db, client, '2026-11-26'); // aberto
  await addContact(db, client, '2026-11-10', { status: 'nao_comprou' }); // antes do período
  await addSale(db, client, a, '2026-11-23', 20_000);
  await addSale(db, client, b, '2026-11-24', 35_050);
  return { db, client, a, b };
}

test('números: conversas pela primeira mensagem, vendas e valor pela marcação', async () => {
  const { db, client } = await seeded();
  const r = await resultsReport(db, client, period);
  assert.equal(r.conversas, 4);
  assert.equal(r.vendas, 2);
  assert.equal(r.valorCentavos, 55_050);
});

test('números: ticket médio e maior venda saem das vendas do período; sem vendas ficam nulos', async () => {
  const { db, client } = await seeded();
  const r = await resultsReport(db, client, period);
  assert.equal(r.ticketMedioCentavos, 27_525);
  assert.equal(r.maiorVendaCentavos, 35_050);

  const other = await newClient(db, 'Loja Vazia');
  const empty = await resultsReport(db, other, period);
  assert.equal(empty.ticketMedioCentavos, null);
  assert.equal(empty.maiorVendaCentavos, null);
});

test('números: a taxa divide os Vendeu do período pelos contatos do período; sem conversas é nula', async () => {
  const { db, client } = await seeded();
  const r = await resultsReport(db, client, period);
  assert.equal(r.taxaConversao, 2 / 4);

  const other = await newClient(db, 'Loja Vazia');
  assert.equal((await resultsReport(db, other, period)).taxaConversao, null);
});

test('números: pendentes são os contatos do período ainda em aberto', async () => {
  const { db, client } = await seeded();
  assert.equal((await resultsReport(db, client, period)).pendentes, 1);
});

test('números: as bordas do período valem o dia inteiro, no fuso da loja', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-22'); // primeiro dia
  await addContact(db, client, '2026-11-28'); // último dia
  await addContact(db, client, '2026-11-21'); // um dia antes
  await addContact(db, client, '2026-11-29'); // um dia depois
  assert.equal((await resultsReport(db, client, period)).conversas, 2);
});

test('números: só a loja pedida entra na conta', async () => {
  const { db, client } = await seeded();
  const other = await newClient(db, 'Loja B');
  const c = await addContact(db, other, '2026-11-24', { status: 'vendeu' });
  await addSale(db, other, c, '2026-11-24', 99_900);
  const r = await resultsReport(db, client, period);
  assert.equal(r.conversas, 4);
  assert.equal(r.valorCentavos, 55_050);
});

test('RES-02 edge: venda de contato de antes do período conta a venda e não a conversa', async () => {
  const db = newDb();
  const client = await newClient(db);
  const old = await addContact(db, client, '2026-11-01', { status: 'vendeu' });
  await addSale(db, client, old, '2026-11-25', 12_000);
  const r = await resultsReport(db, client, period);
  assert.equal(r.conversas, 0);
  assert.equal(r.vendas, 1);
  assert.equal(r.valorCentavos, 12_000);
});

test('RES-02 edge: venda apagada fica fora de vendas e valor', async () => {
  const { db, client, a } = await seeded();
  const extra = await addSale(db, client, a, '2026-11-27', 10_000);
  assert.equal((await resultsReport(db, client, period)).vendas, 3);
  await deleteSale(db, client, extra);
  const r = await resultsReport(db, client, period);
  assert.equal(r.vendas, 2);
  assert.equal(r.valorCentavos, 55_050);
});
