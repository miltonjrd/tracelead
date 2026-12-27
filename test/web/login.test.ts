// The login and password screens of Next in a real browser, behind the proxy that stands for Caddy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { createUser } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { listen, NEXT_AUTH, seed, startNext, startProxy } from './harness.js';

const TOO_MANY = 'Muitas tentativas. Aguarde um minuto e tente de novo.';
const NOT_SENT = 'Não deu para enviar. Confira a conexão e tente de novo.';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let problems: string[] = [];

before(async () => {
  // The limit of tries is per address: with a trusted proxy each context can bring its own.
  ctx = await seed({ env: { TRUST_PROXY: 'true' } });
  await createUser(ctx.db, { username: 'nova', password: 'nova-pass-123', role: 'client', clientId: ctx.client.id, mustChangePassword: true });
  next = await startNext({ DATABASE_PATH: ctx.path });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  await next?.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

let address = 0;
async function open(path: string, options: BrowserContextOptions = {}, cookie?: string): Promise<Page> {
  const bctx = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': `10.0.0.${++address}` }, ...options });
  if (cookie) await bctx.addCookies([{ name: 'sid', value: cookie, url: proxy.url }]);
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  const page = await bctx.newPage();
  page.on('console', (m) => void (m.type() === 'error' && /CSP|Content Security/.test(m.text()) && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
  return page;
}

const userId = async (username: string) => (ctx.db.$client.prepare('select id from users where username = ?').get(username) as { id: number }).id;
const sessionOf = async (username: string) => createSession(ctx.db, await userId(username));
const arrive = (page: Page, path: string) => page.waitForURL((url) => url.pathname === path);

async function enter(page: Page, username: string, password: string) {
  await page.getByLabel('Usuário').fill(username);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
async function change(page: Page, current: string, next: string, confirm: string) {
  await page.getByLabel('Senha atual').fill(current);
  await page.getByLabel('Nova senha (mínimo 8 caracteres)').fill(next);
  await page.getByLabel('Repita a nova senha').fill(confirm);
  await page.getByRole('button', { name: 'Salvar senha' }).click();
}
const alert = (page: Page) => page.locator('form [role="alert"]');

test('NLG AC2: quem tem sessão não vê o login', async () => {
  for (const [who, to] of [['admin', '/admin'], ['loja', '/painel']] as const) {
    const res = await fetch(`${proxy.url}/login`, { redirect: 'manual', headers: { cookie: `sid=${await sessionOf(who)}` } });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, proxy.url).pathname], [303, to]);
  }
});

test('NLG AC3: entrar abre o destino de cada usuário', async () => {
  for (const [username, password, to] of [['admin', 'admin-pass-123', '/admin'], ['loja', 'loja-pass-123', '/painel'], ['nova', 'nova-pass-123', '/senha']] as const) {
    const page = await open('/login');
    assert.equal(await page.evaluate("document.activeElement.getAttribute('name')"), 'username');
    await enter(page, username, password);
    // The admin's home may move on to a store: the destination is where the login sends.
    await page.waitForURL((url) => url.pathname === to || (to === '/admin' && url.pathname.startsWith('/admin/')));
  }
});

test('NLG AC4: login recusado mantém o digitado', async () => {
  const page = await open('/login');
  await enter(page, 'loja', 'errada-123');
  await alert(page).getByText('Usuário ou senha incorretos.').waitFor();
  assert.deepEqual([await page.getByLabel('Usuário').inputValue(), await page.getByLabel('Senha').inputValue()], ['loja', 'errada-123']);
  assert.equal(new URL(page.url()).pathname, '/login');
});

test('NLG AC11: o décimo primeiro envio avisa nas duas telas', async () => {
  const page = await open('/login');
  for (let i = 0; i < 10; i++) {
    const answered = page.waitForResponse((r) => r.request().method() === 'POST');
    await enter(page, 'loja', 'errada-123');
    assert.equal((await answered).status(), 401);
    await alert(page).getByText('Usuário ou senha incorretos.').waitFor();
  }
  await enter(page, 'loja', 'errada-123');
  await alert(page).getByText(TOO_MANY).waitFor();
  assert.equal(await page.getByLabel('Usuário').inputValue(), 'loja');

  const password = await open('/senha', {}, await sessionOf('loja'));
  for (let i = 0; i < 10; i++) {
    const answered = password.waitForResponse((r) => r.request().method() === 'POST');
    await change(password, 'errada-123', 'senha-nova-123', 'senha-nova-123');
    assert.equal((await answered).status(), 400);
    await alert(password).getByText('A senha atual está incorreta').waitFor();
  }
  await change(password, 'errada-123', 'senha-nova-123', 'senha-nova-123');
  await alert(password).getByText(TOO_MANY).waitFor();
  assert.equal(await password.getByLabel('Senha atual').inputValue(), 'errada-123');
});

test('NLG AC12: falha de envio avisa e não repete', async () => {
  const page = await open('/login');
  let sent = 0;
  for (const fail of [() => null, () => 500] as const) {
    await page.unrouteAll();
    await page.route('**/login', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      sent++;
      return fail() ? route.fulfill({ status: 500, body: 'erro' }) : route.abort();
    });
    const before = sent;
    await enter(page, 'loja', 'loja-pass-123');
    await alert(page).getByText(NOT_SENT).waitFor();
    await page.waitForTimeout(1500);
    assert.equal(sent, before + 1);
  }
});

test('NLG AC13: um envio por vez', async () => {
  const page = await open('/login');
  let sent = 0;
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/login', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sent++;
    await held;
    await route.continue();
  });
  await enter(page, 'loja', 'errada-123');
  assert.equal(await page.getByRole('button', { name: 'Entrar' }).isDisabled(), true);
  await page.getByLabel('Senha').press('Enter');
  await page.waitForTimeout(500);
  release();
  await alert(page).waitFor();
  assert.equal(sent, 1);
});

