import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Client } from '../src/db/schema.js';
import { resolveResultsPeriod, resultsReport } from '../src/services/results.js';
import { resultsPage } from '../src/views/results.js';
import { addContact, addSale, newClient, newDb } from './resultsSeed.js';

const TODAY = '2026-11-28';
const norm = (s: string) => s.replace(/ /g, ' ');

async function render(client: Client, db: ReturnType<typeof newDb>, query: Record<string, string> = {}): Promise<string> {
  const period = resolveResultsPeriod(query, TODAY);
  return norm(String(resultsPage(await resultsReport(db, client, period), client, period)));
}

/** The value shown under a tile label, or null when there is no such tile. */
function tile(page: string, label: string): string | null {
  const m = page.match(new RegExp(`<span class="tile-label">${label}</span><span class="tile-value">([^<]*)</span>`));
  return m ? m[1]! : null;
}

async function store() {
  const db = newDb();
  const client = await newClient(db);
  const a = await addContact(db, client, '2026-11-23', { status: 'vendeu' });
  const b = await addContact(db, client, '2026-11-24', { status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { status: 'nao_comprou' });
  await addContact(db, client, '2026-11-26'); // aberto
  await addSale(db, client, a, '2026-11-23', 20_000);
  await addSale(db, client, b, '2026-11-24', 35_050);
  return { db, client };
}

test('RES-02 AC6: o cartão Conversas mostra os contatos com primeira mensagem no período', async () => {
  const { db, client } = await store();
  assert.equal(tile(await render(client, db), 'Conversas'), '4');
});

test('RES-02 AC7: os cartões Vendas e Valor vendido mostram a quantidade e a soma do período', async () => {
  const { db, client } = await store();
  const page = await render(client, db);
  assert.equal(tile(page, 'Vendas'), '2');
  assert.equal(tile(page, 'Valor vendido'), 'R$ 550,50');
});

test('RES-02 AC8: Ticket médio e Maior venda mostram o valor dividido e a maior venda', async () => {
  const { db, client } = await store();
  const page = await render(client, db);
  assert.equal(tile(page, 'Ticket médio'), 'R$ 275,25');
  assert.equal(tile(page, 'Maior venda'), 'R$ 350,50');
});

test('RES-02 AC9: sem vendas, Ticket médio e Maior venda mostram traço', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-24');
  const page = await render(client, db);
  assert.equal(tile(page, 'Vendas'), '0');
  assert.equal(tile(page, 'Ticket médio'), '—');
  assert.equal(tile(page, 'Maior venda'), '—');
});

test('RES-02 AC10: Taxa de conversão mostra os Vendeu do período sobre os contatos, com uma casa decimal', async () => {
  const { db, client } = await store();
  assert.equal(tile(await render(client, db), 'Taxa de conversão'), '50,0%');

  await addContact(db, client, '2026-11-27', { status: 'nao_comprou' }); // 2 de 5
  assert.equal(tile(await render(client, db), 'Taxa de conversão'), '40,0%');

  const third = newDb();
  const other = await newClient(third);
  await addContact(third, other, '2026-11-23', { status: 'vendeu' });
  await addContact(third, other, '2026-11-24');
  await addContact(third, other, '2026-11-25');
  assert.equal(tile(await render(other, third), 'Taxa de conversão'), '33,3%');
});

test('RES-02 AC11: sem conversas, Taxa de conversão mostra traço', async () => {
  const db = newDb();
  const client = await newClient(db);
  assert.equal(tile(await render(client, db), 'Taxa de conversão'), '—');
});

test('RES-02 AC16: contatos do período em aberto geram o aviso de marcação', async () => {
  const { db, client } = await store();
  const withOpen = await render(client, db);
  assert.match(withOpen, /1 contato\(s\) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa\./);

  const done = newDb();
  const other = await newClient(done);
  await addContact(done, other, '2026-11-24', { status: 'vendeu' });
  assert.doesNotMatch(await render(other, done), /ainda sem marcação/);
});

test('tela: os avisos de período usam o texto do spec', async () => {
  const { db, client } = await store();
  const inverted = await render(client, db, { de: '2026-11-10', ate: '2026-11-01' });
  assert.match(inverted, /A data inicial vem depois da final\. Mostrando os últimos 7 dias\./);
  const long = await render(client, db, { de: '2025-01-01', ate: '2026-11-28' });
  assert.match(long, /O período máximo é de 366 dias\. Mostrando os 366 dias até 28\/11\/2026\./);
  assert.doesNotMatch(await render(client, db), /Mostrando os/);
});

test('tela: os atalhos e o formulário De/Até mostram o período', async () => {
  const { db, client } = await store();
  const seven = await render(client, db);
  assert.match(seven, /<a class="active" href="\/painel\/resultados\?atalho=7">7 dias<\/a>/);
  assert.match(seven, /<a class="" href="\/painel\/resultados\?atalho=30">30 dias<\/a>/);
  assert.match(seven, /<a class="" href="\/painel\/resultados\?atalho=90">90 dias<\/a>/);
  assert.match(seven, /name="de" value="2026-11-22"/);
  assert.match(seven, /name="ate" value="2026-11-28"/);
  const custom = await render(client, db, { de: '2026-11-01', ate: '2026-11-10' });
  assert.doesNotMatch(custom, /class="active"/);
});
