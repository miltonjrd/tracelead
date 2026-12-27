// "Novo cliente" and the created store, in Next (NAD-02).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, sessions, users } from '../../src/db/schema.js';
import { login } from '../helpers.js';
import { address, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';
import { choose, chosen } from './select.js';

const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';

let admin: Admin;
before(async () => {
  admin = await startAdmin();
});
after(async () => {
  await admin.stop();
});

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const create = (page: Page) => page.getByRole('button', { name: 'Criar cliente' });
const stores = () => admin.db.select().from(clients);
const typed = async (page: Page) => [
  await field(page, 'Nome').inputValue(),
  await field(page, 'Fuso horário').inputValue(),
  await field(page, 'ID da conta no Google Ads (opcional)').inputValue(),
  await chosen(page.locator('[data-select="whatsappMode"]')),
  await field(page, 'Usuário de login (opcional)').inputValue(),
];
async function fill(page: Page, name: string, username = '', timezone = 'America/Sao_Paulo') {
  await field(page, 'Nome').fill(name);
  await field(page, 'Fuso horário').fill(timezone);
  await field(page, 'Usuário de login (opcional)').fill(username);
}

const home = () => `/admin/c/${admin.client.id}`;
const newStore = async (page: import('playwright').Page) => {
  await page.locator('[data-select="cliente"]').click();
  await page.getByRole('option', { name: '+ Novo cliente', exact: true }).click();
};

test('NAD-02 AC1 AC4: "Novo cliente", "Cancelar", voltar e avançar trocam a tela sem recarregar', async () => {
  const { page } = await admin.window();
  await open(admin, page, home());
  await newStore(page);
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  assert.equal(address(page), '/admin/novo');
  assert.equal(await page.title(), 'Novo cliente · TraceLead');
  assert.equal(await page.locator('nav').count(), 0);
  assert.deepEqual(await typed(page), ['', 'America/Sao_Paulo', '', 'baileys', '']);
  await page.goBack();
  await page.locator('h1', { hasText: /^Semana de / }).waitFor();
  assert.equal(address(page), home());
  await page.goForward();
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  await inPlace(page);
  await page.getByRole('link', { name: 'Cancelar' }).click();
  await page.locator('h1', { hasText: /^Semana de / }).waitFor();
  assert.equal(address(page), home());
});

test('NAD-02 AC15: criar com usuário mostra a senha uma única vez, em resposta sem cache', async () => {
  const { page } = await admin.window();
  await open(admin, page, home());
  await newStore(page);
  await fill(page, 'Padaria', 'Padaria');
  await field(page, 'ID da conta no Google Ads (opcional)').fill('111-222-3333');
  await choose(page.locator('[data-select="whatsappMode"]'), 'cloud');
  const answer = page.waitForResponse((r) => r.request().method() === 'POST');
  await create(page).click();
  assert.equal((await answer).headers()['cache-control'], 'no-store');
  await page.locator('h1', { hasText: 'Cliente criado: Padaria' }).waitFor();
  assert.equal(await page.title(), 'Cliente criado · TraceLead');
  const [created] = await admin.db.select().from(clients).where(eq(clients.name, 'Padaria'));
  assert.deepEqual([created!.whatsappMode, created!.googleAdsCustomerId], ['cloud', '1112223333']);
  assert.equal(await page.locator('pre.code').textContent(), `<script src="http://loja.exemplo/t.js" data-client="${created!.publicKey}" async></script>`);
  assert.equal(await page.locator('dl.facts dd').first().textContent(), 'padaria');
  const password = (await page.locator('dl.facts code').textContent())!;
  assert.ok(await login(admin.app, 'padaria', password));
  assert.ok((await page.content()).includes('Anote agora: a senha não será mostrada de novo.'));
  assert.equal(await page.getByRole('link', { name: 'Abrir o cliente' }).getAttribute('href'), `/admin/c/${created!.id}`);
  await inPlace(page);

  await page.goBack();
  await page.locator('h1', { hasText: /^Semana de / }).waitFor();
  await page.goForward();
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  assert.ok(!(await page.content()).includes(password));
  await page.reload();
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  assert.ok(!(await page.content()).includes(password));
});

test('NAD-02 AC15: recarregar a tela do cliente criado volta ao formulário; sem usuário não há login', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin/novo');
  await fill(page, 'Com Acesso', 'acesso');
  await create(page).click();
  const password = (await page.locator('dl.facts code').textContent())!;
  await page.reload();
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  assert.ok(!(await page.content()).includes(password));
  await fill(page, 'Sem Acesso');
  await create(page).click();
  await page.locator('h1', { hasText: 'Cliente criado: Sem Acesso' }).waitFor();
  assert.equal(await page.locator('dl.facts').count(), 0);
});

test('NAD-02 AC15: sair da página esquece a senha provisória, mesmo que o navegador a guarde para voltar', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin/novo');
  await fill(page, 'De Saída', 'saida');
  await create(page).click();
  const password = (await page.locator('dl.facts code').textContent())!;
  // What a browser fires when it leaves a document it keeps: the same page may be shown again as it was.
  await page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))");
  await page.locator('h1', { hasText: 'Novo cliente' }).waitFor();
  assert.ok(!(await page.content()).includes(password));
});

test('NAD-02 AC16: recusa mostra a mensagem de hoje, mantém o digitado e não cria nada', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin/novo');
  const before = await stores();
  const beforeUsers = (await admin.db.select().from(users)).length;
  for (const [name, username, timezone, message] of [
    ['   ', '', 'America/Sao_Paulo', 'Informe o nome do cliente.'],
    ['Outra', 'loja', 'America/Sao_Paulo', 'Esse usuário já existe.'],
    ['Outra', '', 'Marte/Olimpo', 'Fuso horário inválido: Marte/Olimpo'],
  ] as const) {
    await fill(page, name, username, timezone);
    await field(page, 'ID da conta no Google Ads (opcional)').fill('999');
    await choose(page.locator('[data-select="whatsappMode"]'), 'cloud');
    await create(page).click();
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
    assert.deepEqual(await typed(page), [name, timezone, '999', 'cloud', username]);
  }
  assert.deepEqual(await stores(), before);
  assert.equal((await admin.db.select().from(users)).length, beforeUsers);
  await inPlace(page);
});

test('NAD-02 AC17 AC18: sem rede o formulário fica como está; enquanto grava o botão não envia de novo', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin/novo');
  const before = (await stores()).length;
  await fill(page, 'Demorada');
  await page.route('**/admin/api/lojas', (route) => route.abort());
  await create(page).click();
  await page.getByRole('alert').filter({ hasText: NETWORK_ERROR }).waitFor();
  assert.equal((await typed(page))[0], 'Demorada');
  assert.equal(await create(page).isEnabled(), true);
  await page.unroute('**/admin/api/lojas');

  const held = await hold(page, '**/admin/api/lojas');
  await create(page).click();
  assert.equal(await create(page).isDisabled(), true);
  await create(page).click({ force: true });
  await field(page, 'Nome').press('Enter');
  await held.release();
  await page.locator('h1', { hasText: 'Cliente criado: Demorada' }).waitFor();
  assert.equal(held.seen.length, 1);
  assert.equal((await stores()).length, before + 1);
});

test('NAD-02 AC19: criar com a sessão vencida manda para /login sem criar', async () => {
  const { page } = await admin.window();
  await open(admin, page, '/admin/novo');
  const before = (await stores()).length;
  await fill(page, 'Intrusa');
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await create(page).click();
  await page.waitForURL(`${admin.proxy.url}/login`);
  assert.equal((await stores()).length, before);
});
