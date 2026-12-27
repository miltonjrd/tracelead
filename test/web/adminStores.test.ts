// The store list of the admin, in Next (NAD-01, NAD-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq, ne } from 'drizzle-orm';
import { clients, sessions } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { loadAuthState } from '../../src/services/whatsappAuthState.js';
import { address, crossed, hold, inPlace, open, startAdmin, visit, type Admin } from './adminHarness.js';

const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';

let admin: Admin;
before(async () => {
  admin = await startAdmin();
  const saved = await loadAuthState(admin.db, admin.client.id);
  saved.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await saved.saveCreds();
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(clients).where(ne(clients.id, admin.client.id));
  await admin.db.update(clients).set({ active: true }).where(eq(clients.id, admin.client.id));
});

const raw = async (path: string) => {
  const cookie = `${SESSION_COOKIE}=${await createSession(admin.db, admin.adminId)}`;
  const res = await fetch(`${admin.next.url}${path}`, { redirect: 'manual', headers: { cookie } });
  return { res, body: await res.text() };
};
const items = (page: import('playwright').Page) => page.locator('ul.list li');
const button = (page: import('playwright').Page, store: string, name: string) => items(page).filter({ hasText: store }).getByRole('button', { name });
const isActive = async () => (await admin.db.select().from(clients).where(eq(clients.id, admin.client.id)))[0]!.active;

test('NAD-01 AC15: a lista de lojas vem do Next sem menu, como hoje, com o usuário, "Trocar senha" e "Sair"', async () => {
  await createClient(admin.db, { name: 'Aurora' });
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  assert.equal(await page.title(), 'Clientes · TraceLead');
  assert.equal(await page.locator('h1').textContent(), 'Clientes');
  assert.equal(await page.locator('nav').count(), 0);
  assert.equal(await page.locator('.logout span').textContent(), 'admin');
  assert.deepEqual(await page.locator('.logout a, .logout button').allTextContents(), ['Trocar senha', 'Sair']);
  assert.deepEqual(await items(page).locator('a').allTextContents(), ['Aurora', 'Loja Teste']);
  assert.equal(await page.getByRole('link', { name: 'Novo cliente' }).getAttribute('href'), '/admin/novo');
  assert.equal(await items(page).locator('a').last().getAttribute('href'), `/admin/c/${admin.client.id}`);
});

