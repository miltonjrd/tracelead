// The results screen and its api, against the production build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, funnelStages } from '../../src/db/schema.js';
import { createClient, createUser } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { localDate, addDays } from '../../src/lib/time.js';
import { loadResults, type ResultsDto } from '../../src/services/resultsDto.js';
import { addClick, addContact, addConversation, addSale, addSpend, setConversationMode, TZ } from '../resultsSeed.js';
import { seed, startNext } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  cookie = `sid=${await createSession(ctx.db, ctx.user.id)}`;
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const day = (back: number) => addDays(localDate(Date.now(), TZ), -back);
const get = (path: string, headers: Record<string, string> = { cookie }) => fetch(`${next.url}${path}`, { redirect: 'manual', headers });
const card = (dto: ResultsDto, rotulo: string) => dto.cartoes.find((c) => c.rotulo === rotulo)?.valor;

test('NPS-01 AC3: a API de Resultados devolve o que loadResults devolve, e web/ não repete as regras', async () => {
  const sold = await addContact(ctx.db, ctx.client, day(2), { status: 'vendeu', origem: 'site' });
  await addSale(ctx.db, ctx.client, sold, day(2), 12_300);
  await addContact(ctx.db, ctx.client, day(20));
  for (const query of ['', '?atalho=30', `?de=${day(25)}&ate=${day(10)}`, `?de=${day(1)}&ate=${day(5)}`]) {
    const res = await get(`/painel/api/resultados${query}`);
    assert.equal(res.status, 200, query);
    assert.match(res.headers.get('content-type')!, /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const expected = await loadResults(ctx.db, ctx.client, Object.fromEntries(new URLSearchParams(query)));
    assert.deepEqual(await res.json(), JSON.parse(JSON.stringify(expected)), query);
  }
  const route = readFileSync(join(import.meta.dirname, '../../web/app/painel/api/resultados/route.ts'), 'utf8');
  assert.doesNotMatch(route, /drizzle-orm|resolveResultsPeriod|resultsReport|attendanceReport|countOverdueWaits/);
});

test('NPS-06 AC2: sem sessão válida de loja a API de Resultados responde 401 em JSON com no-store', async () => {
  const admin = ctx.db.$client.prepare("select id from users where username = 'admin'").get() as { id: number };
  for (const headers of [{}, { cookie: 'sid=desconhecido' }, { cookie: `sid=${await createSession(ctx.db, admin.id)}` }]) {
    const res = await get('/painel/api/resultados?atalho=30', headers as Record<string, string>);
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('location'), null);
    assert.deepEqual(Object.keys((await res.json()) as object), ['erro']);
  }
});

test('NPS-06 AC4: a API de Resultados identifica a loja só pela sessão', async () => {
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  for (let i = 0; i < 5; i++) await addContact(ctx.db, other, day(1), { origem: 'maps' });
  const res = await get(`/painel/api/resultados?clientId=${other.id}&client_id=${other.id}&loja=${other.id}`, { cookie, 'x-client-id': String(other.id) });
  const dto = (await res.json()) as ResultsDto;
  assert.equal(card(dto, 'Conversas'), card(await loadResults(ctx.db, ctx.client, {}), 'Conversas'));
  assert.ok(!dto.origens.some((o) => o.nome === 'Google Maps'));
});

// ---- the screen ----

/** A store of its own, so each case counts only what it adds, and the HTML a person sees of its screen. */
let stores = 0;
async function shop(name = 'Loja de Resultados') {
  const client = await createClient(ctx.db, { name: `${name} ${++stores}` });
  const user = await createUser(ctx.db, { username: `r${stores}`, password: 'senha-123456', role: 'client', clientId: client.id });
  const sid = `sid=${await createSession(ctx.db, user.id)}`;
  const screen = async (query = '') => {
    const res = await get(`/painel/resultados${query}`, { cookie: sid });
    assert.equal(res.status, 200);
    return (await res.text()).replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
  };
  return { client, sid, screen };
}

const tile = (html: string, label: string) =>
  html.match(new RegExp(`<span class="tile-label">${label}</span><span class="tile-value">([^<]*)</span>`))?.[1] ?? null;
