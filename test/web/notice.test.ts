// The announcement of new contacts, in a real browser with its clock under the test's hand.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { contacts, sales, sessions as sessionRows } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let bctx: BrowserContext;
let page: Page;
let asks: string[] = [];
let problems: string[] = [];
let seq = 0;

before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
beforeEach(async () => {
  await bctx?.close();
  await ctx.db.delete(sales);
  await ctx.db.delete(contacts);
  bctx = await browser.newContext();
  await bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, ctx.user.id), url: proxy.url }]);
  // The tab's visibility is the test's to say.
  await bctx.addInitScript(`Object.defineProperty(document, 'visibilityState', { get: () => window.__oculta ? 'hidden' : 'visible' })`);
  page = await bctx.newPage();
  await page.clock.install();
  asks = [];
  problems = [];
  page.on('request', (r) => void (r.url().includes('/painel/api/contatos/novos') && asks.push(r.url())));
  page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

async function addContact(name: string, over: Partial<typeof contacts.$inferInsert> = {}) {
  const at = over.firstMessageAt ?? Date.now() - 60_000 - seq * 100;
  const [row] = await ctx.db
    .insert(contacts)
    .values({ clientId: ctx.client.id, phone: `+55119${String(++seq).padStart(8, '0')}`, name, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'desconhecida', ...over })
    .returning();
  return row!;
}
/** A contact that writes after the list on screen was read. */
const arrives = (name: string, over: Partial<typeof contacts.$inferInsert> = {}) => addContact(name, { firstMessageAt: Date.now(), ...over });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function open(path = '/painel?q=') {
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
}
const names = () => page.locator('.contact-row td:first-child strong').allTextContents();
const notice = (text: string | RegExp = /novos? contatos?$/) => page.getByRole('button', { name: text });
/** Lets 15 s of the browser go by and waits for the answer to the question they bring. */
async function tick() {
  const answer = page.waitForResponse((r) => r.url().includes('/novos'));
  await page.clock.runFor(15_000);
  await answer.catch(() => {});
  await sleep(200);
}
const visibility = (hidden: boolean) => page.evaluate(`window.__oculta = ${hidden}; document.dispatchEvent(new Event('visibilitychange'))`);

test('NPC-04 AC1: com a lista aberta e a aba visível, a consulta roda a cada 15 s', async () => {
  await addContact('Ana');
  await open();
  await page.clock.runFor(12_000);
  await sleep(200);
  assert.equal(asks.length, 0);
  await page.clock.runFor(3_000);
  await sleep(300);
  assert.equal(asks.length, 1);
  await page.clock.runFor(15_000);
  await sleep(300);
  assert.equal(asks.length, 2);
  assert.match(asks[0]!, /desde=\d{13}/);
});

test('NPC-04 AC2: contato novo é anunciado no topo da lista sem mudar as linhas', async () => {
  await addContact('Ana');
  await open();
  await tick();
  assert.equal(await notice().count(), 0);
  await arrives('Beto');
  await tick();
  await notice('1 novo contato').waitFor();
  await arrives('Caio');
  await tick();
  await notice('2 novos contatos').waitFor();
  assert.deepEqual(await names(), ['Ana']);
  const [button, title] = await Promise.all([notice().boundingBox(), page.locator('.section-title').first().boundingBox()]);
  assert.ok(button!.y < title!.y);
  assert.deepEqual(problems, []);
});

test('NPC-04 AC3: tocar no aviso mostra a página 1 com os filtros atuais e os novos, e tira o aviso', async () => {
  for (let i = 1; i <= 20; i++) await addContact(`Maps ${i}`, { origem: 'maps' });
  await open('/painel?origem=maps&pagina=2');
  await arrives('Nova do Maps', { origem: 'maps' });
  await arrives('De outro filtro', { origem: 'site' });
  await tick();
  await notice('1 novo contato').click();
  await page.waitForURL((url) => !url.searchParams.has('pagina'));
  await page.waitForLoadState('networkidle');
  assert.equal(new URL(page.url()).searchParams.get('origem'), 'maps');
  assert.equal((await names())[0], 'Nova do Maps');
  assert.equal(await notice().count(), 0);
});

test('NPS-05 AC3: o toque em "N novos contatos" mostra a página 1 com os filtros e os novos, sem recarregar', async () => {
  for (let i = 1; i <= 20; i++) await addContact(`Maps ${i}`, { origem: 'maps' });
  await open('/painel?origem=maps&pagina=2');
  await page.evaluate('window.__semRecarga = true');
  assert.equal((await names()).length, 5);
  // Both times are fixed here, so the order the list must show does not depend on how long an insert takes.
  const chegou = Date.now();
  await arrives('Nova do Maps', { origem: 'maps', firstMessageAt: chegou });
  await arrives('Outra do Maps', { origem: 'maps', firstMessageAt: chegou - 1 });
  await arrives('De outro filtro', { origem: 'site' });
  await tick();
  await notice('2 novos contatos').click();
  await page.locator('.contact-row', { hasText: 'Nova do Maps' }).waitFor();
  const url = new URL(page.url());
  assert.equal(url.pathname + url.search, '/painel?origem=maps');
  const shown = await names();
  assert.equal(shown.length, 15);
  assert.deepEqual(shown.slice(0, 2), ['Nova do Maps', 'Outra do Maps']);
  assert.ok(!shown.includes('De outro filtro'));
  assert.equal(await page.locator('.pager-page').textContent(), '1 / 2');
  assert.equal(await notice().count(), 0);
  assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');
  assert.deepEqual(problems, []);
});

