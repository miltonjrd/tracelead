// The results screen and its api, against the production build.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { clients, contacts, funnelStages, sessions as sessionRows, users } from '../../src/db/schema.js';
import { createClient, createUser } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { localDate, addDays } from '../../src/lib/time.js';
import { periodCookieName } from '../../web/lib/period.js';
import { loadResults, type ResultsDto } from '../../src/services/resultsDto.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { addClick, addContact, addConversation, addSale, addSpend, setConversationMode, TZ } from '../resultsSeed.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  cookie = `sid=${await createSession(ctx.db, ctx.user.id)}`;
});
after(async () => {
  await bctx?.close();
  await browser?.close();
  await proxy.stop();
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
  // Every file of the screen, not only its route: no query, report, period rule or formatting of its own.
  const web = join(import.meta.dirname, '../../web');
  const screenFiles = readdirSync(join(web, 'app/painel/resultados')).map((f) => `app/painel/resultados/${f}`);
  assert.ok(screenFiles.length >= 4, screenFiles.join());
  const rule = /drizzle-orm|resultsReport|attendanceReport|countOverdueWaits|MAX_PERIOD_DAYS|Intl\.|toLocale|toFixed|formatMoney|formatSpan|formatDateBr/;
  for (const file of [...screenFiles, 'app/painel/api/resultados/route.ts', 'lib/period.ts']) {
    const source = readFileSync(join(web, file), 'utf8');
    assert.doesNotMatch(source, rule, file);
    // The memory of the period asks the service whether what it keeps is valid; nothing else resolves one.
    if (file !== 'lib/period.ts') assert.doesNotMatch(source, /resolveResultsPeriod/, file);
  }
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
  assert.match(html, /<i class="swatch swatch-conversas" aria-hidden="true">/);
  assert.match(html, /<i class="swatch swatch-vendas" aria-hidden="true">/);
  assert.match(html, /<div class="chart"><canvas role="img" aria-label="Conversas e vendas por dia">/);
  assert.equal(html.match(/<li class="bar-conversas">/g)?.length, 7);
  assert.equal(html.match(/<li class="bar-vendas">/g)?.length, 7);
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
  assert.doesNotMatch(empty, /<canvas|<table/);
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
  assert.doesNotMatch(html, /<table/);
  assert.equal(tile(html, 'Sem resposta'), null);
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
  for (const figure of ['12,34', '4.321', '57']) assert.ok(!seen.includes(`>${figure}<`) && !seen.includes(`R$ ${figure}`), figure);
});

test('NPS-01 AC4: acima de 31 dias o gráfico é por semana', async () => {
  const s = await shop();
  await addContact(ctx.db, s.client, day(40));
  const html = await s.screen('?atalho=90');
  assert.ok(headings(html).includes('Por semana'));
  assert.ok(html.match(/<table/g)!.length >= 4, 'tabela do gráfico, origem, campanha e etapa');
  assert.equal(html.match(/<div class="table-wrap"><table/g)?.length, html.match(/<table/g)?.length);
  assert.doesNotMatch(html, /\sstyle=/);
  assert.match(html, /aria-label="Conversas e vendas por semana"/);
});

test('NPS-01 AC4: conversa sem resposta há menos de 24 h aparece no aviso do Atendimento', async () => {
  const s = await shop();
  await setConversationMode(ctx.db, s.client, 'metrics');
  await addConversation(ctx.db, s.client, day(0), [['c', 0]]);
  assert.match(await s.screen(), />1 conversa\(s\) ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas\.</);
});

// ---- changing the period in the browser ----

let browser: Browser;
let bctx: BrowserContext;
let page: Page;
let problems: string[] = [];
let asked: { search: string; at: number }[] = [];
let shopper: Awaited<ReturnType<typeof shop>>;

const br = (d: string) => d.split('-').reverse().join('/');
const range = (de: string, ate: string) => `De ${br(de)} a ${br(ate)}.`;

/** A store with one contact in each of today, yesterday, 3, 20 and 60 days ago, and its sales and chats. */
async function seeded() {
  const s = await shop('Loja do Período');
  const client = await setConversationMode(ctx.db, s.client, 'metrics');
  for (const [back, origem] of [[0, 'site'], [1, 'maps'], [3, 'indicacao'], [20, 'anuncio'], [60, 'passou_na_frente']] as const) {
    const id = await addContact(ctx.db, client, day(back), { origem, status: back === 1 ? 'vendeu' : 'aberto' });
    if (back === 1) await addSale(ctx.db, client, id, day(back), 10_000);
    await addConversation(ctx.db, client, day(back), [['c', 0], ['l', 3]]);
  }
  return s;
}

