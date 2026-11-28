import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Client } from '../src/db/schema.js';
import { resolveResultsPeriod, resultsReport } from '../src/services/results.js';
import { resultsPage } from '../src/views/results.js';
import { addContact, addConversation, addSale, newClient, newDb, setConversationMode } from './resultsSeed.js';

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

/** The part of the page under the heading `title`, up to the next heading. */
function section(page: string, title: string): string | null {
  const start = page.indexOf(`<h2 class="section-title">${title}</h2>`);
  if (start < 0) return null;
  const next = page.indexOf('<h2', start + 1);
  return page.slice(start, next < 0 ? undefined : next);
}

/** Text of each cell, row by row, of the first table in `html`. */
function rows(fragment: string): string[][] {
  return [...fragment.matchAll(/<tr><td>(.*?)<\/tr>/g)].map((m) => [...`<td>${m[1]}`.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((c) => c[1]!));
}

const titles = (page: string) => [...page.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]!);

test('RES-03 AC12: até 31 dias o gráfico traz uma barra de conversas e uma de vendas por dia', async () => {
  const { db, client } = await store();
  const page = await render(client, db);
  assert.equal(page.match(/class="bar bar-conversas"/g)?.length, 7);
  assert.equal(page.match(/class="bar bar-vendas"/g)?.length, 7);
  assert.match(page, /<h2 class="section-title">Por dia<\/h2>/);
});

test('RES-03 AC13: acima de 31 dias o gráfico traz uma barra por semana, cortada nas pontas', async () => {
  const { db, client } = await store();
  const page = await render(client, db, { atalho: '90' });
  // 90 dias até sábado 2026-11-28: de segunda 31/08 a sábado 28/11, 13 semanas.
  assert.equal(page.match(/class="bar bar-conversas"/g)?.length, 13);
  assert.equal(page.match(/class="bar bar-vendas"/g)?.length, 13);
  assert.match(page, /<h2 class="section-title">Por semana<\/h2>/);
  const t = titles(page);
  assert.ok(t.includes('31/08 a 06/09: 0 conversas'));
  assert.ok(t.includes('23/11 a 28/11: 4 conversas'));
  assert.ok(t.includes('23/11 a 28/11: 2 vendas'));
});

test('RES-03 AC14: cada barra tem texto acessível com a data e a quantidade', async () => {
  const { db, client } = await store();
  const t = titles(await render(client, db));
  assert.equal(t.length, 14);
  assert.ok(t.includes('22/11: 0 conversas'));
  assert.ok(t.includes('23/11: 1 conversa'));
  assert.ok(t.includes('23/11: 1 venda'));
  assert.ok(t.includes('27/11: 0 vendas'));
});

test('RES-02 AC15: sem conversas nem vendas aparece a mensagem no lugar do gráfico e dos quadros', async () => {
  const db = newDb();
  const client = await newClient(db);
  const page = await render(client, db);
  assert.match(page, /Nenhuma conversa nem venda neste período\./);
  assert.doesNotMatch(page, /<svg/);
  assert.equal(section(page, 'Por origem'), null);
  assert.equal(section(page, 'Por campanha'), null);
  assert.equal(section(page, 'Por etapa do funil'), null);
  assert.equal(tile(page, 'Conversas'), '0');
  assert.equal(tile(page, 'Valor vendido'), 'R$ 0,00');
});

test('RES-02 edge: loja sem contatos mostra zeros e a mensagem de período vazio', async () => {
  const db = newDb();
  const client = await newClient(db);
  const page = await render(client, db);
  for (const label of ['Conversas', 'Vendas']) assert.equal(tile(page, label), '0');
  assert.equal(tile(page, 'Taxa de conversão'), '—');
  assert.match(page, /Nenhuma conversa nem venda neste período\./);
});

test('RES-04 AC17: o quadro Por origem lista as origens com conversas ou vendas, da maior para a menor', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-23', { origem: 'site' });
  const a = await addContact(db, client, '2026-11-24', { origem: 'anuncio', status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio' });
  await addSale(db, client, a, '2026-11-24', 30_000);
  const page = await render(client, db);
  assert.deepEqual(rows(section(page, 'Por origem')!), [
    ['Anúncio', '2', '1', 'R$ 300,00'],
    ['Site', '1', '0', 'R$ 0,00'],
  ]);
});

test('RES-04 AC18: o quadro Por campanha só considera contatos de anúncio e ordena por conversas', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-23', { origem: 'site', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-24', { origem: 'anuncio', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio', campanha: 'Natal' });
  const page = await render(client, db);
  assert.deepEqual(rows(section(page, 'Por campanha')!), [
    ['Black Friday', '2', '0', 'R$ 0,00'],
    ['Natal', '1', '0', 'R$ 0,00'],
  ]);

  const none = newDb();
  const other = await newClient(none);
  await addContact(none, other, '2026-11-23', { origem: 'site' });
  assert.match(section(await render(other, none), 'Por campanha')!, /Nenhum contato de anúncio neste período\./);
});

test('RES-04 AC19: o quadro Por etapa lista as etapas na ordem do funil e Sem etapa quando há', async () => {
  const db = newDb();
  const client = await newClient(db);
  const { funnelStages } = await import('../src/db/schema.js');
  const { eq } = await import('drizzle-orm');
  const [stage] = await db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id));
  await addContact(db, client, '2026-11-23', { stageId: stage!.id });
  await addContact(db, client, '2026-11-24', { stageId: stage!.id });
  await addContact(db, client, '2026-11-25');
  const page = await render(client, db);
  assert.deepEqual(rows(section(page, 'Por etapa do funil')!), [[stage!.name, '2'], ['Sem etapa', '1']]);
});

