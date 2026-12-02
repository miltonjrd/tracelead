// The lead alerts of the Next screens, in a real browser against the production build and the Fastify feed.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationMessages, conversations, leadWaitDismissals, sessions as sessionRows } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let bctx: BrowserContext;
let page: Page;
let problems: string[] = [];
/** The calls the page made to the feed. */
let asked: string[] = [];

before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
beforeEach(async () => {
  await bctx?.close();
  await ctx.db.delete(leadWaitDismissals);
  await ctx.db.delete(conversationMessages);
  await ctx.db.delete(conversations);
  await ctx.db.delete(contacts);
  await alertStore(ctx.db, ctx.client);
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  bctx = await browser.newContext();
  await bctx.addCookies([{ name: 'sid', value: await createSession(ctx.db, ctx.user.id), url: proxy.url }]);
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  page = await bctx.newPage();
  // The 30 seconds of the poll pass when the test says so.
  await page.clock.install();
  problems = [];
  asked = [];
  page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
  page.on('request', (r) => void (new URL(r.url()).pathname.startsWith('/painel/sem-resposta') && asked.push(r.url())));
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const lead = async (name: string) => addLead(ctx.db, (await ctx.db.select().from(clients).where(eq(clients.id, ctx.client.id)))[0]!, [['c', Date.now() - 90 * MIN]], { name });
async function open(path = '/painel?q=') {
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate('window.__semRecarga = true');
}
const notReloaded = async () => assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');
const badge = () => page.locator('#alert-count');
const nextPoll = async () => {
  const reply = page.waitForResponse((r) => new URL(r.url()).pathname === '/painel/sem-resposta');
  await page.clock.runFor(30_000);
  await reply;
};

test('NPC-06 AC1: o contador do menu segue a consulta de 30 s a /painel/sem-resposta, sem recarregar', async () => {
  await open('/painel/whatsapp');
  assert.equal(await badge().isHidden(), true);
  await lead('Ana');
  await lead('Bia');
  await nextPoll();
  await badge().filter({ hasText: '2' }).waitFor();
  await ctx.db.delete(conversations);
  await nextPoll();
  await badge().waitFor({ state: 'hidden' });
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPC-06 AC10: consulta de alertas que falha mantém o contador como está', async () => {
  await lead('Ana');
  await open();
  assert.equal(await badge().textContent(), '1');
  await page.route('**/painel/sem-resposta', (route) => route.fulfill({ status: 502, body: 'x' }));
  await ctx.db.delete(conversations);
  await nextPoll();
  assert.equal(await badge().textContent(), '1');
  assert.equal(new URL(page.url()).pathname, '/painel');
});

test('NPC-06 AC7: com o som bloqueado aparece "Toque na tela para liberar o som dos alertas." até o toque', async () => {
  await page.addInitScript(`
    localStorage.setItem('tl-alertas', JSON.stringify({ sound: true, notify: false }));
    window.AudioContext = class { state = 'suspended'; currentTime = 0; destination = {}; async resume() { if (window.__tocou) this.state = 'running'; } };
    addEventListener('pointerdown', () => (window.__tocou = true), true);
  `);
  await open('/painel/whatsapp');
  const note = page.getByText('Toque na tela para liberar o som dos alertas.');
  await note.waitFor();
  await page.locator('.brand').dispatchEvent('pointerdown');
  await note.waitFor({ state: 'hidden' });
});

test('NPC-06 AC9: loja sem alerta não tem contador nem consulta /painel/sem-resposta', async () => {
  await lead('Ana');
  await alertStore(ctx.db, ctx.client, { conversationMode: 'off' });
  await open();
  await page.clock.runFor(65_000);
  assert.equal(await badge().count(), 0);
  assert.equal(await page.locator('[data-alert-gesture]').count(), 0);
  assert.deepEqual(asked, []);
});

test('NPC-EDGE 2: sessão expirada leva a /login na próxima consulta de alertas', async () => {
  await open('/painel/whatsapp');
  await ctx.db.delete(sessionRows);
  await page.clock.runFor(30_000);
  await page.waitForURL('**/login');
});