beforeEach(async (t) => {
  if (!/^NPS-0(1 AC([5-9]|10)|2 AC)/.test(t.name)) return;
  browser ??= await chromium.launch();
  shopper ??= await seeded();
  await bctx?.close();
  bctx = await browser.newContext();
  await bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, await ownerOf(shopper.client.id)), url: proxy.url }]);
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  page = await bctx.newPage();
  problems = [];
  asked = [];
  page.on('pageerror', (e) => void problems.push(e.message));
  page.on('console', (m) => void (m.type() === 'error' && /CSP|hydrat/i.test(m.text()) && problems.push(m.text())));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname === '/painel/api/resultados') asked.push({ search: url.search, at: Date.now() });
  });
});

const ownerOf = async (clientId: number) => (await ctx.db.select().from(users).where(eq(users.clientId, clientId)))[0]!.id;

async function open(query = '') {
  await page.goto(`${proxy.url}/painel/resultados${query}`, { waitUntil: 'networkidle' });
  await page.evaluate('window.sameDocument = true');
}
const notReloaded = async () => assert.equal(await page.evaluate('window.sameDocument === true'), true, 'a página não recarregou');
const search = () => new URL(page.url()).search;
const shortcut = (label: string) => page.locator('.segmented a', { hasText: new RegExp(`^${label}$`) });
const text = (value: string) => page.getByText(value, { exact: true }).waitFor();
/** Everything the screen says about its period. */
async function shown() {
  return {
    atalho: await page.locator('.segmented a.active').allTextContents(),
    rotulo: await page.locator('.period-form + p').textContent(),
    de: await page.locator('input[name="de"]').inputValue(),
    ate: await page.locator('input[name="ate"]').inputValue(),
    cartoes: await page.locator('.tile-value').allTextContents(),
    barras: await page.locator('li.bar-conversas').count(),
    origens: await page.locator('.section-title:text-is("Por origem") + .table-wrap tbody td:first-child').allTextContents(),
  };
}
const conversas = async () => (await shown()).cartoes[0];

test('NPS-01 AC5: Hoje, Ontem, 7, 30, 90 dias e "Ver" atualizam a tela toda sem recarregar', async () => {
  await open();
  const seven = await shown();
  assert.deepEqual([seven.atalho, seven.cartoes[0], seven.barras], [['7 dias'], '3', 7]);
  for (const [label, de, ate, total, bars, origens] of [
    ['Hoje', day(0), day(0), '1', 1, ['Site']],
    ['Ontem', day(1), day(1), '1', 1, ['Google Maps']],
    ['30 dias', day(29), day(0), '4', 30, ['Anúncio', 'Google Maps', 'Indicação', 'Site']],
    ['90 dias', day(89), day(0), '5', null, ['Anúncio', 'Google Maps', 'Indicação', 'Passou na frente', 'Site']],
    ['7 dias', day(6), day(0), '3', 7, ['Google Maps', 'Indicação', 'Site']],
  ] as const) {
    await shortcut(label).click();
    await text(range(de, ate));
    const now = await shown();
    assert.deepEqual([now.atalho, now.de, now.ate, now.cartoes[0]], [[label], de, ate, total], label);
    if (bars) assert.equal(now.barras, bars, label);
    assert.deepEqual([...now.origens].sort(), [...origens].sort(), label);
    // The attendance cards follow the period too.
    assert.equal(now.cartoes[7], total, label);
  }
  await page.locator('input[name="de"]').fill(day(25));
  await page.locator('input[name="ate"]').fill(day(2));
  await page.getByRole('button', { name: 'Ver' }).click();
  await text(range(day(25), day(2)));
  const custom = await shown();
  assert.deepEqual([custom.atalho, custom.de, custom.ate, custom.cartoes[0], custom.cartoes[1]], [[], day(25), day(2), '2', '0']);
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPS-01 AC6: o endereço passa a trazer o atalho ou as datas do período mostrado', async () => {
  await open();
  await shortcut('30 dias').click();
  await text(range(day(29), day(0)));
  assert.equal(search(), '?atalho=30');
  await page.locator('input[name="de"]').fill(day(10));
  await page.getByRole('button', { name: 'Ver' }).click();
  await text(range(day(10), day(0)));
  assert.equal(search(), `?de=${day(10)}&ate=${day(0)}`);
  // An inverted pair shows the last 7 days with the notice, and the address is of what is shown.
  await page.locator('input[name="de"]').fill(day(1));
  await page.locator('input[name="ate"]').fill(day(5));
  await page.getByRole('button', { name: 'Ver' }).click();
  await text('A data inicial vem depois da final. Mostrando os últimos 7 dias.');
  assert.equal(search(), '?atalho=7');
  await notReloaded();
});

