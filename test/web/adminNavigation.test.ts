// The migrated admin screens walked as one: back and forward, actions, no network and an expired session (NAD-02).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { sales, sessions } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { address, hold, inPlace, open, startAdmin, visit, type Admin } from './adminHarness.js';

let admin: Admin;
before(async () => {
  admin = await startAdmin();
  await alertStore(admin.db, admin.client);
  await createClient(admin.db, { name: 'Loja Vizinha' });
  const lead = await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]], { name: 'Carla' });
  const now = Date.now();
  await admin.db.insert(sales).values({ clientId: admin.client.id, contactId: lead.contactId, valorCentavos: 100, soldAt: now, createdAt: now, updatedAt: now });
});
after(async () => {
  await admin.stop();
});

const h1 = (page: Page, text: string | RegExp) => page.locator('main h1', { hasText: text }).waitFor();
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const pick = async (page: Page, name: string) => {
  await page.locator('[data-select="cliente"]').click();
  await page.getByRole('option', { name, exact: true }).click();
};
const marked = (page: Page) => page.locator('nav a[aria-current="page"]').allTextContents();
/** The menu's "Sem resposta" carries the count in its name. */
const waiting = (page: Page) => page.locator('nav a[href$="/sem-resposta"]');

test('NAD-02 AC1 AC4: percorrer as telas, agir, voltar e avançar não dispara nenhum evento load', async () => {
  const base = `/admin/c/${admin.client.id}`;
  const { page } = await admin.window();
  await open(admin, page, `${base}/atendimento`);
  let loads = 0;
  page.on('load', () => loads++);

  /** Each step: the gesture, the address it leaves, the heading and the marked menu item. */
  const steps: [() => Promise<unknown>, string, string | RegExp, string[]][] = [
    [() => link(page, 'Relatório').click(), base, /^Semana de /, ['Relatório']],
    [() => link(page, 'Contatos').click(), `${base}/contatos`, 'Contatos', ['Contatos']],
    [() => link(page, 'Vendas').click(), `${base}/vendas`, 'Vendas (60 dias)', ['Vendas']],
    [() => waiting(page).click(), `${base}/sem-resposta`, 'Sem resposta', ['Sem resposta1']],
    [() => pick(page, '+ Novo cliente'), '/admin/novo', 'Novo cliente', []],
  ];
  const check = async (to: string, title: string | RegExp, menu: string[]) => {
    await h1(page, title);
    assert.equal(address(page), to);
    assert.deepEqual(await marked(page), menu, to);
  };
  for (const [gesture, to, title, menu] of steps) {
    await gesture();
    await check(to, title, menu);
  }
  const visited: [string, string | RegExp, string[]][] = [[`${base}/atendimento`, 'Atendimento', ['Atendimento']], ...steps.map(([, to, title, menu]) => [to, title, menu] as [string, string | RegExp, string[]])];
  for (let i = visited.length - 2; i >= 0; i--) {
    await page.goBack();
    await check(...visited[i]!);
  }
  for (let i = 1; i < visited.length; i++) {
    await page.goForward();
    await check(...visited[i]!);
  }
  await pick(page, 'Loja Teste');
  await link(page, 'Sistema').click();
  await page.getByRole('button', { name: 'Desativar', exact: true }).click();
  await page.getByRole('button', { name: 'Reativar', exact: true }).click();
  await page.getByRole('button', { name: 'Desativar', exact: true }).waitFor();
  await link(page, 'Vendas').click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.locator('.flash', { hasText: 'Venda atualizada.' }).waitFor();

  assert.equal(loads, 0);
  await inPlace(page);
});

test('NAD-02 AC6 AC7: sem rede fica o skeleton sem mensagem; com a rede de volta chega só o último destino', async () => {
  const { page, bctx } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}`);
  await bctx.setOffline(true);
  await link(page, 'Contatos').click();
  await page.locator('.skeleton').waitFor();
  await link(page, 'Vendas').click();
  assert.deepEqual(await marked(page), ['Vendas']);
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator('.flash').count(), 0);
  assert.equal(await page.locator('main h1').textContent(), 'Vendas');
  assert.equal(await page.locator('.skeleton').count(), 1);
  await bctx.setOffline(false);
  await h1(page, 'Vendas (60 dias)');
  assert.equal(address(page), `/admin/c/${admin.client.id}/vendas`);
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator('main h1').textContent(), 'Vendas (60 dias)');
  await inPlace(page);
});

test('NAD-02 AC19: com a sessão vencida, trocar de tela manda para /login', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}`);
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await link(page, 'Contatos').click();
  await page.waitForURL(`${admin.proxy.url}/login`);
});

test('NAD-02 AC7: ir para "Novo cliente", que não lê nada, abandona a leitura pendente', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}`);
  const held = await hold(page, '**/admin/api/lojas/*/vendas');
  await link(page, 'Vendas').click();
  await page.locator('.skeleton').waitFor();
  await visit(page, '/admin/novo');
  await h1(page, 'Novo cliente');
  await held.release();
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator('main h1').textContent(), 'Novo cliente');
  assert.equal(address(page), '/admin/novo');
  assert.equal(held.seen.length, 1);
  await inPlace(page);
});
