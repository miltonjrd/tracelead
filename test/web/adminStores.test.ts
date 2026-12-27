// The choice of the store under the logo, and turning a store off and on, in Next.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq, ne } from 'drizzle-orm';
import { clients, sessions } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { loadAuthState } from '../../src/services/whatsappAuthState.js';
import { address, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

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
const picker = (page: import('playwright').Page) => page.locator('.sidebar [data-select="cliente"]');
const choose = async (page: import('playwright').Page, name: string) => {
  await picker(page).click();
  await page.getByRole('option', { name, exact: true }).click();
};
const button = (page: import('playwright').Page, name: string) => page.locator('main').getByRole('button', { name, exact: true });
const isActive = async () => (await admin.db.select().from(clients).where(eq(clients.id, admin.client.id)))[0]!.active;
const system = () => `/admin/c/${admin.client.id}/sistema`;

test('o select sob a logo traz as lojas e "Novo cliente", e troca de loja na mesma tela sem recarregar', async () => {
  const other = await createClient(admin.db, { name: 'Aurora' });
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/vendas`);
  assert.equal(await picker(page).textContent(), 'Loja Teste');
  assert.equal(await page.getByRole('link', { name: 'Clientes' }).count(), 0);
  await picker(page).click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Aurora', 'Loja Teste', '+ Novo cliente']);
  await page.keyboard.press('Escape');
  await choose(page, 'Aurora');
  await page.locator('main h1', { hasText: 'Vendas' }).waitFor();
  assert.equal(address(page), `/admin/c/${other.id}/vendas`);
  assert.equal(await picker(page).textContent(), 'Aurora');
  await choose(page, '+ Novo cliente');
  await page.locator('main h1', { hasText: 'Novo cliente' }).waitFor();
  assert.equal(address(page), '/admin/novo');
  assert.equal(await picker(page).textContent(), 'Selecionar cliente');
  await inPlace(page);
});

test('/admin abre a primeira loja ativa', async () => {
  const single = await raw('/admin');
  assert.deepEqual([single.res.status, single.res.headers.get('location')], [307, `/admin/c/${admin.client.id}`]);
  const aurora = await createClient(admin.db, { name: 'Aurora' });
  await admin.db.update(clients).set({ active: false }).where(eq(clients.id, aurora.id));
  assert.equal((await raw('/admin')).res.headers.get('location'), `/admin/c/${admin.client.id}`);
});

test('NAD-01 AC17: loja que não existe responde 404 com o select de clientes', async () => {
  const { page } = await admin.window();
  const problems: string[] = [];
  page.on('console', (m) => void (/Content Security Policy/i.test(m.text()) && problems.push(m.text())));
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999`);
  assert.equal(res!.status(), 404);
  await page.locator('h1', { hasText: 'Cliente não encontrado' }).waitFor();
  assert.equal(await picker(page).textContent(), 'Selecionar cliente');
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

test('NAD-02 AC13: Desativar e Reativar em Sistema mudam a loja, os acessos, o rastreio e a conexão, sem recarregar', async () => {
  await admin.sessions.connect(admin.client.id);
  const sock = admin.fake.last();
  await createSession(admin.db, admin.user.id);
  const { page } = await admin.window();
  await open(admin, page, system());

  await button(page, 'Desativar').click();
  await button(page, 'Reativar').waitFor();
  assert.equal(await isActive(), false);
  assert.deepEqual(await admin.db.select().from(sessions).where(eq(sessions.userId, admin.user.id)), []);
  assert.deepEqual([sock.ended, sock.loggedOut], [true, false]);
  const click = await admin.app.inject({ method: 'POST', url: '/click', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ k: admin.client.publicKey, ref: 'ABC23' }) });
  assert.equal(click.statusCode, 404);
  assert.equal(await picker(page).textContent(), 'Loja Teste (desativado)');

  await button(page, 'Reativar').click();
  await button(page, 'Desativar').waitFor();
  assert.equal(await isActive(), true);
  assert.equal(admin.sessions.status(admin.client.id).state, 'conectando');
  admin.sessions.pause(admin.client.id);
  await inPlace(page);
});

test('NAD-02 AC14: sem o worker a tela mostra a falha de gravação e o estado gravado', async () => {
  const { page } = await admin.window();
  await open(admin, page, system());
  await admin.stopWorker();
  try {
    await button(page, 'Desativar').click();
    await page.getByRole('alert').filter({ hasText: NETWORK_ERROR }).waitFor();
    await button(page, 'Reativar').waitFor();
    assert.equal(await isActive(), false);
    await inPlace(page);
  } finally {
    await admin.startWorker();
  }
});

test('NAD-02 AC18: enquanto a gravação não volta, o mesmo botão não envia de novo', async () => {
  const { page } = await admin.window();
  await open(admin, page, system());
  const held = await hold(page, '**/admin/api/lojas/*/desativar');
  await button(page, 'Desativar').click();
  assert.equal(await button(page, 'Desativar').isDisabled(), true);
  await button(page, 'Desativar').click({ force: true });
  await held.release();
  await button(page, 'Reativar').waitFor();
  assert.equal(held.seen.length, 1);
});
