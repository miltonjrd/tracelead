import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { conversations, users } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createSession } from '../../src/services/auth.js';
import { createStage } from '../../src/services/funnel.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { login } from '../helpers.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let cookie: string;
let api: Awaited<ReturnType<typeof startInternalApi>>;
const TOKEN = 'token-da-seguranca';
/** `app` listens once; every proxy of this file goes to the same address. */
let listening: Promise<string> | undefined;
const fastifyUrl = () => (listening ??= listen(ctx.app));
before(async () => {
  ctx = await seed();
  api = await startInternalApi({ token: TOKEN, port: 0, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, logger: false });
  const { port } = api!.server.address() as { port: number };
  next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${port}` });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
});
after(async () => {
  await next.stop();
  await api?.close();
  await ctx.app.close();
  ctx.db.$client.close();
});

const get = async (path = '/painel/whatsapp') => {
  const res = await fetch(`${next.url}${path}`, { headers: { cookie } });
  return { res, body: await res.text(), csp: res.headers.get('content-security-policy') ?? '' };
};
const nonceOf = (csp: string) => csp.match(/'nonce-([^']+)'/)?.[1];

test('C28: a CSP traz as diretivas do Fastify com nonce só no script-src', async () => {
  const fastify = String((await ctx.app.inject({ method: 'GET', url: '/login' })).headers['content-security-policy']);
  // Paths that merely start like the static folder are pages too.
  for (const path of ['/painel/whatsapp', '/pagina-que-nao-existe', '/_next/staticx', '/_next/static']) {
    const { csp, body } = await get(path);
    const nonce = nonceOf(csp);
    assert.ok(nonce, path);
    assert.equal(csp, fastify.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    const scripts = body.match(/<script\b[^>]*>/g) ?? [];
    assert.ok(scripts.length > 0);
    for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), `${path}: ${tag}`);
    assert.doesNotMatch(body, /<style\b| style="/, 'nada que o style-src bloqueie');
  }
});

test('C29: cada resposta da mesma página tem um nonce diferente', async () => {
  const nonces = [];
  for (let i = 0; i < 3; i++) nonces.push(nonceOf((await get()).csp));
  assert.equal(new Set(nonces).size, 3);
});

test('C31: o HTML vem com nosniff, Referrer-Policy e no-store', async () => {
  for (const path of ['/painel/whatsapp', '/pagina-que-nao-existe', '/_next/staticx', '/_next/static']) {
    const { res } = await get(path);
    assert.match(res.headers.get('content-type')!, /^text\/html/, path);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(res.headers.get('referrer-policy'), 'same-origin', path);
    const cache = res.headers.get('cache-control')!;
    // The screen sends exactly Fastify's value. On its own 404 Next replaces it with a longer list.
    if (path === '/painel/whatsapp') assert.equal(cache, 'no-store');
    else assert.ok(cache.split(/,\s*/).includes('no-store') && !/public|s-maxage/.test(cache), `${path}: ${cache}`);
  }
});

test('NPC-07 AC5: /painel leva a CSP do Fastify com nonce novo por resposta, sem violação no navegador', async () => {
  const fastify = String((await ctx.app.inject({ method: 'GET', url: '/login' })).headers['content-security-policy']);
  const nonces: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { res, csp, body } = await get('/painel?q=');
    assert.equal(res.status, 200);
    const nonce = nonceOf(csp)!;
    nonces.push(nonce);
    assert.equal(csp, fastify.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    const scripts = body.match(/<script\b[^>]*>/g) ?? [];
    assert.ok(scripts.length > 0);
    for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), tag);
  }
  assert.notEqual(nonces[0], nonces[1]);

  const proxy = await startProxy({ next: next.url, fastify: await fastifyUrl() });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'sid', value: cookie.slice('sid='.length), url: proxy.url }]);
    await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
    page.on('pageerror', (e) => void problems.push(e.message));
    await page.goto(`${proxy.url}/painel?q=`);
    await page.waitForLoadState('networkidle');
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await proxy.stop();
  }
});

// ---- the screens of the second stage ----

const STORE_SCREENS = [
  ['/painel/resultados', 'Resultados'],
  ['/painel/funil', 'Funil'],
  ['/painel/whatsapp', 'WhatsApp'],
] as const;

/** A browser in front of both servers, with every CSP violation and page error collected in `problems`. */
async function inBrowser(run: (open: () => Promise<{ page: Page; problems: string[] }>, url: string) => Promise<void>) {
  const proxy = await startProxy({ next: next.url, fastify: await fastifyUrl() });
  const browser = await chromium.launch();
  try {
    await run(async () => {
      const context = await browser.newContext();
      await context.addCookies([{ name: 'sid', value: await createSession(ctx.db, ctx.user.id), url: proxy.url }]);
      await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
      const page = await context.newPage();
      const problems: string[] = [];
      page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
      page.on('pageerror', (e) => void problems.push(e.message));
      return { page, problems };
    }, proxy.url);
  } finally {
    await browser.close();
    await proxy.stop();
  }
}

test('NPS-06 AC1: Resultados, Funil e WhatsApp sem sessão de loja redirecionam para login, admin ou senha, sem dados da loja', async () => {
  await createStage(ctx.db, ctx.client.id, 'Etapa Sigilosa');
  await addLead(ctx.db, ctx.client, [['c', Date.now() - MIN]], { name: 'Contato Sigiloso' });
  const [admin] = await ctx.db.select().from(users).where(eq(users.username, 'admin'));
  const sidOf = async (id: number) => `sid=${await createSession(ctx.db, id)}`;
  const asAdmin = await sidOf(admin!.id);
  const asStore = await sidOf(ctx.user.id);
  const check = async (who: string, headers: Record<string, string>, to: string) => {
    for (const [path] of STORE_SCREENS) {
      const res = await fetch(`${next.url}${path}`, { redirect: 'manual', headers });
      assert.deepEqual([res.status, res.headers.get('location')], [303, to], `${who} ${path}`);
      assert.doesNotMatch(await res.text(), /Loja Teste|Etapa Sigilosa|Contato Sigiloso|side-nav/, `${who} ${path}`);
    }
  };
  await check('sem cookie', {}, '/login');
  await check('sessão desconhecida', { cookie: 'sid=nao-existe' }, '/login');
  await check('admin', { cookie: asAdmin }, '/admin');
  await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, ctx.user.id));
  try {
    await check('senha pendente', { cookie: asStore }, '/senha');
  } finally {
    await ctx.db.update(users).set({ mustChangePassword: false }).where(eq(users.id, ctx.user.id));
  }
});

test('NPS-06 AC5: as três telas levam a CSP atual com nonce novo por resposta, e o navegador usa cada uma sem violação', async () => {
  await alertStore(ctx.db, ctx.client);
  await ctx.sessions.disconnect(ctx.client.id);
  const fastify = String((await ctx.app.inject({ method: 'GET', url: '/login' })).headers['content-security-policy']);
  for (const [path] of STORE_SCREENS) {
    const nonces: string[] = [];
    for (let i = 0; i < 2; i++) {
      const { res, csp, body } = await get(path);
      assert.equal(res.status, 200, path);
      const nonce = nonceOf(csp)!;
      nonces.push(nonce);
      assert.equal(csp, fastify.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`), path);
      assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/, path);
      const scripts = body.match(/<script\b[^>]*>/g) ?? [];
      assert.ok(scripts.length > 0, path);
      for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), `${path}: ${tag}`);
      assert.doesNotMatch(body, /<style\b| style="/, path);
    }
    assert.notEqual(nonces[0], nonces[1], path);
  }

  await inBrowser(async (open, url) => {
    const { page, problems } = await open();
    const visit = async (path: string) => {
      await page.goto(`${url}${path}`);
      await page.waitForLoadState('networkidle');
    };
    await visit('/painel/resultados');
    await page.getByRole('link', { name: '30 dias' }).click();
    await page.waitForURL('**/painel/resultados?atalho=30');
    assert.deepEqual(problems, [], 'Resultados');
    await visit('/painel/funil');
    await page.getByLabel('Nova etapa').fill('Etapa da CSP');
    await page.getByRole('button', { name: 'Adicionar' }).click();
    await page.getByText('Etapa “Etapa da CSP” criada.').waitFor();
    assert.deepEqual(problems, [], 'Funil');
    await visit('/painel/whatsapp');
    await page.getByRole('button', { name: 'Conectar com QR code' }).click();
    await page.getByText('Conectando…').first().waitFor();
    ctx.fake.last().qr('codigo-da-csp');
    // The QR is an SVG put into the page as markup: a style inside it would be refused by the policy.
    const qr = page.getByRole('img', { name: 'QR code para conectar o WhatsApp' });
    await qr.waitFor({ timeout: 10_000 });
    assert.ok((await qr.locator('svg').boundingBox())!.width > 0);
    assert.deepEqual(problems, [], 'WhatsApp');
  });
  await ctx.sessions.disconnect(ctx.client.id);
});

