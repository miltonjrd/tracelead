// Filters and pages of the contact list changed in place (CFP-01), in a real browser.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { contacts, sales, sessions } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { filtersCookieName } from '../../web/lib/filters.js';
import { listen, seed, startNext, startProxy } from './harness.js';
import { choose, chosen } from './select.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let bctx: BrowserContext;
let page: Page;

before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
beforeEach(async () => {
  await bctx?.close();
  await ctx.db.delete(sales);
  await ctx.db.delete(contacts);
  bctx = await browser.newContext({ viewport: { width: 1280, height: 600 } });
  await bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, ctx.user.id), url: proxy.url }]);
  page = await bctx.newPage();
  page.setDefaultTimeout(10_000);
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

let seq = 0;
async function add(name: string, over: Partial<typeof contacts.$inferInsert> = {}) {
  const at = over.firstMessageAt ?? Date.now() - 60_000 - ++seq * 1000;
  await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone: `+55119${String(++seq).padStart(8, '0')}`, name, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'site', ...over });
}
async function open(path = '/painel?q=') {
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate('window.__semRecarga = true');
}
const names = () => page.locator('.contact-row td:first-child strong').allTextContents();
const inPlace = async () => assert.equal(await page.evaluate('window.__semRecarga'), true, 'a página recarregou');
const param = (name: string) => new URL(page.url()).searchParams.get(name);
const row = (name: string) => page.locator('.contact-row', { hasText: name });
const skeleton = () => page.locator('.skeleton');
const field = (label: string) => page.getByLabel(label, { exact: true });
const cookie = async () => decodeURIComponent((await bctx.cookies(`${proxy.url}/painel`)).find((c) => c.name === filtersCookieName(ctx.client.id))?.value ?? '');
/** The next readings of the list wait here until `release`. */
async function holdReadings() {
  const seen: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await page.route('**/painel/api/contatos?**', async (route) => {
    seen.push(new URL(route.request().url()).search);
    await gate;
    await route.continue().catch(() => {});
  });
  return { seen, release };
}
const settled = () => skeleton().waitFor({ state: 'detached' });
/** The reading has arrived and `name` is not in it. The skeleton hides the rows too, so it has to be gone first. */
const gone = async (name: string) => {
  await settled();
  await row(name).waitFor({ state: 'detached' });
};

async function two() {
  await add('Ana', { origem: 'site' });
  await add('Beto', { origem: 'maps' });
}

test('CFP-01 AC1-3, AC5, AC7: busca, origem, atalho e Limpar mudam lista, campos, endereço e memória sem recarregar', async () => {
  await two();
  await open();
  await field('Pesquisar contatos').fill('an');
  await field('Pesquisar contatos').press('Enter');
  await gone('Beto');
  assert.deepEqual(await names(), ['Ana']);
  assert.equal(param('q'), 'an');
  assert.equal(await cookie(), 'q=an');
  await page.getByRole('link', { name: 'Limpar' }).click();
  await row('Beto').waitFor();
  assert.equal(await field('Pesquisar contatos').inputValue(), '');
  assert.equal(await cookie(), '');
  await choose(field('Filtrar por origem'), 'maps');
  await gone('Ana');
  assert.deepEqual([param('origem'), await cookie()], ['maps', 'origem=maps']);
  await page.getByRole('link', { name: 'Ontem' }).click();
  await page.locator('.period-link.active', { hasText: 'Ontem' }).waitFor();
  assert.equal(await field('De').count(), 0);
  assert.equal(await page.locator('input[name="de"]').inputValue(), param('de'));
  assert.equal(param('origem'), 'maps');
  assert.equal(await page.locator('.section-title').first().textContent(), 'Contatos 0');
  await page.getByRole('link', { name: 'Limpar' }).click();
  await row('Ana').waitFor();
  assert.equal(await page.locator('input[name="de"]').inputValue(), '');
  assert.equal(await chosen(field('Filtrar por origem')), '');
  await inPlace();
});

test('CFP-01 AC4, AC6: paginação e "Por página" sobem ao topo, e voltar e avançar mostram o endereço', async () => {
  for (let i = 1; i <= 35; i++) await add(`C${String(i).padStart(2, '0')}`, { firstMessageAt: Date.now() - i * 60_000 });
  await open();
  await page.getByRole('link', { name: 'Próxima página' }).click();
  await row('C16').waitFor();
  assert.equal(param('pagina'), '2');
  assert.equal(await page.evaluate('window.scrollY'), 0);
  await choose(field('Por página'), '30');
  await page.locator('.pager-range', { hasText: '1–30 de 35' }).waitFor();
  assert.equal(await page.evaluate('window.scrollY'), 0);
  await page.goBack();
  await page.locator('.pager-range', { hasText: '16–30 de 35' }).waitFor();
  await page.goBack();
  await page.locator('.pager-range', { hasText: '1–15 de 35' }).waitFor();
  await page.goForward();
  await page.locator('.pager-range', { hasText: '16–30 de 35' }).waitFor();
  await inPlace();
});

test('CFP-01 AC6: voltar devolve também os campos do formulário', async () => {
  await two();
  await open();
  await choose(field('Filtrar por origem'), 'maps');
  await gone('Ana');
  await page.goBack();
  await row('Ana').waitFor();
  assert.equal(await chosen(field('Filtrar por origem')), '');
  await inPlace();
});