test('RES-04 AC20: loja sem etapas não mostra o quadro Por etapa', async () => {
  const db = newDb();
  const client = await newClient(db);
  const { funnelStages } = await import('../src/db/schema.js');
  await db.delete(funnelStages);
  await addContact(db, client, '2026-11-23');
  const page = await render(client, db);
  assert.equal(section(page, 'Por etapa do funil'), null);
  assert.ok(section(page, 'Por origem'));
});

test('RES-06 AC5: cada tabela fica dentro de table-wrap', async () => {
  const { db, client } = await store();
  for (const query of [{}, { atalho: '90' }]) {
    const page = await render(client, db, query);
    const tables = page.match(/<table/g)?.length ?? 0;
    assert.ok(tables >= 4, 'tabela do gráfico, origem, campanha e etapa');
    assert.equal(page.match(/<div class="table-wrap"><table/g)?.length, tables);
  }
});

async function renderWithAttendance(db: ReturnType<typeof newDb>, client: Client, mode: 'off' | 'metrics' | 'content' | 'omit' = 'metrics', query: Record<string, string> = {}): Promise<string> {
  const { attendanceReport } = await import('../src/services/attendance.js');
  const { addDays, fromLocal } = await import('../src/lib/time.js');
  const period = resolveResultsPeriod(query, TODAY);
  const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
  const attendance = mode === 'omit' ? null : await attendanceReport(db, client, range, fromLocal(TODAY, client.timezone, '12:00'));
  return norm(String(resultsPage(await resultsReport(db, client, period), client, period, attendance)));
}

async function attendanceStore() {
  const db = newDb();
  const base = await newClient(db);
  const client = await setConversationMode(db, base, 'metrics');
  await addConversation(db, client, '2026-11-24', [['c', 0], ['l', 3]]); // até 5 min
  await addConversation(db, client, '2026-11-25', [['c', 0], ['l', 60]]); // 30 min a 2 h
  await addConversation(db, client, '2026-11-25', [['c', 5]]); // sem resposta
  return { db, client };
}

test('RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento', async () => {
  const { db, client } = await attendanceStore();
  const page = await renderWithAttendance(db, client);
  const block = section(page, 'Atendimento')!;
  assert.ok(block);
  assert.equal(tile(block, 'Conversas atendidas'), '2');
  assert.equal(tile(block, 'Mediana da primeira resposta'), '32 min');
  assert.equal(tile(block, 'Sem resposta'), '1');
  assert.equal(tile(block, 'Conversas com follow-up'), '0');
});

test('RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem', async () => {
  const { db, client } = await attendanceStore();
  const block = section(await renderWithAttendance(db, client), 'Atendimento')!;
  assert.match(block, /Tempo da primeira resposta/);
  assert.deepEqual(rows(block), [
    ['Até 5 min', '1', '33%'],
    ['5 a 30 min', '0', '0%'],
    ['30 min a 2 h', '1', '33%'],
    ['Mais de 2 h', '0', '0%'],
    ['Sem resposta', '1', '33%'],
  ]);
});

test('tela: sem relatório de atendimento o bloco fica de fora', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-24');
  const page = await renderWithAttendance(db, client, 'omit');
  assert.equal(section(page, 'Atendimento'), null);
  assert.doesNotMatch(page, /Atendimento/);
});

test('RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela', async () => {
  const db = newDb();
  const client = await setConversationMode(db, await newClient(db), 'metrics');
  await addContact(db, client, '2026-11-24');
  const block = section(await renderWithAttendance(db, client), 'Atendimento')!;
  assert.match(block, /Nenhuma conversa registrada neste período\./);
  assert.equal(tile(block, 'Sem resposta'), null);
  assert.doesNotMatch(block, /<table/);
});

test('menu: Resultados fica entre Contatos e Funil e marca a página atual', async () => {
  const { panelNav } = await import('../src/views/panel.js');
  const labels = (nav: string) => [...nav.matchAll(/<a class="side-link[^"]*"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  const results = String(panelNav('resultados'));
  assert.deepEqual(labels(results), ['Contatos', 'Resultados', 'Funil', 'WhatsApp']);
  assert.match(results, /<a class="side-link active" href="\/painel\/resultados" aria-current="page">Resultados<\/a>/);
  assert.equal(results.match(/aria-current/g)?.length, 1);
  assert.doesNotMatch(String(panelNav('contatos')), /side-link active" href="\/painel\/resultados"/);
});

test('tela: o gráfico usa classes e nenhum estilo inline, que a política de segurança do app bloqueia', async () => {
  const { db, client } = await store();
  for (const query of [{}, { atalho: '90' }]) {
    const page = await render(client, db, query);
    assert.doesNotMatch(page, /\sstyle=/);
    assert.match(page, /<svg class="chart"/);
    assert.match(page, /<i class="swatch swatch-conversas"/);
    assert.match(page, /<i class="swatch swatch-vendas"/);
  }
});

test('RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta', async () => {
  const { db, client } = await attendanceStore(); // 3 conversas: 2 respondidas, 1 sem resposta
  const block = section(await renderWithAttendance(db, client), 'Atendimento')!;
  assert.equal(tile(block, 'Conversas atendidas'), '2');
  assert.equal(tile(block, 'Sem resposta'), '1');
  const none = newDb();
  const other = await setConversationMode(none, await newClient(none), 'metrics');
  await addConversation(none, other, '2026-11-25', [['c', 0]]); // só sem resposta
  assert.equal(tile(section(await renderWithAttendance(none, other), 'Atendimento')!, 'Conversas atendidas'), '0');
});
