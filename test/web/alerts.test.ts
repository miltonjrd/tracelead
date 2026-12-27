// The lead alerts of the Next screens, in a real browser against the production build and the Fastify feed.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationMessages, conversations, leadWaitDismissals, sessions as sessionRows } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { listen, seed, startNext, startProxy } from './harness.js';
import { outline } from './outline.js';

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

test('NPC-EDGE 2: com a tela também se relendo, a sessão expirada navega uma vez só para /login', async () => {
  // With no worker "WhatsApp" asks the server again by itself, beside the alert poll: both find the session gone.
  await open('/painel/whatsapp');
  const loads: string[] = [];
  // The login takes a while to answer, so that the second to find out does so while the first is loading.
  await page.route('**/login', async (route) => {
    if (route.request().isNavigationRequest()) loads.push(route.request().url());
    await new Promise((r) => setTimeout(r, 1_000));
    await route.continue().catch(() => {});
  });
  await ctx.db.delete(sessionRows);
  await page.clock.runFor(30_000);
  await new Promise((r) => setTimeout(r, 2_500));
  assert.deepEqual([loads.length, new URL(page.url()).pathname], [1, '/login']);
});

const STALE = 'WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.';
const block = () => page.locator('#sem-resposta');
const waiting = () => page.locator('.waiting-list li');

test('NPC-06 AC1: o bloco "Sem resposta" traz os leads já na primeira leitura e segue a consulta de 30 s, com a estrutura de hoje', async () => {
  await lead('Ana');
  const html = await (await page.request.get(`${proxy.url}/painel?q=`)).text();
  assert.match(html, /<strong>Ana<\/strong>/);
  await open();
  const [only] = ((await (await page.request.get(`${proxy.url}/painel/sem-resposta`)).json()) as { leads: { telefone: string; espera: string }[] }).leads;
  // The markup the stylesheet was written for.
  assert.deepEqual(outline(await block().innerHTML()), [
    'section.card.waiting', 'h2.section-title', '"Sem resposta"', 'span.count', '"1"', '/span', '/h2', 'ul.waiting-list', 'li',
    'span', 'strong', '"Ana"', '/strong', 'span.phone', `"${only!.telefone}"`, '/span', 'span.muted', `"espera há ${only!.espera}"`, '/span', '/span',
    'a.btn.btn-secondary.btn-small', '"Abrir no WhatsApp"', '/a', 'form', 'button.btn.btn-secondary.btn-small', '"Não precisa responder"', '/button', '/form',
    '/li', '/ul', '/section',
  ]);
  await lead('Bia');
  await nextPoll();
  await waiting().nth(1).waitFor();
  assert.equal(await page.locator('#waiting-title').textContent(), 'Sem resposta 2');
  assert.equal(await badge().textContent(), '2');
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPC-06 AC2: "Não precisa responder" tira o lead do bloco e baixa o contador sem recarregar', async () => {
  await lead('Dispensada');
  await lead('Continua');
  await open();
  await waiting().filter({ hasText: 'Dispensada' }).getByRole('button', { name: 'Não precisa responder' }).click();
  await waiting().filter({ hasText: 'Dispensada' }).waitFor({ state: 'detached' });
  assert.equal(await waiting().count(), 1);
  await badge().filter({ hasText: '1' }).waitFor();
  assert.equal((await ctx.db.select().from(leadWaitDismissals)).length, 1);
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPC-06 AC2: a dispensa que não grava mantém o lead e diz que não salvou', async () => {
  await lead('Ana');
  await open();
  await page.route('**/painel/sem-resposta/*/dispensar', (route) => route.fulfill({ status: 500, body: 'x' }));
  await page.getByRole('button', { name: 'Não precisa responder' }).click();
  await block().getByRole('alert').filter({ hasText: 'Não deu para salvar. Confira a conexão e toque de novo.' }).waitFor();
  assert.equal(await waiting().count(), 1);
  assert.equal(await badge().textContent(), '1');
});

test('NPC-06 AC5: "Ativar alertas" mostra "Som" e "Notificação no Windows" e pede a permissão do navegador', async () => {
  await page.addInitScript(`
    window.__pedidos = 0;
    window.Notification = class { static permission = 'default'; static async requestPermission() { window.__pedidos++; return (window.Notification.permission = 'denied'); } };
  `);
  await open();
  const sound = page.getByRole('checkbox', { name: 'Som' });
  const notify = page.getByRole('checkbox', { name: 'Notificação no Windows' });
  assert.equal(await sound.isVisible(), false);
  assert.equal(await notify.isVisible(), false);
  await page.getByRole('button', { name: 'Ativar alertas' }).click();
  await page.getByText('Notificações bloqueadas neste navegador. Libere nas permissões do site para receber no Windows.').waitFor();
  assert.equal(await sound.isChecked(), true);
  assert.equal(await notify.isChecked(), true);
  assert.equal(await page.getByRole('button', { name: 'Ativar alertas' }).count(), 0);
  assert.equal(await page.evaluate('window.__pedidos'), 1);
  await sound.uncheck();
  await page.reload();
  await sound.waitFor();
  assert.deepEqual([await sound.isChecked(), await notify.isChecked()], [false, true]);
  assert.deepEqual(problems, []);
});

test('NPC-06 AC8: com o WhatsApp desconectado o bloco diz que a lista pode estar desatualizada', async () => {
  await lead('Ana');
  await open();
  assert.equal(await block().getByText(STALE).count(), 0);
  await ctx.sessions.disconnect(ctx.client.id);
  await nextPoll();
  await block().getByText(STALE).waitFor();
});

test('NPC-06 AC10: consulta de alertas que falha mantém o bloco como está', async () => {
  await lead('Ana');
  await open();
  const before = await block().innerHTML();
  await page.route('**/painel/sem-resposta', (route) => route.abort());
  await ctx.db.delete(conversations);
  const failed = page.waitForEvent('requestfailed');
  await page.clock.runFor(30_000);
  await failed;
  assert.equal(await block().innerHTML(), before);
});

test('NPC-06 AC9: loja sem alerta não mostra controles nem bloco', async () => {
  await lead('Ana');
  await alertStore(ctx.db, ctx.client, { conversationMode: 'off' });
  await open();
  assert.equal(await page.locator('[data-alert-controls]').count(), 0);
  assert.equal(await block().count(), 0);
  assert.equal(await page.getByText(STALE).count(), 0);
});

test('NLG AC4: os alertas continuam na tela do Next, e o foco fica no botão do mesmo lead depois da atualização', async () => {
  await lead('Ana');
  await open();
  const button = waiting().filter({ hasText: 'Ana' }).getByRole('button', { name: 'Não precisa responder' });
  await button.focus();
  await lead('Bia');
  await nextPoll();
  await waiting().nth(1).waitFor();
  assert.equal(await button.evaluate((el) => el === document.activeElement), true);
});