test('NAD-01 AC17: loja que não existe responde 404 com a lista de clientes', async () => {
  const { page } = await admin.window();
  const problems: string[] = [];
  page.on('console', (m) => void (/Content Security Policy/i.test(m.text()) && problems.push(m.text())));
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999`);
  assert.equal(res!.status(), 404);
  await page.locator('h1', { hasText: 'Clientes' }).waitFor();
  assert.deepEqual(await items(page).locator('a').allTextContents(), ['Loja Teste']);
  assert.equal(await page.title(), 'Não encontrado · TraceLead');
  assert.equal(await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).position), 'sticky');
  assert.deepEqual(problems, []);
});

test('NAD-01 AC17: o id escrito de outro jeito ("01", "1.0") não é loja, na tela como na API', async () => {
  const id = admin.client.id;
  for (const written of [`0${id}`, `${id}.0`]) {
    for (const screen of ['', '/contatos', '/vendas']) {
      const page = await raw(`/admin/c/${written}${screen}`);
      assert.equal(page.res.status, 404, `${written}${screen}`);
      const api = await raw(`/admin/api/lojas/${written}/${screen.slice(1) || 'relatorio'}`);
      assert.equal(api.res.status, 404, `api ${written}${screen}`);
    }
  }
  assert.equal((await raw(`/admin/c/${id}`)).res.status, 200);
});

test('NAD-01 AC18: com uma só loja /admin leva ao relatório dela; com duas ou com "todos" mostra a lista', async () => {
  const single = await raw('/admin');
  assert.deepEqual([single.res.status, single.res.headers.get('location')], [307, `/admin/c/${admin.client.id}`]);
  const all = await raw('/admin?todos=1');
  assert.equal(all.res.status, 200);
  assert.match(all.body, /<h1>Clientes<\/h1>/);
  await createClient(admin.db, { name: 'Aurora' });
  const two = await raw('/admin');
  assert.equal(two.res.status, 200);
  assert.match(two.body, /<h1>Clientes<\/h1>/);
});

test('NAD-01 AC18: chegar a /admin sem recarregar também leva à única loja, sem deixar /admin no histórico', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  await visit(page, '/admin');
  await page.locator('main h1', { hasText: /^Semana de / }).waitFor();
  assert.equal(address(page), `/admin/c/${admin.client.id}`);
  await page.goBack();
  await page.locator('main h1', { hasText: 'Clientes' }).waitFor();
  assert.equal(address(page), '/admin?todos=1');
  await inPlace(page);
});

test('NAD-02 AC13: Desativar e Reativar mudam a loja, os acessos, o rastreio e a conexão, sem recarregar nem confirmar', async () => {
  await admin.sessions.connect(admin.client.id);
  const sock = admin.fake.last();
  await createSession(admin.db, admin.user.id);
  const { page } = await admin.window();
  const dialogs: string[] = [];
  page.on('dialog', (d) => void (dialogs.push(d.message()), d.dismiss()));
  await open(admin, page, '/admin?todos=1');

  await button(page, 'Loja Teste', 'Desativar').click();
  await button(page, 'Loja Teste', 'Reativar').waitFor();
  assert.equal(await items(page).locator('.badge').textContent(), 'Desativado');
  assert.equal(await isActive(), false);
  assert.deepEqual(await admin.db.select().from(sessions).where(eq(sessions.userId, admin.user.id)), []);
  assert.deepEqual([sock.ended, sock.loggedOut], [true, false]);
  const click = await admin.app.inject({ method: 'POST', url: '/click', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ k: admin.client.publicKey, ref: 'ABC23' }) });
  assert.equal(click.statusCode, 404);

  await button(page, 'Loja Teste', 'Reativar').click();
  await button(page, 'Loja Teste', 'Desativar').waitFor();
  assert.equal(await items(page).locator('.badge').count(), 0);
  assert.equal(await isActive(), true);
  assert.equal(admin.sessions.status(admin.client.id).state, 'conectando');
  admin.sessions.pause(admin.client.id);
  assert.deepEqual(dialogs, []);
  await inPlace(page);
});

test('NAD-02 AC14: sem o worker a tela mostra a falha de gravação e a lista mostra o estado gravado', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  await admin.stopWorker();
  try {
    await button(page, 'Loja Teste', 'Desativar').click();
    await page.getByRole('alert').filter({ hasText: NETWORK_ERROR }).waitFor();
    await button(page, 'Loja Teste', 'Reativar').waitFor();
    assert.equal(await isActive(), false);
    await inPlace(page);
  } finally {
    await admin.startWorker();
  }
});

test('NAD-02 AC17: gravação sem rede ou com erro do servidor mantém a lista, mostra a mensagem e não repete sozinha', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  for (const fail of ['abort', '500'] as const) {
    let sent = 0;
    await page.route('**/admin/api/lojas/*/desativar', (route) => {
      sent++;
      return fail === 'abort' ? route.abort() : route.fulfill({ status: 500, json: { erro: 'x' } });
    });
    await button(page, 'Loja Teste', 'Desativar').click();
    await page.getByRole('alert').filter({ hasText: NETWORK_ERROR }).waitFor();
    await page.waitForTimeout(5_500);
    assert.equal(sent, 1, fail);
    assert.equal(await button(page, 'Loja Teste', 'Desativar').isEnabled(), true);
    await page.unroute('**/admin/api/lojas/*/desativar');
  }
  assert.equal(await isActive(), true);
  await inPlace(page);
});

test('NAD-02 AC18: enquanto a gravação não volta, o mesmo botão não envia de novo', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  const held = await hold(page, '**/admin/api/lojas/*/desativar');
  await button(page, 'Loja Teste', 'Desativar').click();
  assert.equal(await button(page, 'Loja Teste', 'Desativar').isDisabled(), true);
  await button(page, 'Loja Teste', 'Desativar').click({ force: true });
  await held.release();
  await button(page, 'Loja Teste', 'Reativar').waitFor();
  assert.equal(held.seen.length, 1);
});

test('NAD-02 AC19: gravação ou leitura com a sessão vencida manda para /login', async () => {
  for (const gesture of ['gravar', 'ler'] as const) {
    const { page } = await admin.window();
    await open(admin, page, '/admin?todos=1');
    await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
    if (gesture === 'gravar') await button(page, 'Loja Teste', 'Desativar').click();
    else await visit(page, '/admin?todos=1');
    await page.waitForURL(`${admin.proxy.url}/login`);
  }
  assert.equal(await isActive(), true);
});

test('NAD-02 AC5 AC6: a leitura mostra o skeleton, repete a cada 5 s sem mensagem e chega sozinha', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  const asked: number[] = [];
  let fail = 2;
  await page.route('**/admin/api/lojas', (route) => {
    asked.push(performance.now());
    if (fail-- > 0) return fail ? route.abort() : route.fulfill({ status: 500, json: { erro: 'x' } });
    return route.continue();
  });
  await visit(page, '/admin?todos=1');
  await page.locator('.skeleton').waitFor();
  assert.equal(await page.locator('h1').textContent(), 'Clientes');
  assert.equal(await page.getByText('Loja Teste').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'TraceLead' }).isVisible(), true);
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator('.flash').count(), 0);
  await page.locator('.skeleton').waitFor({ state: 'detached', timeout: 20_000 });
  assert.equal(asked.length, 3);
  for (const gap of [asked[1]! - asked[0]!, asked[2]! - asked[1]!]) assert.ok(gap >= 4_900 && gap < 7_000, `${asked[1]! - asked[0]!} ${asked[2]! - asked[1]!}`);
  assert.equal(address(page), '/admin?todos=1');
  await inPlace(page);
});

test('NAD-02 AC13: respostas de duas lojas desativadas fora de ordem não reativam na tela a outra', async () => {
  await createClient(admin.db, { name: 'Aurora' });
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  const answer = await crossed(page, '**/admin/api/lojas/*/desativar');
  await button(page, 'Loja Teste', 'Desativar').click();
  await button(page, 'Aurora', 'Desativar').click();
  await answer();
  assert.equal(await items(page).getByRole('button', { name: 'Reativar' }).count(), 2);
  assert.equal(await items(page).locator('.badge').count(), 2);
  await inPlace(page);
});
