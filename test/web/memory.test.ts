// The filters the browser remembers, driven in a real browser against the production build.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { contacts } from '../../src/db/schema.js';
import { createClient, createUser } from '../../src/services/accounts.js';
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
let seq = 0;

async function addContact(name: string, origem: 'site' | 'maps', ago = 0) {
  const at = Date.now() - 60_000 - ago;
  await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone: `+55119${String(++seq).padStart(8, '0')}`, name, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem });
}

before(async () => {
  ctx = await seed();
  for (let i = 1; i <= 20; i++) await addContact(`Maps ${i}`, 'maps', i * 1000);
  await addContact('Ana Site', 'site');
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
beforeEach(async () => {
  await bctx?.close();
  bctx = await browser.newContext();
  await signIn(ctx.user.id);
  page = await bctx.newPage();
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const signIn = async (userId: number) => bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, userId), url: proxy.url }]);
const saved = async (clientId = ctx.client.id) => {
  const cookie = (await bctx.cookies(`${proxy.url}/painel`)).find((c) => c.name === filtersCookieName(clientId));
  return cookie ? decodeURIComponent(cookie.value) : null;
};
const settle = () => page.waitForLoadState('networkidle');
async function open(path = '/painel') {
  await page.goto(`${proxy.url}${path}`);
  await settle();
}
const search = () => new URL(page.url()).search;
async function go(act: () => Promise<unknown>) {
  const before = page.url();
  await act();
  await page.waitForURL((url) => url.href !== before);
  await settle();
}
const menu = async (name: string) => {
  await page.getByRole('navigation', { name: 'Painel' }).getByRole('link', { name }).click();
  // Another screen comes without a page load, so there is no load to wait for: let its reading start.
  await page.waitForTimeout(500);
  await settle();
};
const shown = async () => ({
  origem: await chosen(page.getByLabel('Filtrar por origem')),
  q: await page.getByLabel('Pesquisar contatos').inputValue(),
  names: await page.locator('.contact-row td:first-child strong').allTextContents(),
});

test('NPC-03 AC1: cada mudança de busca, origem, período e "Por página" é guardada no cookie da loja, sem a página', { timeout: 60_000 }, async () => {
  await open();
  assert.equal(await saved(), null);
  await go(() => choose(page.getByLabel('Filtrar por origem'), 'maps'));
  assert.equal(await saved(), 'origem=maps');
  await go(() => choose(page.getByLabel('Por página'), '30'));
  assert.equal(await saved(), 'origem=maps&por=30');
  await page.getByLabel('Pesquisar contatos').fill('Maps 1');
  await go(() => page.getByRole('button', { name: 'Pesquisar' }).click());
  assert.equal(await saved(), 'q=Maps+1&origem=maps&por=30');
  await go(() => page.getByRole('link', { name: '7 dias' }).click());
  const params = new URLSearchParams((await saved())!);
  assert.deepEqual([params.get('de'), params.get('ate')], [new URL(page.url()).searchParams.get('de'), new URL(page.url()).searchParams.get('ate')]);
  assert.ok(params.get('de'));
  const stageSelect = page.getByLabel('Filtrar por etapa');
  await go(() => choose(stageSelect, 'sem'));
  assert.equal(new URLSearchParams((await saved())!).get('etapa'), 'sem');
  await open('/painel?origem=maps&pagina=2');
  assert.equal(await saved(), 'origem=maps');
});

test('NPC-03 AC2: recarregar com filtros no endereço mostra os mesmos filtros e o mesmo resultado', async () => {
  await open('/painel?q=ana&origem=site');
  const first = await shown();
  assert.deepEqual(first, { origem: 'site', q: 'ana', names: ['Ana Site'] });
  await page.reload();
  await settle();
  assert.equal(search(), '?q=ana&origem=site');
  assert.deepEqual(await shown(), first);
});

test('NPC-03 AC3: voltar a Contatos pelo menu aplica os filtros guardados e os põe no endereço', async () => {
  await open();
  await go(() => choose(page.getByLabel('Filtrar por origem'), 'site'));
  await menu('Resultados');
  assert.equal(new URL(page.url()).pathname, '/painel/resultados');
  await menu('Contatos');
  assert.equal(search(), '?origem=site');
  assert.deepEqual(await shown(), { origem: 'site', q: '', names: ['Ana Site'] });
});

test('NPC-03 AC4: "Limpar" mostra a lista sem filtros e esquece os guardados', async () => {
  await open('/painel?origem=site&q=ana');
  assert.equal(await saved(), 'q=ana&origem=site');
  await go(() => page.getByRole('link', { name: 'Limpar' }).click());
  assert.equal((await shown()).names.length, 15);
  assert.equal(await saved(), null);
  await menu('Contatos');
  assert.equal(search(), '');
  assert.equal((await shown()).origem, '');
});

test('NPC-03 AC5: outra loja no mesmo navegador não recebe os filtros da primeira', async () => {
  await open('/painel?origem=site');
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  const user = await createUser(ctx.db, { username: 'outra', password: 'outra-pass-123', role: 'client', clientId: other.id });
  await signIn(user.id);
  await open();
  assert.equal(search(), '');
  assert.equal(await page.locator('h1').textContent(), 'Outra Loja');
  assert.equal((await shown()).origem, '');
  assert.equal(await saved(), 'origem=site', 'o cookie da primeira continua dela');
  assert.equal(await saved(other.id), null);
});

test('NPC-03 AC7: abrir Contatos pelo menu mostra a página 1', async () => {
  await open('/painel?origem=maps&pagina=2');
  assert.equal(await page.locator('.pager-page').textContent(), '2 / 2');
  await menu('Contatos');
  assert.equal(search(), '?origem=maps');
  assert.equal(await page.locator('.pager-page').textContent(), '1 / 2');
});

test('NPC-EDGE 4: com cookies bloqueados a lista funciona sem lembrar os filtros', async () => {
  // The session cookie is the server's; what the page itself writes is refused.
  await bctx.addInitScript(`Object.defineProperty(document, 'cookie', { get: () => '', set: () => { throw new DOMException('blocked', 'SecurityError'); } })`);
  page = await bctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => void errors.push(e.message));
  await open();
  await go(() => choose(page.getByLabel('Filtrar por origem'), 'site'));
  assert.deepEqual(await shown(), { origem: 'site', q: '', names: ['Ana Site'] });
  assert.equal(await saved(), null);
  await menu('Contatos');
  assert.equal(search(), '');
  assert.equal((await shown()).names.length, 15);
  assert.deepEqual(errors, []);
});
