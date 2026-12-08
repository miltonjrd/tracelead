// Drives the screen in a real browser (`npx playwright install chromium` once).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { startInternalApi } from '../../src/internalApi.js';
import { login } from '../helpers.js';
import { listen, seed, startNext, startProxy } from './harness.js';

const TOKEN = 'token-do-navegador';
const CONFIRM = 'Desconectar o WhatsApp? Novos contatos deixam de chegar.';
const UNAVAILABLE = 'Não foi possível consultar o WhatsApp. Tente de novo em instantes.';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
/** The stylesheet and fonts of the screen come from Fastify, as they do behind Caddy. */
let proxy: Awaited<ReturnType<typeof startProxy>>;
let api: NonNullable<Awaited<ReturnType<typeof startInternalApi>>>;
let apiPort: number;
let browser: Browser;
let bctx: BrowserContext;
let page: Page;
/** When each state question and each command reached the worker. */
let asks: number[] = [];
let commands: string[] = [];
let problems: string[] = [];

const startApi = async (port: number) =>
  (await startInternalApi({
    token: TOKEN, port, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions,
    logger: {
      level: 'info',
      stream: {
        write: (line: string) => {
          const { req } = JSON.parse(line) as { req?: { method: string; url: string } };
          if (req?.method === 'GET') asks.push(performance.now());
          else if (req) commands.push(req.url.split('/').pop()!);
        },
      },
    },
  }))!;