test('NPS-01 AC7: voltar e avançar mostram o período do endereço', async () => {
  await open('?atalho=7');
  await shortcut('30 dias').click();
  await text(range(day(29), day(0)));
  await shortcut('Hoje').click();
  await text(range(day(0), day(0)));
  await page.goBack();
  await text(range(day(29), day(0)));
  assert.deepEqual([search(), (await shown()).atalho, await conversas()], ['?atalho=30', ['30 dias'], '4']);
  await page.goBack();
  await text(range(day(6), day(0)));
  assert.deepEqual([search(), (await shown()).atalho, await conversas()], ['?atalho=7', ['7 dias'], '3']);
  await page.goForward();
  await text(range(day(29), day(0)));
  assert.deepEqual([search(), (await shown()).atalho, await conversas()], ['?atalho=30', ['30 dias'], '4']);
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPS-01 AC8: a leitura que falha mantém a tela e o endereço, sem mensagem, e repete a cada 5 segundos', async () => {
  // The browser's clock is the test's: the interval is exact whatever the load of the machine.
  await page.clock.install();
  await open('?atalho=7');
  await page.clock.pauseAt(Date.now() + 60_000);
  /** Waits in real time for the request, and for the screen to deal with its answer. */
  const asks = async (n: number) => {
    for (let i = 0; calls < n && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(calls, n);
  };
  const before = await shown();
  const body = await page.locator('main').innerText();
  let calls = 0;
  await page.route('**/painel/api/resultados*', (route) => {
    calls++;
    if (calls === 1) return route.abort();
    if (calls === 2) return route.fulfill({ status: 500, body: 'erro' });
    return route.continue();
  });
  await shortcut('30 dias').click();
  await asks(1);
  assert.deepEqual(await shown(), before);
  assert.equal(await page.locator('main').innerText(), body, 'nenhuma mensagem');
  assert.equal(search(), '?atalho=7');
  await page.clock.runFor(4_900);
  await asks(1);
  await page.clock.runFor(100);
  await asks(2);
  assert.deepEqual(await shown(), before);
  assert.equal(await page.locator('main').innerText(), body, 'nenhuma mensagem');
  assert.equal(search(), '?atalho=7');
  await page.clock.runFor(4_900);
  await asks(2);
  await page.clock.runFor(100);
  await text(range(day(29), day(0)));
  assert.equal(search(), '?atalho=30');
  assert.equal(await conversas(), '4');
  assert.deepEqual(asked.map((a) => a.search), ['?atalho=30', '?atalho=30', '?atalho=30']);
  await notReloaded();
});

test('NPS-01 AC9: escolher outro período abandona a leitura pendente ou falhando', async () => {
  await open('?atalho=7');
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/painel/api/resultados?atalho=30', async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await page.route('**/painel/api/resultados?atalho=90', (route) => route.abort());
  await shortcut('30 dias').click();
  await shortcut('Hoje').click();
  await text(range(day(0), day(0)));
  release();
  await page.waitForTimeout(500);
  assert.deepEqual([(await shown()).atalho, search()], [['Hoje'], '?atalho=hoje']);
  // Now one that keeps failing: the retries stop with the next choice.
  await shortcut('90 dias').click();
  await page.waitForTimeout(500);
  await shortcut('Ontem').click();
  await text(range(day(1), day(1)));
  const count = asked.length;
  await page.waitForTimeout(5_500);
  assert.equal(asked.length, count, 'a leitura abandonada não é repetida');
  assert.deepEqual([(await shown()).atalho, search()], [['Ontem'], '?atalho=ontem']);
  await page.goBack();
  await text(range(day(0), day(0)));
});

test('NPS-01 AC10: a sessão que não vale mais na leitura de um período leva a /login', async () => {
  await open();
  await ctx.db.delete(sessionRows).where(eq(sessionRows.userId, await ownerOf(shopper.client.id)));
  await shortcut('30 dias').click();
  await page.waitForURL('**/login');
});

// ---- the remembered period ----

const mine = () => periodCookieName(shopper.client.id);
/** The value this store keeps in the browser, as `proxy.ts` will read it. */
async function kept(name = mine()) {
  const cookie = (await bctx.cookies(proxy.url + '/painel')).find((c) => c.name === name);
  return cookie ? decodeURIComponent(cookie.value) : null;
}
const keep = (value: string, name = mine()) => bctx.addCookies([{ name, value: encodeURIComponent(value), domain: '127.0.0.1', path: '/painel' }]);
/** The cookie is written after the screen paints. */
async function keptIs(value: string) {
  for (let i = 0; i < 50 && (await kept()) !== value; i++) await page.waitForTimeout(100);
  assert.equal(await kept(), value);
}

test('NPS-02 AC1: o atalho é guardado como atalho, o "Ver" como datas, e o período com aviso não é guardado', async () => {
  await open();
  await keptIs('atalho=7');
  await shortcut('30 dias').click();
  await keptIs('atalho=30');
  await page.locator('input[name="de"]').fill(day(10));
  await page.locator('input[name="ate"]').fill(day(2));
  await page.getByRole('button', { name: 'Ver' }).click();
  await keptIs(`de=${day(10)}&ate=${day(2)}`);
  await page.locator('input[name="de"]').fill(day(1));
  await page.locator('input[name="ate"]').fill(day(5));
  await page.getByRole('button', { name: 'Ver' }).click();
  await text('A data inicial vem depois da final. Mostrando os últimos 7 dias.');
  await page.waitForTimeout(300);
  assert.equal(await kept(), `de=${day(10)}&ate=${day(2)}`);
  await open(`?de=${day(800)}&ate=${day(0)}`);
  await page.waitForTimeout(300);
  assert.equal(await kept(), `de=${day(10)}&ate=${day(2)}`);
  const cookie = (await bctx.cookies(proxy.url + '/painel')).find((c) => c.name === mine())!;
  assert.equal(cookie.path, '/painel');
  assert.equal(cookie.sameSite, 'Lax');
  assert.ok(cookie.expires > Date.now() / 1000 + 300 * 24 * 60 * 60);
});

test('NPS-02 AC2: sem parâmetros, o atalho guardado é contado a partir de hoje no fuso da loja e vai ao endereço', async () => {
  await keep('atalho=30');
  await open();
  assert.equal(search(), '?atalho=30');
  assert.deepEqual([(await shown()).atalho, (await shown()).de, (await shown()).ate], [['30 dias'], day(29), day(0)]);
  // The day of a store far from Sao Paulo: the shortcut counts from it, not from the server's.
  const far = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].find((tz) => localDate(Date.now(), tz) !== localDate(Date.now(), TZ))!;
  await ctx.db.update(clients).set({ timezone: far }).where(eq(clients.id, shopper.client.id));
  try {
    await keep('atalho=hoje');
    await open();
    assert.equal(search(), '?atalho=hoje');
    assert.equal((await shown()).de, localDate(Date.now(), far));
  } finally {
    await ctx.db.update(clients).set({ timezone: TZ }).where(eq(clients.id, shopper.client.id));
  }
});

