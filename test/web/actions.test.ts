// What the store does on the list, in a real browser against the production build.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { contacts, sales, sessions as sessionRows } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createSession } from '../../src/services/auth.js';
import { listStages } from '../../src/services/funnel.js';
import { markSold } from '../../src/services/panel.js';
import { listen, seed, startNext, startProxy } from './harness.js';

const TOKEN = 'token-das-acoes';
const NETWORK = 'Não deu para salvar. Confira a conexão e toque de novo.';
const NOT_BOUGHT = 'Contato marcado como não comprou.';
const REOPENED = 'Contato voltou para "Contatos".';
const EXPORTED = 'Essa venda já foi enviada ao Google Ads. Peça a correção ao gestor.';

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
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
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

let seq = 0;
async function addContact(name: string, over: Partial<typeof contacts.$inferInsert> = {}) {
  const at = Date.now() - 60_000 - seq * 1000;
  const [row] = await ctx.db
    .insert(contacts)
    .values({ clientId: ctx.client.id, phone: `+55119${String(++seq).padStart(8, '0')}`, name, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'anuncio', ...over })
    .returning();
  return row!;
}
const read = async (id: number) => (await ctx.db.select().from(contacts).where(eq(contacts.id, id)))[0]!;

/** Opens the list and marks the document, so a reload would be noticed. */
async function open(target: Page = page) {
  await target.goto(`${proxy.url}/painel?q=`);
  await target.waitForLoadState('networkidle');
  await target.evaluate('window.__semRecarga = true');
}
const notReloaded = async () => assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');
const row = (name: string) => page.locator('.contact-row', { hasText: name });
const marked = (name: string) => page.locator('.ledger-row', { hasText: name });
const toast = () => page.locator('#painel-aviso');
const toastSays = (text: string) => toast().filter({ hasText: text }).waitFor();
const titles = () => page.locator('.section-title').allTextContents();