const headings = (html: string) => [...html.matchAll(/<h([123])[^>]*>([^<]*)<\/h\1>/g)].map((m) => m[2]);
/** Text of each cell, row by row, of the first table after the heading `title`. */
function rows(html: string, title: string): string[][] {
  const part = html.slice(html.indexOf(`>${title}</h`));
  const body = part.slice(part.indexOf('<tbody>'), part.indexOf('</tbody>'));
  return [...body.matchAll(/<tr>(.*?)<\/tr>/g)].map((m) => [...m[1]!.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((c) => c[1]!));
}

test('NPS-01 AC4: o HTML já traz período, cartões, gráfico, quebras e atendimento, na ordem das capturas', async () => {
  const s = await shop();
  const client = await setConversationMode(ctx.db, s.client, 'metrics');
  const [stage] = await ctx.db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id));
  const a = await addContact(ctx.db, client, day(1), { status: 'vendeu', stageId: stage!.id, campanha: 'moveis' });
  await addSale(ctx.db, client, a, day(1), 25_000);
  await addContact(ctx.db, client, day(2), { origem: 'site' });
  await addConversation(ctx.db, client, day(2), [['c', 0], ['l', 3]]);
  const html = await s.screen();
  assert.match(html, /<title>Resultados · TraceLead<\/title>/);
  assert.deepEqual(headings(html), ['Resultados', 'Por dia', 'Por origem', 'Por campanha', 'Por etapa do funil', 'Atendimento', 'Tempo da primeira resposta']);
  const shortcuts = [...html.slice(html.indexOf('class="segmented"')).split('</div>')[0]!.matchAll(/<a class="([^"]*)" href="([^"]*)">([^<]*)<\/a>/g)];
  assert.deepEqual(shortcuts.map((m) => [m[3], m[2], m[1]]), [
    ['Hoje', '/painel/resultados?atalho=hoje', ''],
    ['Ontem', '/painel/resultados?atalho=ontem', ''],
    ['7 dias', '/painel/resultados?atalho=7', 'active'],
    ['30 dias', '/painel/resultados?atalho=30', ''],
    ['90 dias', '/painel/resultados?atalho=90', ''],
  ]);
  assert.match(html, new RegExp(`name="de"[^>]*value="${day(6)}"`));
  assert.match(html, new RegExp(`name="ate"[^>]*value="${day(0)}"`));
  const br = (d: string) => d.split('-').reverse().join('/');
  assert.ok(html.includes(`De ${br(day(6))} a ${br(day(0))}.`));
  assert.deepEqual([...html.matchAll(/class="tile-label">([^<]*)</g)].map((m) => m[1]).slice(0, 7), [
    'Conversas', 'Vendas', 'Valor vendido', 'Ticket médio', 'Maior venda', 'Taxa de conversão', 'Não comprou',
  ]);
  assert.equal(tile(html, 'Conversas'), '2');
  assert.equal(tile(html, 'Valor vendido'), 'R$ 250,00');
  assert.equal(tile(html, 'Taxa de conversão'), '50,0%');
  assert.ok(html.includes('1 contato(s) deste período ainda sem marcação'));
  assert.match(html, /<svg class="chart" viewBox="0 0 420 200" role="img" aria-label="Conversas e vendas por dia">/);
  assert.equal(html.match(/class="bar bar-conversas"/g)?.length, 7);
  assert.equal(html.match(/class="bar bar-vendas"/g)?.length, 7);
  assert.ok(html.includes('<summary>Ver os números em tabela</summary>'));
  assert.equal(html.match(/<div class="table-wrap"><table/g)?.length, html.match(/<table/g)?.length);
  assert.doesNotMatch(html, /\sstyle=/);
  assert.deepEqual(rows(html, 'Por origem'), [['Anúncio', '1', '1', 'R$ 250,00'], ['Site', '1', '0', 'R$ 0,00']]);
  assert.deepEqual(rows(html, 'Por campanha'), [['moveis', '1', '1', 'R$ 250,00']]);
  assert.deepEqual(rows(html, 'Por etapa do funil'), [[stage!.name, '1'], ['Sem etapa', '1']]);
  assert.equal(tile(html, 'Conversas atendidas'), '1');
  assert.deepEqual(rows(html, 'Tempo da primeira resposta')[0], ['Até 5 min', '1', '100%']);
  assert.ok(html.includes('Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.'));
});