before(async () => {
  ctx = await seed();
  api = await startApi(0);
  apiPort = (api.server.address() as { port: number }).port;
  next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${apiPort}` });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
  bctx = await browser.newContext();
  const sid = (await login(ctx.app, 'loja', 'loja-pass-123')).slice('sid='.length);
  await bctx.addCookies([{ name: 'sid', value: sid, url: proxy.url }]);
  // Runs in the browser, outside the page's policy.
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
});
beforeEach(async () => {
  await page?.close();
  await ctx.sessions.disconnect(ctx.client.id);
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const see = (text: string) => page.locator('#wa-status').getByText(text).first().waitFor({ timeout: 10_000 });
const press = (name: string) => page.getByRole('button', { name }).click();
const qr = () => page.getByRole('img', { name: 'QR code para conectar o WhatsApp' });

/** Opens the screen and marks the document, so a reload would be noticed. */
async function openScreen() {
  await page.goto(`${proxy.url}/painel/whatsapp`);
  await page.waitForLoadState('networkidle');
  await page.evaluate('window.__semRecarga = true');
}
const notReloaded = async () => assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');

/** The gaps between the questions the screen asks on its own during `ms`. */
async function gaps(ms: number) {
  await sleep(500);
  asks = [];
  await sleep(ms);
  return { count: asks.length, gaps: asks.slice(1).map((t, i) => t - asks[i]!) };
}

async function assertPolls(state: string) {
  const seen = await gaps(6500);
  assert.ok(seen.count >= 2 && seen.count <= 4, `${state}: ${seen.count} consultas em 6,5 s`);
  for (const gap of seen.gaps) assert.ok(gap >= 1900 && gap < 3000, `${state}: ${gap} ms entre consultas`);
}
const assertQuiet = async (state: string) => assert.equal((await gaps(4500)).count, 0, `${state} não consulta sozinho`);

test('C14: a tela consulta a cada 2 s só com a conexão em andamento, sem recarregar', { timeout: 90_000 }, async () => {
  await openScreen();
  await assertQuiet('desconectado');
  await press('Conectar com QR code');
  await see('Conectando…');
  await assertPolls('conectando');
  ctx.fake.last().qr('QR-A');
  await qr().waitFor({ timeout: 10_000 });
  const first = await qr().innerHTML();
  ctx.fake.last().qr('QR-B');
  await assertPolls('aguardando_qr');
  assert.notEqual(await qr().innerHTML(), first, 'o QR novo chegou sozinho');
  ctx.fake.last().close(500);
  await see('Reconectando…');
  await assertPolls('reconectando');
  await notReloaded();
  await ctx.timers.advance(1000);
  ctx.fake.last().close(440);
  await see('Aberto em outro lugar');
  await assertQuiet('substituida');
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().qr('QR-C'); // the two-minute limit starts with the first QR
  await openScreen();
  await ctx.timers.advance(2 * 60 * 1000);
  await see('QR expirado.');
  await assertQuiet('qr_expirado');
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  await openScreen();
  await assertQuiet('conectado');
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().close(401);
  await openScreen();
  await see('Conecte de novo, com o código ou com o QR code.');
  await assertQuiet('desconectado_logout');
});

test('C15: os três botões de conexão pedem a conexão e mostram o estado sem recarregar', { timeout: 60_000 }, async () => {
  const connects = async (label: string) => {
    commands = [];
    await press(label);
    await see('Conectando…');
    assert.deepEqual(commands, ['conectar'], label);
    await notReloaded();
  };
  await openScreen();
  await connects('Conectar com QR code');
  ctx.fake.last().qr('QR-A');
  await ctx.timers.advance(2 * 60 * 1000);
  await see('QR expirado.');
  await connects('Conectar com QR code');
  ctx.fake.last().close(440);
  await see('Aberto em outro lugar');
  await connects('Conectar com QR code');
});

test('C16: "Desconectar" pede confirmação, e só ao aceitar chama o worker', { timeout: 60_000 }, async () => {
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  const sock = ctx.fake.last();
  await openScreen();
  let asked = '';
  page.once('dialog', (d) => ((asked = d.message()), void d.dismiss()));
  commands = [];
  await press('Desconectar');
  await sleep(1500);
  assert.equal(asked, CONFIRM);
  assert.deepEqual(commands, []);
  assert.equal(sock.loggedOut, false);
  await see('Conectado');

  page.once('dialog', (d) => void d.accept());
  await press('Desconectar');
  await see('O WhatsApp ainda não está conectado.');
  assert.deepEqual(commands, ['desconectar']);
  assert.equal(sock.loggedOut, true);
  await notReloaded();
});

test('C30: abrir, conectar, ver o QR e desconectar não gera violação de CSP nem erro no console', { timeout: 60_000 }, async () => {
  await openScreen();
  await press('Conectar com QR code');
  await see('Conectando…');
  ctx.fake.last().qr('QR-A');
  await qr().waitFor({ timeout: 10_000 });
  ctx.fake.last().open();
  await see('Conectado');
  page.once('dialog', (d) => void d.accept());
  await press('Desconectar');
  await see('O WhatsApp ainda não está conectado.');
  assert.deepEqual(problems, []);
  // The listener does report: a style the policy forbids shows up.
  await page.evaluate(`document.body.setAttribute('style', 'color: red')`);
  await sleep(300);
  assert.ok(problems.some((p) => p.startsWith('CSP style-src')), problems.join('\n'));
});

test('C34: depois de uma falha a tela continua consultando e volta sozinha quando o worker responde', { timeout: 90_000 }, async () => {
  await openScreen();
  await press('Conectar com QR code');
  await see('Conectando…');
  await api.close();
  try {
    await see(UNAVAILABLE);
    await sleep(5000);
    await see(UNAVAILABLE);
  } finally {
    api = await startApi(apiPort);
  }
  ctx.fake.last().qr('QR-DE-VOLTA');
  await qr().waitFor({ timeout: 10_000 });
  assert.equal(await page.getByText(UNAVAILABLE).count(), 0);
  await notReloaded();

  // A button pressed while the worker is down leaves no stale message behind either.
  await ctx.sessions.disconnect(ctx.client.id);
  await openScreen();
  await api.close();
  try {
    await press('Conectar com QR code');
    await see(UNAVAILABLE);
  } finally {
    api = await startApi(apiPort);
  }
  await see('O WhatsApp ainda não está conectado.');
  assert.equal(await page.getByText(UNAVAILABLE).count(), 0);
  await notReloaded();
});

test('NPS-04 AC9: com a conexão em andamento o estado é consultado a cada 2 s sem recarregar', { timeout: 60_000 }, async () => {
  await openScreen();
  await press('Conectar com QR code');
  await see('Conectando…');
  await assertPolls('conectando');
  ctx.fake.last().open();
  await see('Conectado');
  await notReloaded();
  assert.equal(await page.locator('.shell').evaluate((el) => getComputedStyle(el).display), 'grid', 'o app.css foi aplicado');
});

test('NPS-04 AC10: "Desconectar" só desconecta depois da confirmação', { timeout: 60_000 }, async () => {
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  const sock = ctx.fake.last();
  await openScreen();
  let asked = '';
  page.once('dialog', (d) => ((asked = d.message()), void d.dismiss()));
  commands = [];
  await press('Desconectar');
  await sleep(1000);
  assert.deepEqual([asked, commands, sock.loggedOut], [CONFIRM, [], false]);
  page.once('dialog', (d) => void d.accept());
  await press('Desconectar');
  await see('O WhatsApp ainda não está conectado.');
  assert.deepEqual([commands, sock.loggedOut], [['desconectar'], true]);
});

test('NPS-04 AC11: com o pedido de conectar ou desconectar em andamento o botão fica desabilitado', { timeout: 60_000 }, async () => {
  /** Holds the next command of the screen, which is a POST to the page itself. */
  const holdCommand = async () => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route('**/painel/whatsapp', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    return async () => {
      release();
      await page.unrouteAll({ behavior: 'wait' });
    };
  };
  const disabled = async (name: string) => {
    const button = page.getByRole('button', { name });
    await sleep(300);
    assert.equal(await button.isDisabled(), true, name);
  };
  await openScreen();
  let release = await holdCommand();
  await press('Conectar com QR code');
  await disabled('Conectar com QR code');
  await release();
  await see('Conectando…');
  ctx.fake.last().open();
  await see('Conectado');
  release = await holdCommand();
  page.once('dialog', (d) => void d.accept());
  await press('Desconectar');
  await disabled('Desconectar');
  await release();
  await see('O WhatsApp ainda não está conectado.');
  await notReloaded();
});

test('NPS EDGE1: o worker que cai com a tela aberta mostra o aviso de consulta indisponível na próxima leitura', { timeout: 60_000 }, async () => {
  await openScreen();
  await press('Conectar com QR code');
  await see('Conectando…');
  await api.close();
  try {
    await page.locator('#wa-status p.flash-erro', { hasText: UNAVAILABLE }).waitFor({ timeout: 10_000 });
    await notReloaded();
  } finally {
    api = await startApi(apiPort);
  }
});
