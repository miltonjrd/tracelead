// The store connects its WhatsApp by code, on the production build of the Next app.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { clients } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { login } from '../helpers.js';
import { settle } from '../fakeWhatsApp.js';
import { listen, seed, startNext, startProxy } from './harness.js';

const TOKEN = 'token-interno-pareamento';
const UNAVAILABLE = 'Não foi possível consultar o WhatsApp. Tente de novo em instantes.';
const PHONE_HELP = 'Digite o número com DDD, por exemplo (11) 91234-5678.';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let api: NonNullable<Awaited<ReturnType<typeof startInternalApi>>> | null;
let apiPort: number;
let cookie: string;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let bctx: BrowserContext;
let tab: Page;

const startApi = async (port: number) =>
  (api = (await startInternalApi({ token: TOKEN, port, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, logger: false }))!);

before(async () => {
  ctx = await seed();
  await startApi(0);
  apiPort = (api!.server.address() as { port: number }).port;
  next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${apiPort}` });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
  // A phone: 390 px wide, with the clipboard open to the page under test.
  bctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await bctx.addCookies([{ name: 'sid', value: cookie.slice('sid='.length), url: proxy.url }]);
});
beforeEach(async () => {
  if (!api) await startApi(apiPort);
  await tab?.close();
  await ctx.sessions.disconnect(ctx.client.id);
  tab = await bctx.newPage();
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next.stop();
  await api?.close();
  await ctx.app.close();
  ctx.db.$client.close();
});

/** The markup a person sees, without the scripts that carry the data to the browser. */
const visible = (html: string) => html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '');
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

async function page() {
  const res = await fetch(`${next.url}/painel/whatsapp`, { headers: { cookie } });
  assert.equal(res.status, 200);
  return visible(await res.text());
}

/** Submits the form that holds the button, with the fields a person would fill in. */
async function press(html: string, label: string, extra: Record<string, string> = {}) {
  const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) => f.includes(`>${label}</button>`));
  assert.ok(form, `sem botão "${label}"`);
  const data = new FormData();
  for (const [input] of form.matchAll(/<input\b[^>]*>/g)) {
    const name = input.match(/name="([^"]*)"/)?.[1];
    if (name) data.append(name, unescape(input.match(/value="([^"]*)"/)?.[1] ?? ''));
  }
  for (const [k, v] of Object.entries(extra)) data.set(k, v);
  const res = await fetch(`${next.url}/painel/whatsapp`, { method: 'POST', body: data, redirect: 'manual', headers: { cookie, origin: next.url } });
  return { status: res.status, html: visible(await res.text()) };
}

const BUTTON = 'Receber código';

test('número inválido mostra a orientação e não chama o worker', async () => {
  const res = await press(await page(), BUTTON, { modo: 'codigo', telefone: '123' });
  assert.match(res.html, new RegExp(PHONE_HELP.replace(/[().]/g, '\\$&')));
  assert.equal(ctx.fake.socks.length, 0);
  assert.equal(ctx.sessions.status(ctx.client.id).state, 'desconectado');
});

test('o número digitado com formatação chega ao worker normalizado', async () => {
  await press(await page(), BUTTON, { modo: 'codigo', telefone: '+55 (11) 91234-5678' });
  assert.equal(ctx.sessions.status(ctx.client.id).state, 'conectando');
  ctx.fake.last().qr('QR-1');
  await settle();
  assert.deepEqual(ctx.fake.last().pairingPhones, ['5511912345678']);
  assert.deepEqual(ctx.sessions.status(ctx.client.id), { state: 'aguardando_codigo', code: 'ABCD1234' });
});

test('worker fora do ar mostra a mensagem de indisponibilidade', async () => {
  const html = await page();
  const socks = ctx.fake.socks.length;
  await api!.close();
  api = null;
  const res = await press(html, BUTTON, { modo: 'codigo', telefone: '11912345678' });
  assert.match(res.html, new RegExp(UNAVAILABLE));
  assert.equal(ctx.fake.socks.length, socks);
});

/** The store has asked for a code and the phone shows it: the screen is open on it. */
async function openWithCode() {
  await ctx.sessions.connect(ctx.client.id, { pairPhone: '5511912345678' });
  ctx.fake.last().qr('QR-1');
  await settle();
  await tab.goto(`${proxy.url}/painel/whatsapp`);
  await tab.getByText('ABCD-1234').waitFor({ timeout: 10_000 });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('copiar o código copia 8 caracteres sem hífen e mostra Copiado por 3 segundos', { timeout: 60_000 }, async () => {
  await openWithCode();
  await tab.getByRole('button', { name: 'Copiar código' }).click();
  await tab.getByRole('button', { name: 'Copiado' }).waitFor({ timeout: 2000 });
  assert.equal(await tab.evaluate(() => navigator.clipboard.readText()), 'ABCD1234');
  // The screen asks the worker again every 2 s; the label must survive that.
  await sleep(2000);
  assert.equal(await tab.getByRole('button', { name: 'Copiado' }).count(), 1, 'ainda Copiado aos 2 s');
  await tab.getByRole('button', { name: 'Copiar código' }).waitFor({ timeout: 2500 });
});

test('o painel avisa conexão em andamento enquanto aguarda o código', async () => {
  const home = async () => visible(await (await fetch(`${next.url}/painel`, { headers: { cookie } })).text());
  const off = await home();
  assert.match(off, /WhatsApp desconectado\. Conecte para receber novos contatos/);
  await ctx.sessions.connect(ctx.client.id, { pairPhone: '5511912345678' });
  ctx.fake.last().qr('QR-1');
  await settle();
  assert.equal(ctx.sessions.status(ctx.client.id).state, 'aguardando_codigo');
  const waiting = await home();
  assert.match(waiting, /WhatsApp conectando…/);
  assert.doesNotMatch(waiting, /WhatsApp desconectado/);
});

/** What sticks out of the 390 px window: the page scrolling sideways, or any visible box past the right edge. */
const overflow = () =>
  tab.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const past = [...document.querySelectorAll('main *')]
      .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > width + 0.5)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    return { scroll: document.documentElement.scrollWidth - width, past };
  });

test('a 390 px a tela do código não rola na horizontal', async () => {
  await tab.goto(`${proxy.url}/painel/whatsapp`);
  await tab.getByRole('button', { name: 'Receber código' }).waitFor({ timeout: 10_000 });
  assert.deepEqual(await overflow(), { scroll: 0, past: [] }, 'sem sessão');
  await openWithCode();
  assert.deepEqual(await overflow(), { scroll: 0, past: [] }, 'aguardando o código');
  await ctx.timers.advance(2 * 60 * 1000);
  await tab.getByText('Código expirado.').waitFor({ timeout: 10_000 });
  assert.deepEqual(await overflow(), { scroll: 0, past: [] }, 'código expirado');
});