test('NPS-01 AC4: avisos de período invertido e acima do limite', async () => {
  const s = await shop();
  const inverted = await s.screen(`?de=${day(1)}&ate=${day(5)}`);
  assert.match(inverted, /<p class="flash flash-erro" role="alert">A data inicial vem depois da final\. Mostrando os últimos 7 dias\.<\/p>/);
  const long = await s.screen(`?de=${day(800)}&ate=${day(0)}`);
  assert.ok(long.includes(`O período máximo é de 366 dias. Mostrando os 366 dias até ${day(0).split('-').reverse().join('/')}.`));
  assert.doesNotMatch(await s.screen('?atalho=30'), /class="flash flash-erro" role="alert">/);
});

test('NPS-01 AC4: estados vazios, sem campanha, sem etapas e análise desligada', async () => {
  const s = await shop();
  const empty = await s.screen();
  assert.ok(empty.includes('Nenhuma conversa nem venda neste período.'));
  assert.doesNotMatch(empty, /<svg class="chart"|<table/);
  assert.deepEqual(headings(empty), ['Resultados']);
  assert.equal(tile(empty, 'Conversas'), '0');
  assert.equal(tile(empty, 'Ticket médio'), '—');

  await ctx.db.delete(funnelStages).where(eq(funnelStages.clientId, s.client.id));
  await addContact(ctx.db, s.client, day(1), { origem: 'site' });
  await addConversation(ctx.db, s.client, day(1), [['c', 0], ['l', 2]]); // registrada, mas a análise está desligada
  const off = await s.screen();
  assert.ok(off.includes('Nenhum contato de anúncio neste período.'));
  assert.deepEqual(headings(off), ['Resultados', 'Por dia', 'Por origem', 'Por campanha']);
  assert.doesNotMatch(off, /Atendimento/);

  const quiet = await shop();
  await setConversationMode(ctx.db, quiet.client, 'metrics');
  const html = await quiet.screen();
  assert.deepEqual(headings(html), ['Resultados', 'Atendimento']);
  assert.ok(html.includes('Nenhuma conversa registrada neste período.'));
});

test('NPS-01 AC4: a página, dados para o navegador inclusive, não traz gasto, nome, telefone nem a outra loja', async () => {
  const s = await shop();
  const client = await setConversationMode(ctx.db, s.client, 'content');
  await addSpend(ctx.db, client, day(1), '111', 'Campanha Pesquisa');
  const click = await addClick(ctx.db, client, { campaignId: '111' });
  const c = await addContact(ctx.db, client, day(1), { clickId: click, status: 'vendeu', name: 'Maria Silva Souza' });
  await addSale(ctx.db, client, c, day(1), 25_000);
  await addConversation(ctx.db, client, day(1), [['c', 0], ['l', 2]]);
  const other = await shop('Loja Vizinha');
  await addContact(ctx.db, other.client, day(1), { origem: 'maps' });
  const [row] = await ctx.db.select().from(contacts).where(eq(contacts.clientId, client.id));
  const raw = await (await get('/painel/resultados', { cookie: s.sid })).text();
  assert.ok(raw.includes('Campanha Pesquisa'));
  const seen = await s.screen();
  assert.doesNotMatch(seen, /gasto|custo|cliques|impress|retorno|investimento/i);
  for (const secret of ['Maria', row!.phone, row!.phone.slice(-8), '4321', 'Loja Vizinha', 'Google Maps']) assert.ok(!raw.includes(secret), secret);
});

test('NPS-01 AC4: acima de 31 dias o gráfico é por semana', async () => {
  const s = await shop();
  await addContact(ctx.db, s.client, day(40));
  const html = await s.screen('?atalho=90');
  assert.ok(headings(html).includes('Por semana'));
  assert.match(html, /aria-label="Conversas e vendas por semana"/);
});