test('NLG AC15: cabeçalhos e CSP das duas telas', async () => {
  const res = await fetch(`${proxy.url}/login`);
  assert.match(res.headers.get('content-security-policy')!, /script-src 'self' 'nonce-/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'same-origin');
  const cookie = await sessionOf('loja');
  const password = await fetch(`${proxy.url}/senha`, { headers: { cookie: `sid=${cookie}` } });
  assert.match(password.headers.get('content-security-policy')!, /script-src 'self' 'nonce-/);
  assert.equal(password.headers.get('cache-control'), 'no-store');
  problems = [];
  await open('/login');
  await open('/senha', {}, cookie);
  assert.deepEqual(problems, []);
});

test('NLG AC16: service worker e manifesto', async () => {
  const page = await open('/login');
  assert.equal(await page.evaluate("navigator.serviceWorker.ready.then((r) => new URL(r.active.scriptURL).pathname)"), '/sw.js');
  assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'), '/manifest.webmanifest');
  const password = await open('/senha', {}, await sessionOf('loja'));
  assert.equal(await password.evaluate("navigator.serviceWorker.ready.then((r) => new URL(r.active.scriptURL).pathname)"), '/sw.js');
  assert.equal(await password.locator('link[rel="manifest"]').getAttribute('href'), '/manifest.webmanifest');
});

test('NLG AC17: Caddyfiles levam as telas ao Next e os POSTs ao Fastify', () => {
  for (const file of ['Caddyfile', 'Caddyfile.spike']) {
    const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    const block = text.match(/@auth \{\s+method GET HEAD\s+path_regexp (\S+)\s+\}\s+reverse_proxy @auth web:3000/);
    assert.ok(block, file);
    assert.equal(block[1], NEXT_AUTH.source.replace(/\\\//g, '/'), file);
    for (const path of ['/Login', '/login/', '/loginx', '/Senha', '/senha/']) assert.ok(!new RegExp(block[1]!).test(path), path);
  }
});

test('NLG AC5: senha sem sessão vai ao login', async () => {
  const res = await fetch(`${proxy.url}/senha`, { redirect: 'manual' });
  assert.deepEqual([res.status, new URL(res.headers.get('location')!, proxy.url).pathname], [303, '/login']);
});

test('NLG AC7: o primeiro acesso não tem Cancelar', async () => {
  const page = await open('/senha', {}, await sessionOf('nova'));
  await page.getByRole('heading', { name: 'Crie sua senha' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Cancelar' }).count(), 0);
});

test('NLG AC8: cancelar volta para a área do usuário', async () => {
  for (const [who, to] of [['admin', '/admin'], ['loja', '/painel']] as const) {
    const page = await open('/senha', {}, await sessionOf(who));
    await page.getByRole('link', { name: 'Cancelar' }).click();
    await page.waitForURL((url) => url.pathname === to || (to === '/admin' && url.pathname.startsWith('/admin/')));
  }
});

test('NLG AC10: troca recusada mostra a mensagem e mantém o digitado', async () => {
  const page = await open('/senha', {}, await sessionOf('loja'));
  await change(page, 'loja-pass-123', 'senha-nova-123', 'outra-coisa-1');
  await alert(page).getByText('A confirmação não confere com a nova senha.').waitFor();
  const typed = await Promise.all(['Senha atual', 'Nova senha (mínimo 8 caracteres)', 'Repita a nova senha'].map((l) => page.getByLabel(l).inputValue()));
  assert.deepEqual(typed, ['loja-pass-123', 'senha-nova-123', 'outra-coisa-1']);
});

test('NLG AC9: salvar a senha abre a área e derruba as outras sessões', async () => {
  const other = await sessionOf('loja');
  const page = await open('/senha', {}, await sessionOf('loja'));
  await change(page, 'loja-pass-123', 'senha-nova-123', 'senha-nova-123');
  await arrive(page, '/painel');
  const res = await fetch(`${proxy.url}/senha`, { redirect: 'manual', headers: { cookie: `sid=${other}` } });
  assert.equal(res.status, 303);
});