test('NPS-05 AC3: uma ação feita enquanto o toque no aviso lê a lista não é desfeita por essa leitura', async () => {
  await addContact('Ana');
  await addContact('Beto');
  await open();
  await arrives('Caio');
  await tick();
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  let readings = 0;
  await page.route(/\/painel\/api\/contatos(\?|$)/, async (route) => {
    if (++readings > 1) return route.continue();
    // The answer is taken now, before the action, and only delivered after it.
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  await notice('1 novo contato').click();
  await sleep(300);
  await page.locator('.contact-row', { hasText: 'Ana' }).getByRole('button', { name: 'Não comprou' }).click();
  await page.locator('.contact-row', { hasText: 'Ana' }).waitFor({ state: 'detached' });
  release();
  await page.locator('.contact-row', { hasText: 'Caio' }).waitFor();
  await sleep(500);
  assert.deepEqual(await names(), ['Caio', 'Beto']);
  assert.equal(await notice().count(), 0);
});

test('NPS-05 AC3: o toque no aviso com a sessão vencida leva ao login', async () => {
  await addContact('Ana');
  await open();
  await arrives('Beto');
  await tick();
  await notice('1 novo contato').waitFor();
  await ctx.db.delete(sessionRows);
  await notice('1 novo contato').click();
  await page.waitForURL((url) => url.pathname === '/login');
});

test('NPS-05 AC4: a leitura do aviso que falha mantém a lista, o endereço e o aviso', async () => {
  await addContact('Ana');
  await open();
  await page.evaluate('window.__semRecarga = true');
  await arrives('Beto');
  await tick();
  await notice('1 novo contato').waitFor();
  const screen = await page.locator('main').innerText();
  const address = page.url();
  for (const abort of [true, false]) {
    let tried = 0;
    // The reading of the list, not the count of new ones.
    await page.route(/\/painel\/api\/contatos(\?|$)/, (route) => {
      tried++;
      return abort ? route.abort() : route.fulfill({ status: 500, body: 'erro' });
    });
    await notice('1 novo contato').click();
    await sleep(500);
    assert.equal(tried, 1);
    assert.equal(await page.locator('main').innerText(), screen);
    assert.equal(page.url(), address);
    assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');
    await page.unroute(/\/painel\/api\/contatos(\?|$)/);
  }
  await notice('1 novo contato').click();
  await page.locator('.contact-row', { hasText: 'Beto' }).waitFor();
  assert.equal(await notice().count(), 0);
});

test('NPC-04 AC4: com a janela de venda ou de origem aberta, as linhas não são trocadas', async () => {
  await addContact('Ana');
  await addContact('Beto');
  await open();
  const row = (name: string) => page.locator('.contact-row', { hasText: name });
  for (const [opener, contact] of [['Vendeu', 'Beto'], ['Alterar origem', 'Ana']] as const) {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/painel/api/contatos/*/nao-comprou', async (route) => {
      await gate;
      await route.continue();
    });
    const other = contact === 'Beto' ? 'Ana' : 'Beto';
    // An action already on its way ends, and reads the list again, with the window open.
    await row(other).getByRole('button', { name: 'Não comprou' }).click();
    await row(contact).getByRole('button', { name: opener }).click();
    await page.getByRole('dialog').waitFor();
    await arrives(`Novo ${opener}`);
    const before = await names();
    const reread = page.waitForResponse((r) => r.url().includes('/painel/api/contatos?'));
    release();
    await reread;
    await tick();
    assert.deepEqual(await names(), before, opener);
    assert.equal(await page.getByRole('dialog').count(), 1, opener);
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await row(`Novo ${opener}`).waitFor();
    assert.equal(await row(other).count(), 0, opener);
    await page.unroute('**/painel/api/contatos/*/nao-comprou');
    await page.locator('.ledger-row', { hasText: other }).getByRole('button', { name: 'Desfazer' }).click();
    await row(other).waitFor();
  }
});

test('NPC-04 AC5: a consulta que falha deixa a tela como está, sem mensagem, e repete em 15 s', async () => {
  await addContact('Ana');
  await open();
  await arrives('Beto');
  await tick();
  await notice('1 novo contato').waitFor();
  await arrives('Caio');
  const screen = await page.locator('main').innerText();
  for (const fail of [{ abort: true }, { abort: false }]) {
    await page.route('**/novos*', (route) => (fail.abort ? route.abort() : route.fulfill({ status: 500, body: 'erro' })));
    const before = asks.length;
    await page.clock.runFor(15_000);
    await sleep(300);
    assert.equal(asks.length, before + 1);
    assert.equal(await page.locator('main').innerText(), screen);
    await page.unroute('**/novos*');
  }
  await tick();
  await notice('2 novos contatos').waitFor();
});

test('NPC-04 AC6: aba oculta não consulta, e ao voltar consulta de imediato', async () => {
  await addContact('Ana');
  await open();
  await visibility(true);
  await arrives('Beto');
  await page.clock.runFor(60_000);
  await sleep(300);
  assert.equal(asks.length, 0);
  const answer = page.waitForResponse((r) => r.url().includes('/novos'), { timeout: 3_000 });
  await visibility(false);
  await answer;
  await notice('1 novo contato').waitFor();
  assert.equal(asks.length, 1);
});

test('NPC-EDGE 2: sessão expirada com a lista aberta leva a /login na próxima consulta', async () => {
  await addContact('Ana');
  await open();
  await ctx.db.update(sessionRows).set({ expiresAt: Date.now() - 1 }).where(eq(sessionRows.userId, ctx.user.id));
  await page.clock.runFor(15_000);
  await page.waitForURL('**/login');
});