test('CFP-01 AC14, AC9: skeleton no lugar da lista enquanto lê, e só a última escolha é mostrada', async () => {
  await two();
  await open();
  const held = await holdReadings();
  await choose(field('Filtrar por origem'), 'site');
  await skeleton().waitFor();
  assert.equal(await page.locator('.contact-row, .section-title, .pager, .ledger').count(), 0);
  assert.equal(await field('Filtrar por origem').isEnabled(), true);
  assert.equal(param('origem'), null);
  await choose(field('Filtrar por origem'), 'maps');
  held.release();
  await settled();
  assert.deepEqual(await names(), ['Beto']);
  assert.equal(param('origem'), 'maps');
  await page.goBack();
  await row('Ana').waitFor();
  assert.equal(param('origem'), null, 'a escolha abandonada não entrou no histórico');
});

test('CFP-01 AC8: a falha repete a cada 5 s, em silêncio, com skeleton, endereço e memória como estavam', async () => {
  await two();
  await page.clock.install();
  await open('/painel?q=a');
  let tries = 0;
  let down = true;
  await page.route('**/painel/api/contatos?**', (route) => {
    tries++;
    if (!down) return route.continue();
    return tries === 1 ? route.abort() : route.fulfill({ status: 500 });
  });
  await choose(field('Filtrar por origem'), 'maps');
  await skeleton().waitFor();
  const until = async (n: number) => {
    for (let i = 0; tries < n && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(tries, n);
  };
  await until(1);
  await page.clock.runFor(4_000);
  assert.equal(tries, 1);
  await page.clock.runFor(1_500);
  await until(2);
  assert.equal(await skeleton().count(), 1);
  assert.equal(await page.locator('.flash-erro:visible, .aviso:visible').filter({ hasText: /salvar|conex/i }).count(), 0);
  assert.deepEqual([param('origem'), await cookie()], [null, 'q=a']);
  down = false;
  await page.clock.runFor(5_500);
  await settled();
  assert.equal(param('origem'), 'maps');
  await inPlace();
});

test('CFP-01 AC10: sessão que não vale mais leva a /login', async () => {
  await two();
  await open();
  await ctx.db.delete(sessions);
  await choose(field('Filtrar por origem'), 'maps');
  await page.waitForURL('**/login');
});

test('CFP-01 AC11: ação que termina com um filtro a caminho aparece na lista do filtro', async () => {
  await two();
  await add('Caio', { origem: 'maps' });
  await open();
  let post!: () => void;
  const gate = new Promise<void>((done) => (post = done));
  await page.route('**/nao-comprou', async (route) => {
    await gate;
    await route.continue();
  });
  await row('Beto').getByRole('button', { name: 'Não comprou' }).click();
  // The first reading of the filter answers with the contact still open, and is slow to be delivered.
  let first = true;
  let deliver!: () => void;
  const slow = new Promise<void>((done) => (deliver = done));
  await page.route('**/painel/api/contatos?**', async (route) => {
    if (!first) return route.continue();
    first = false;
    const response = await route.fetch();
    await slow;
    await route.fulfill({ response }).catch(() => {});
  });
  await choose(field('Filtrar por origem'), 'maps');
  await skeleton().waitFor();
  post();
  await settled();
  deliver();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(await names(), ['Caio']);
  assert.match((await page.locator('.ledger-row').textContent())!, /Beto.*Não comprou/);
});

test('CFP-01 AC12: com a janela de venda aberta, o voltar não troca as linhas até ela fechar', async () => {
  await two();
  await open();
  await choose(field('Filtrar por origem'), 'maps');
  await gone('Ana');
  await row('Beto').getByText('Vendeu', { exact: true }).click();
  await page.goBack();
  await page.waitForLoadState('networkidle');
  assert.equal(await skeleton().count(), 0);
  assert.deepEqual(await names(), ['Beto']);
  await page.keyboard.press('Escape');
  await row('Ana').waitFor();
});

test('CFP-01 AC13: depois de filtrar, os novos são contados desde essa leitura e com esses filtros', async () => {
  await two();
  await page.clock.install();
  await open();
  await choose(field('Filtrar por origem'), 'maps');
  await gone('Ana');
  const asked = page.waitForRequest('**/painel/api/contatos/novos?**');
  await add('Nova', { origem: 'maps', firstMessageAt: Date.now() + 1000 });
  await add('Outra', { origem: 'site', firstMessageAt: Date.now() + 1000 });
  await page.clock.runFor(15_500);
  const query = new URL((await asked).url()).searchParams;
  assert.equal(query.get('origem'), 'maps');
  await page.getByRole('button', { name: '1 novo contato' }).waitFor();
});

test('CFP-01 AC1, AC2, AC4: datas, etapa, primeira e última página também não recarregam', async () => {
  for (let i = 1; i <= 35; i++) await add(`C${String(i).padStart(2, '0')}`, { firstMessageAt: Date.now() - i * 60_000 });
  await add('Antigo', { firstMessageAt: Date.now() - 48 * 3_600_000 });
  await open();
  await page.getByRole('link', { name: 'Última página' }).click();
  await row('Antigo').waitFor();
  await page.getByRole('link', { name: 'Primeira página' }).click();
  await row('C01').waitFor();
  const day = new Date(Date.now() - 48 * 3_600_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await page.getByRole('button', { name: 'Personalizado' }).click();
  await field('De').fill(day);
  await field('até').fill(day);
  await page.getByRole('button', { name: 'Ver', exact: true }).click();
  await gone('C01');
  assert.deepEqual(await names(), ['Antigo']);
  assert.deepEqual([param('de'), param('ate')], [day, day]);
  await choose(field('Filtrar por etapa'), 'sem');
  await settled();
  assert.equal(param('etapa'), 'sem');
  await inPlace();
});
