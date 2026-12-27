// The contact list page of the production build, in a real browser (`npx playwright install chromium` once).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'node:http';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { contacts, sales } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createSession } from '../../src/services/auth.js';
import { createStage } from '../../src/services/funnel.js';
import { listPanel, parsePanelQuery } from '../../src/services/panel.js';
import { listen, seed, startNext, startProxy } from './harness.js';
import { choose, chosen } from './select.js';

const TOKEN = 'token-dos-contatos';
const UNAVAILABLE = 'Não foi possível consultar o WhatsApp. Tente de novo em instantes.';
const OFF = 'WhatsApp desconectado. Conecte para receber novos contatos';
const HOUR = 3_600_000;

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let api: Awaited<ReturnType<typeof startInternalApi>>;
let apiPort: number;
let browser: Browser;
let bctx: BrowserContext;
let page: Page;
let problems: string[] = [];

const startApi = async (port: number) =>
  (api = await startInternalApi({ token: TOKEN, port, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, logger: false }));

before(async () => {
  ctx = await seed();
  await startApi(0);
  apiPort = (api!.server.address() as { port: number }).port;
  next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${apiPort}` });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
beforeEach(async () => {
  await bctx?.close();
  await ctx.db.delete(sales);
  await ctx.db.delete(contacts);
  await connectWhatsapp();
  bctx = await browser.newContext();
  await bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, ctx.user.id), url: proxy.url }]);
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  page = await bctx.newPage();
  problems = [];
  page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await api?.close();
  await ctx.app.close();
  ctx.db.$client.close();
});

async function connectWhatsapp() {
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
}

let seq = 0;
type Contact = typeof contacts.$inferInsert;
async function addContact(over: Partial<Contact> = {}) {
  const at = over.firstMessageAt ?? Date.now() - 60_000 - seq * 1000;
  const [row] = await ctx.db
    .insert(contacts)
    .values({ clientId: ctx.client.id, phone: `+55119${String(++seq).padStart(8, '0')}`, name: `Contato ${seq}`, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'anuncio', ...over })
    .returning();
  return row!;
}

/** Opens the list and waits until the browser has taken over the page. */
async function open(path = '/painel?q=') {
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
}
const names = () => page.locator('.contact-row td:first-child strong').allTextContents();
const empty = () => page.locator('#painel-lista .empty').textContent();

test('NPC-01 AC1: a página traz cabeçalho, chip, filtros, contatos e Marcados com os textos da captura, sem violação de CSP', async () => {
  const stage = await createStage(ctx.db, ctx.client.id, 'Etapa A');
  await addContact({ name: 'Bruno Nunes', stageId: stage.id });
  const sold = await addContact({ name: 'Paulo Reis', status: 'vendeu', statusAt: Date.now() });
  await ctx.db.insert(sales).values({ clientId: ctx.client.id, contactId: sold.id, valorCentavos: 15000, soldAt: Date.now(), marcadoPor: ctx.user.id, createdAt: Date.now(), updatedAt: Date.now() });
  // The first reading is already in the HTML, before any script runs.
  const html = await (await page.request.get(`${proxy.url}/painel?q=`)).text();
  assert.match(html, /Bruno Nunes/);
  assert.doesNotMatch(html, /\sstyle="/);
  await open();
  assert.equal(await page.title(), 'Contatos · TraceLead');
  assert.equal(await page.locator('h1').textContent(), 'Contatos');
  assert.equal(await page.locator('.store-name').textContent(), ctx.client.name);
  assert.match((await page.locator('.topbar-date').textContent())!, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.equal(await page.locator('header .chip').textContent(), 'WhatsApp conectado');
  assert.deepEqual(await page.locator('.section-title').allTextContents(), ['Contatos 1', 'Marcados hoje 1']);
  assert.deepEqual(await page.locator('.contacts th').allTextContents(), ['Contato', 'Origem', 'Etapa', 'Data de contato', 'Ação']);
  assert.deepEqual(await names(), ['Bruno Nunes']);
  assert.match((await page.locator('.ledger-row').textContent())!, /Paulo ReisVendeu R\$\s150,00Desfazer/);
  assert.match((await page.locator('.ledger-total').textContent())!, /Total do dia · 1 vendaR\$\s150,00/);
  assert.equal(await page.locator('.side-link.active').textContent(), 'Contatos');
  // "Orçamento" is a funnel stage like any other: no button or list of its own.
  assert.equal(await page.getByRole('button', { name: /orçamento/i }).count(), 0);
  assert.doesNotMatch((await page.locator('#painel-lista').textContent())!, /Orçamentos/);
  assert.deepEqual(problems, []);
});

test('NPC-01 AC3: a tela lista os contatos que listPanel devolve para a mesma consulta', async () => {
  await addContact({ name: 'Maria Souza', origem: 'site' });
  await addContact({ name: 'Maria Lima', origem: 'maps' });
  await addContact({ name: 'João', origem: 'site' });
  await open('/painel?q=maria&origem=site');
  const expected = await listPanel(ctx.db, ctx.client, Date.now(), parsePanelQuery({ q: 'maria', origem: 'site' }));
  assert.deepEqual(await names(), expected.pendentes.map((r) => r.contact.name));
  assert.deepEqual(await names(), ['Maria Souza']);
});

test('NPC-01 AC4: busca, origem, etapa, atalho e De/até listam só os que casam e ficam no endereço', { timeout: 60_000 }, async () => {
  const stage = await createStage(ctx.db, ctx.client.id, 'Etapa B');
  const noonYesterday = Date.now() - 24 * HOUR;
  await addContact({ name: 'Ana', origem: 'site', stageId: stage.id });
  await addContact({ name: 'Beto', origem: 'maps' });
  await addContact({ name: 'Caio', origem: 'maps', firstMessageAt: noonYesterday });
  await open();
  const param = (name: string) => new URL(page.url()).searchParams.get(name);
  const go = async (act: () => Promise<unknown>) => {
    const before = page.url();
    await act();
    await page.waitForURL((url) => url.href !== before);
    await page.waitForLoadState('networkidle');
  };
  await page.getByLabel('Pesquisar contatos').fill('an');
  await go(() => page.getByRole('button', { name: 'Pesquisar' }).click());
  assert.equal(param('q'), 'an');
  assert.deepEqual(await names(), ['Ana']);
  await go(() => page.getByRole('link', { name: 'Limpar' }).click());
  await go(() => choose(page.getByLabel('Filtrar por origem'), 'maps'));
  assert.equal(param('origem'), 'maps');
  assert.deepEqual(await names(), ['Beto', 'Caio']);
  await go(() => page.getByRole('link', { name: 'Ontem' }).click());
  assert.equal(param('de'), param('ate'));
  assert.equal(param('origem'), 'maps', 'o atalho mantém os outros filtros');
  assert.deepEqual(await names(), ['Caio']);
  assert.equal(await page.locator('.period-link.active').textContent(), 'Ontem');
  const yesterday = param('de')!;
  await go(() => page.getByRole('link', { name: 'Limpar' }).click());
  assert.equal(await page.getByLabel('De', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Personalizado' }).click();
  await page.getByLabel('De', { exact: true }).fill(yesterday);
  await page.getByLabel('até').fill(yesterday);
  await go(() => page.getByRole('button', { name: 'Ver', exact: true }).click());
  assert.deepEqual([param('de'), param('ate')], [yesterday, yesterday]);
  assert.deepEqual(await names(), ['Caio']);
  await go(() => page.getByRole('link', { name: 'Limpar' }).click());
  await go(() => choose(page.getByLabel('Filtrar por etapa'), String(stage.id)));
  assert.equal(param('etapa'), String(stage.id));
  assert.deepEqual(await names(), ['Ana']);
});

test('NPC-01 AC5: origem desconhecida, data inválida e página fora do intervalo abrem a lista sem erro', async () => {
  await addContact({ name: 'Ana' });
  const res = await page.goto(`${proxy.url}/painel?origem=marte&de=2026-13-45&ate=ontem&pagina=999&por=7&etapa=x`);
  assert.equal(res!.status(), 200);
  assert.deepEqual(await names(), ['Ana']);
  assert.equal(await chosen(page.getByLabel('Filtrar por origem')), '');
  assert.deepEqual(problems, []);
});

test('NPC-01 AC6: os botões de página e "Por página" mostram a página pedida com os filtros', { timeout: 60_000 }, async () => {
  for (let i = 1; i <= 35; i++) await addContact({ name: `Maps ${String(i).padStart(2, '0')}`, origem: 'maps', firstMessageAt: Date.now() - i * 60_000 });
  await addContact({ name: 'Fora', origem: 'site' });
  await open('/painel?origem=maps');
  const range = () => page.locator('.pager-range').textContent();
  const click = async (name: string, expected: string, first: string) => {
    await page.getByRole('link', { name }).click();
    await page.locator('.pager-range', { hasText: expected }).waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal((await names())[0], first, name);
    assert.equal(new URL(page.url()).searchParams.get('origem'), 'maps', name);
  };
  assert.equal(await range(), '1–15 de 35');
  await click('Próxima página', '16–30 de 35', 'Maps 16');
  await click('Última página', '31–35 de 35', 'Maps 31');
  await click('Página anterior', '16–30 de 35', 'Maps 16');
  await click('Primeira página', '1–15 de 35', 'Maps 01');
  await choose(page.getByLabel('Por página'), '30');
  await page.locator('.pager-range', { hasText: '1–30 de 35' }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('origem'), 'maps');
  assert.equal((await names()).length, 30);
});

test('NPC-01 AC7: sem contato em aberto, sem filtro e conectado, aparece "Tudo marcado"', async () => {
  await addContact({ status: 'nao_comprou', statusAt: Date.now() });
  await open();
  assert.equal(await empty(), 'Tudo marcado. Novos contatos do WhatsApp aparecem aqui.');
});

test('NPC-01 AC8: com o WhatsApp Baileys desconectado e sem contato em aberto, a lista pede para conectar', async () => {
  await ctx.sessions.disconnect(ctx.client.id);
  await open();
  assert.equal(await empty(), 'Conecte o WhatsApp para começar. Os contatos só chegam depois da conexão.');
});

test('NPC-01 AC9: a loja que nunca recebeu contato vê como eles chegam', async () => {
  await open();
  assert.equal(await empty(), 'Nenhum contato ainda. Quando alguém clicar no anúncio e chamar no WhatsApp, ele aparece aqui. Marcar Vendeu ou Não comprou é o que devolve as vendas ao Google Ads.');
});

test('NPC-01 AC10: o filtro sem resultado mostra os critérios, e aponta Marcados quando o contato está lá', async () => {
  await addContact({ name: 'Rita Alves', status: 'nao_comprou', statusAt: Date.now(), origem: 'site' });
  await open('/painel?q=zeca&origem=site');
  assert.equal(await empty(), 'Nenhum contato encontrado para “zeca” com origem Site.');
  await open('/painel?q=rita');
  assert.equal(await empty(), 'Nenhum contato em aberto para “rita”. O resultado está em “Marcados hoje”.');
});

test('NPC-01 AC11: desconectado e sem estar conectando mostra o aviso; conectando, não', async () => {
  await addContact();
  await ctx.sessions.disconnect(ctx.client.id);
  await open();
  await page.getByText(OFF).waitFor();
  assert.equal(await page.locator('header .chip.chip-error').count(), 1);
  assert.equal(await page.locator('header .chip').textContent(), 'WhatsApp desconectado');
  await ctx.sessions.connect(ctx.client.id);
  await open();
  assert.equal(await page.locator('header .chip').textContent(), 'WhatsApp conectando…');
  assert.equal(await page.getByText(OFF).count(), 0);
});

test('NPC-01 AC12: worker sem resposta em 3 s mostra a lista e o aviso no lugar do chip', { timeout: 60_000 }, async () => {
  await addContact({ name: 'Ana' });
  await api!.close();
  // Something that accepts the connection and never answers, as a stuck worker would.
  const stuck = createServer(() => {});
  await new Promise<void>((done) => stuck.listen(apiPort, '127.0.0.1', done));
  try {
    const started = Date.now();
    await open();
    assert.ok(Date.now() - started >= 2900, 'esperou o limite de 3 s');
    assert.ok(Date.now() - started < 8000, 'e não muito mais');
    assert.equal(await page.locator('header .chip').textContent(), UNAVAILABLE);
    assert.deepEqual(await names(), ['Ana']);
    assert.equal(await page.getByText(OFF).count(), 0);
  } finally {
    stuck.closeAllConnections();
    await new Promise((done) => stuck.close(done));
    await startApi(apiPort);
  }
});