test('NPS-02 AC3: sem parâmetros, as datas guardadas voltam iguais e vão ao endereço', async () => {
  await keep(`de=${day(25)}&ate=${day(2)}`);
  await open();
  assert.equal(search(), `?de=${day(25)}&ate=${day(2)}`);
  const now = await shown();
  assert.deepEqual([now.atalho, now.de, now.ate, now.cartoes[0]], [[], day(25), day(2), '2']);
  const res = await get('/painel/resultados', { cookie: `sid=${await createSession(ctx.db, await ownerOf(shopper.client.id))}; ${mine()}=${encodeURIComponent('atalho=90')}` });
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), '/painel/resultados?atalho=90');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('NPS-02 AC4: o período do endereço vale e o guardado é ignorado', async () => {
  await keep('atalho=90');
  await open('?atalho=ontem');
  assert.deepEqual([search(), (await shown()).atalho], ['?atalho=ontem', ['Ontem']]);
  await keep('atalho=90');
  await open(`?de=${day(10)}&ate=${day(2)}`);
  assert.deepEqual([(await shown()).de, (await shown()).ate], [day(10), day(2)]);
});

test('NPS-02 AC5: valor guardado inválido mostra os últimos 7 dias, sem erro', async () => {
  for (const value of ['lixo', 'atalho=14', `de=${day(1)}&ate=${day(5)}`, '']) {
    await keep(value);
    await open();
    assert.deepEqual([search(), (await shown()).atalho, await page.locator('.flash-erro:not(.sound-blocked)').count()], ['', ['7 dias'], 0], value);
  }
  await bctx.addCookies([{ name: mine(), value: '%E0%A4%A', domain: '127.0.0.1', path: '/painel' }]);
  await open();
  assert.deepEqual((await shown()).atalho, ['7 dias']);
});