/** Holds the actions until released, so the screen can be seen in the middle of one. */
async function hold() {
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await page.route('**/painel/api/contatos/*/*', async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

test('NPC-02 AC4: "Não comprou" move o contato para Marcados e avisa com "Desfazer", sem recarregar', async () => {
  const ana = await addContact('Ana Lima');
  await addContact('Beto Reis');
  await open();
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await marked('Ana Lima').waitFor();
  await toastSays(NOT_BOUGHT);
  assert.equal(await toast().getByRole('button', { name: 'Desfazer' }).count(), 1);
  assert.equal(await row('Ana Lima').count(), 0);
  assert.match((await marked('Ana Lima').textContent())!, /Não comprou/);
  assert.deepEqual(await titles(), ['Contatos 1', 'Marcados hoje 1']);
  assert.equal((await read(ana.id)).status, 'nao_comprou');
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPC-02 AC5: "Desfazer", no aviso e na linha de Marcados, devolve o contato à lista', async () => {
  const ana = await addContact('Ana Lima');
  const rita = await addContact('Rita Alves');
  await markSold(ctx.db, ctx.client.id, rita.id, 15000, ctx.user.id);
  await open();
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await toastSays(NOT_BOUGHT);
  await toast().getByRole('button', { name: 'Desfazer' }).click();
  await toastSays(REOPENED);
  await row('Ana Lima').waitFor();
  assert.equal(await marked('Ana Lima').count(), 0);
  assert.equal(await toast().getByRole('button').count(), 0, 'voltar não tem o que desfazer');
  assert.equal((await read(ana.id)).status, 'aberto');

  await marked('Rita Alves').getByRole('button', { name: 'Desfazer' }).click();
  await row('Rita Alves').waitFor();
  await toastSays(REOPENED);
  assert.equal((await read(rita.id)).status, 'aberto');
  assert.equal(await page.locator('.ledger').count(), 0);
  assert.equal((await ctx.db.select().from(sales)).length, 0);
  await notReloaded();
});

test('NPC-02 AC6: venda já enviada ao Google Ads continua marcada e a linha diz por quê', async () => {
  const rita = await addContact('Rita Alves');
  await markSold(ctx.db, ctx.client.id, rita.id, 15000, ctx.user.id);
  await ctx.db.update(sales).set({ exportadaEm: Date.now() });
  await open();
  await marked('Rita Alves').getByRole('button', { name: 'Desfazer' }).click();
  await marked('Rita Alves').getByRole('alert').filter({ hasText: EXPORTED }).waitFor();
  assert.equal(await row('Rita Alves').count(), 0);
  assert.equal(await toast().isVisible(), false);
  assert.equal((await read(rita.id)).status, 'vendeu');
});

test('NPC-02 AC7: escolher a etapa ou "Sem etapa" grava sem recarregar', async () => {
  const ana = await addContact('Ana Lima');
  const [stage] = await listStages(ctx.db, ctx.client.id);
  await open();
  const select = row('Ana Lima').getByLabel('Etapa do funil de Ana Lima');
  const saved = () => page.waitForResponse((r) => r.url().includes('/painel/api/contatos?'));
  let reread = saved();
  await select.selectOption(String(stage!.id));
  await reread;
  assert.equal((await read(ana.id)).stageId, stage!.id);
  assert.equal(await select.inputValue(), String(stage!.id));
  reread = saved();
  await select.selectOption('');
  await reread;
  assert.equal((await read(ana.id)).stageId, null);
  assert.equal(await select.inputValue(), '');
  await notReloaded();
});

test('NPC-02 AC9: durante a ação os controles do contato ficam desabilitados, e os dos outros não', async () => {
  await addContact('Ana Lima');
  await addContact('Beto Reis');
  await open();
  const release = await hold();
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  const controls = (name: string) => row(name).locator('button, select').evaluateAll((els) => els.map((el) => (el as HTMLButtonElement).disabled));
  await row('Ana Lima').locator('button:disabled').first().waitFor();
  assert.deepEqual(await controls('Ana Lima'), [true, true, true, true]);
  assert.deepEqual(await controls('Beto Reis'), [false, false, false, false]);
  assert.equal(await marked('Ana Lima').count(), 0, 'nada se move antes de o servidor confirmar');
  release();
  await marked('Ana Lima').waitFor();
});

test('NPC-02 AC10: falha do servidor ou da rede mantém o contato na lista, com o erro junto dele', async () => {
  const ana = await addContact('Ana Lima');
  await open();
  const failure = row('Ana Lima').getByRole('alert');
  await page.route('**/painel/api/contatos/*/*', (route) => route.abort());
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await failure.filter({ hasText: NETWORK }).waitFor();
  await page.unroute('**/painel/api/contatos/*/*');
  await page.route('**/painel/api/contatos/*/*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ erro: 'Não foi possível salvar. Tente de novo.' }) }));
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await failure.filter({ hasText: 'Não foi possível salvar. Tente de novo.' }).waitFor();
  assert.equal(await marked('Ana Lima').count(), 0);
  assert.equal(await toast().isVisible(), false);
  assert.equal(await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).isEnabled(), true);
  assert.equal((await read(ana.id)).status, 'aberto');
});

test('NPC-02 AC14: ao fim de cada ação a lista e Marcados são relidos do servidor, também quando falha', async () => {
  await addContact('Ana Lima');
  await open();
  // Arrives after the screen was read: only a new reading can show it.
  await addContact('Chegou Depois', { firstMessageAt: Date.now(), lastMessageAt: Date.now() });
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await row('Chegou Depois').waitFor();
  await marked('Ana Lima').waitFor();
  await addContact('Mais Um', { firstMessageAt: Date.now(), lastMessageAt: Date.now() });
  await page.route('**/painel/api/contatos/*/*', (route) => route.abort());
  await marked('Ana Lima').getByRole('button', { name: 'Desfazer' }).click();
  await row('Mais Um').waitFor();
  await notReloaded();
});

test('NPC-EDGE 1: com o worker fora do ar a lista aberta segue usável, e o aviso aparece na leitura seguinte', async () => {
  const ana = await addContact('Ana Lima');
  await open();
  await api!.close();
  try {
    await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
    await marked('Ana Lima').waitFor();
    assert.equal((await read(ana.id)).status, 'nao_comprou');
    await page.reload();
    await page.getByText('Não foi possível consultar o WhatsApp. Tente de novo em instantes.').waitFor();
    await marked('Ana Lima').waitFor();
  } finally {
    await startApi(apiPort);
  }
});

test('NPC-EDGE 2: sessão expirada com a lista aberta leva a /login na próxima ação', async () => {
  const ana = await addContact('Ana Lima');
  await open();
  await ctx.db.update(sessionRows).set({ expiresAt: Date.now() - 1 });
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await page.waitForURL('**/login');
  assert.equal((await read(ana.id)).status, 'aberto');
});

test('NPC-EDGE 3: o contato marcado numa aba aparece marcado na outra quando ela relê a lista', async () => {
  await addContact('Ana Lima');
  const beto = await addContact('Beto Reis');
  await open();
  const other = await bctx.newPage();
  await open(other);
  await row('Ana Lima').getByRole('button', { name: 'Não comprou' }).click();
  await marked('Ana Lima').waitFor();
  assert.equal(await other.locator('.contact-row', { hasText: 'Ana Lima' }).count(), 1);
  await other.locator('.contact-row', { hasText: 'Beto Reis' }).getByRole('button', { name: 'Não comprou' }).click();
  await other.locator('.ledger-row', { hasText: 'Ana Lima' }).waitFor();
  assert.equal(await other.locator('.contact-row').count(), 0);
  assert.equal((await read(beto.id)).status, 'nao_comprou');
});