/** A running sound policy and an allowed notification, both counted. */
const COUNT_ALERTS = `
  localStorage.setItem('tl-alertas', JSON.stringify({ sound: true, notify: true }));
  window.__notas = 0;
  window.__avisos = [];
  window.AudioContext = class {
    state = 'running'; currentTime = 0; destination = {};
    async resume() {}
    createOscillator() { return { frequency: { value: 0 }, connect() {}, start() { window.__notas++; }, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  };
  window.Notification = class { static permission = 'granted'; };
  ServiceWorkerRegistration.prototype.showNotification = async (title, options) => void window.__avisos.push(title + ' | ' + options.body);
`;

test('NPS-06 AC6: nas três telas o lead que passa do prazo sobe o contador, toca o som e notifica, com o item da tela marcado', async () => {
  const client = await alertStore(ctx.db, ctx.client);
  await ctx.sessions.connect(client.id);
  ctx.fake.last().open();
  await inBrowser(async (open, url) => {
    for (const [path, label] of STORE_SCREENS) {
      await ctx.db.delete(conversations);
      const { page, problems } = await open();
      await page.addInitScript(COUNT_ALERTS);
      await page.clock.install();
      await page.goto(`${url}${path}`);
      await page.waitForLoadState('networkidle');
      await page.evaluate('window.__semRecarga = true');
      assert.equal((await page.locator('.side-link.active').textContent())!.replace(/\d+$/, '').trim(), label);
      assert.equal(await page.locator('#alert-count').isHidden(), true, path);
      assert.equal(await page.evaluate('window.__notas'), 0, path);

      const name = `Espera em ${label}`;
      await addLead(ctx.db, client, [['c', Date.now() - 90 * MIN]], { name });
      const reply = page.waitForResponse((r) => new URL(r.url()).pathname === '/painel/sem-resposta');
      await page.clock.runFor(30_000);
      await reply;
      await page.locator('#alert-count').filter({ hasText: '1' }).waitFor();
      await page.waitForFunction('window.__avisos.length > 0');
      assert.equal(await page.evaluate('window.__notas'), 2, `${path}: as duas notas do som`);
      const shown = (await page.evaluate('window.__avisos')) as string[];
      assert.equal(shown.length, 1, path);
      assert.match(shown[0]!, new RegExp(name), path);
      assert.equal(await page.evaluate('window.__semRecarga === true'), true, 'a página recarregou');
      assert.deepEqual(problems, [], path);
      await page.context().close();
    }
  });
});