test('NPS-02 AC5: com os cookies bloqueados a tela mostra 7 dias e troca de período, sem erro', async () => {
  await bctx.addInitScript(`Object.defineProperty(document, 'cookie', { get: () => '', set: () => { throw new DOMException('bloqueado', 'SecurityError'); } })`);
  await open();
  assert.deepEqual((await shown()).atalho, ['7 dias']);
  await shortcut('30 dias').click();
  await text(range(day(29), day(0)));
  assert.equal(await kept(), null);
  await open();
  assert.deepEqual([search(), (await shown()).atalho], ['', ['7 dias']]);
  assert.deepEqual(problems, []);
});

test('NPS-02 AC6: outra loja no mesmo navegador não recebe o período da primeira', async () => {
  await open('?atalho=30');
  await keptIs('atalho=30');
  const other = await shop('Outra do Período');
  await bctx.addCookies([{ name: 'sid', value: other.sid.slice('sid='.length), url: proxy.url }]);
  await open();
  assert.equal(search(), '');
  assert.deepEqual(await page.locator('.segmented a.active').allTextContents(), ['7 dias']);
  assert.equal(await kept(), 'atalho=30', 'o cookie da primeira continua dela');
});

// ---- the screen in the panel, behind the proxy ----

test('NPS-06 AC1: sem sessão de loja a tela redireciona para o login ou para o admin, sem dados da loja', async () => {
  const anonymous = await get('/painel/resultados', {});
  assert.deepEqual([anonymous.status, anonymous.headers.get('location')], [303, '/login']);
  const admin = ctx.db.$client.prepare("select id from users where username = 'admin'").get() as { id: number };
  const res = await get('/painel/resultados?atalho=30', { cookie: `sid=${await createSession(ctx.db, admin.id)}` });
  assert.deepEqual([res.status, res.headers.get('location')], [303, '/admin']);
  assert.doesNotMatch(await res.text(), /Loja Teste|tile-value/);
});

test('NPS-06 AC6: o menu da tela marca Resultados e traz o contador da loja com alerta', async () => {
  const s = await shop('Loja com Alerta');
  await alertStore(ctx.db, s.client);
  for (let i = 0; i < 2; i++) await addLead(ctx.db, s.client, [['c', Date.now() - 60 * MIN - i * MIN]]);
  const html = await s.screen();
  const nav = html.match(/<nav class="side-nav"[^>]*>[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...nav.matchAll(/<a class="side-link( active)?"[^>]*>([A-Za-z]+)/g)].map((m) => [m[2], !!m[1]]), [
    ['Contatos', false], ['Resultados', true], ['Funil', false], ['WhatsApp', false],
  ]);
  assert.match(nav, /aria-current="page"[^>]*>Resultados</);
  assert.match(nav, /data-alert-feed="\/painel\/sem-resposta"/);
  assert.match(nav, /<span id="alert-count" class="count alert-count">2<\/span>/);
});

test('NPS-01 AC5: com o app.css do Fastify na frente a tela abre estilizada, sem violação de CSP', async () => {
  await open();
  assert.equal(await page.locator('.shell').evaluate((el) => getComputedStyle(el).display), 'grid');
  // The canvas was painted: some pixel has the colour of the conversations bars.
  await page.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.chart canvas')!;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4) if (data[i] === 74 && data[i + 1] === 134 && data[i + 2] === 216) return true;
    return false;
  });
  assert.deepEqual(problems, []);
});
