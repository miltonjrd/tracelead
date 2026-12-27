// The admin's sales of a store, in Next (NAD-01, NAD-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { contacts, sales, sessions } from '../../src/db/schema.js';
import { fromLocal, localDate } from '../../src/lib/time.js';
import { address, crossed, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';

let admin: Admin;
let base: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/vendas`;
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(sales);
  await admin.db.delete(contacts);
});

let seq = 0;
async function sale(name: string, valorCentavos = 10_000) {
  const now = Date.now() - ++seq * 1000;
  const phone = `+55119900000${String(seq).padStart(2, '0')}`;
  const [contact] = await admin.db.insert(contacts).values({ clientId: admin.client.id, phone, name, firstMessageAt: now, lastMessageAt: now, statusAt: now, status: 'vendeu', origem: 'site' }).returning();
  const [row] = await admin.db.insert(sales).values({ clientId: admin.client.id, contactId: contact!.id, valorCentavos, soldAt: now, createdAt: now, updatedAt: now }).returning();
  return { id: row!.id, phone };
}
const stored = (id: number) => admin.db.query.sales.findFirst({ where: eq(sales.id, id) });
const card = (page: Page, name: string) => page.locator('form.sale-edit', { hasText: name });
const field = (page: Page, name: string, label: string) => card(page, name).getByLabel(label, { exact: true });
const button = (page: Page, name: string, label: string) => card(page, name).getByRole('button', { name: label });
const notice = (page: Page, text: string) => page.locator('.flash', { hasText: text }).waitFor();
const values = async (page: Page, name: string) => Promise.all(['Valor', 'Data', 'Hora', 'Telefone do contato'].map((l) => field(page, name, l).inputValue()));
async function fill(page: Page, name: string, [valor, data, hora]: [string, string, string]) {
  await field(page, name, 'Valor').fill(valor);
  await field(page, name, 'Data').fill(data);
  await field(page, name, 'Hora').fill(hora);
}

test('NAD-01 AC15 NAD-02 AC1: "Vendas" no menu abre a tela sem recarregar, com o item marcado', async () => {
  await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}`);
  await page.getByRole('link', { name: 'Vendas', exact: true }).click();
  await card(page, 'Ana').waitFor();
  assert.equal(address(page), base);
  assert.equal(await page.title(), 'Vendas · TraceLead');
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Vendas']);
  assert.equal(await page.locator('nav a').count(), 9);
  assert.equal(await page.locator('.badge').count(), 0);
  await inPlace(page);
});

test('NAD-02 AC10: "Salvar" com dados válidos grava e mostra "Venda atualizada.", com a máscara do valor', async () => {
  const a = await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  const today = localDate(Date.now(), admin.client.timezone);
  await field(page, 'Ana', 'Valor').fill('');
  await field(page, 'Ana', 'Valor').pressSequentially('125090');
  assert.equal(await field(page, 'Ana', 'Valor').inputValue(), '1.250,90');
  await field(page, 'Ana', 'Data').fill(today);
  await field(page, 'Ana', 'Hora').fill('00:01');
  await button(page, 'Ana', 'Salvar').click();
  await notice(page, 'Venda atualizada.');
  const row = await stored(a.id);
  assert.deepEqual([row!.valorCentavos, row!.soldAt], [125_090, fromLocal(today, admin.client.timezone, '00:01')]);
  assert.deepEqual(await values(page, 'Ana'), ['1250,90', today, '00:01', a.phone]);
  await inPlace(page);
});

test('NAD-02 AC11: valor, data, hora ou regra inválida mostra a mensagem de hoje, mantém o digitado e não grava', async () => {
  const a = await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  const before = await stored(a.id);
  const today = localDate(Date.now(), admin.client.timezone);
  const refused = async (message: string) => {
    const reply = page.waitForResponse((r) => r.request().method() === 'POST');
    await button(page, 'Ana', 'Salvar').click();
    assert.equal((await reply).status(), 422);
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
  };
  await field(page, 'Ana', 'Valor').fill('0');
  await field(page, 'Ana', 'Telefone do contato').fill(a.phone);
  // The mask empties a zero, which "required" would hold in the browser: it is lifted to reach the server.
  await field(page, 'Ana', 'Valor').evaluate((el) => el.removeAttribute('required'));
  await refused('Valor inválido.');
  assert.equal(await field(page, 'Ana', 'Valor').inputValue(), '');
  await field(page, 'Ana', 'Valor').fill('50,00');
  await field(page, 'Ana', 'Data').evaluate((el) => el.removeAttribute('required'));
  await field(page, 'Ana', 'Data').fill('');
  await refused('Data ou hora inválida.');
  await field(page, 'Ana', 'Data').fill(today);
  await field(page, 'Ana', 'Hora').evaluate((el) => el.removeAttribute('required'));
  await field(page, 'Ana', 'Hora').fill('');
  await refused('Data ou hora inválida.');
  await field(page, 'Ana', 'Hora').fill('00:01');
  await field(page, 'Ana', 'Telefone do contato').fill('+5511000000000');
  await refused('Nenhum contato com o telefone');
  assert.deepEqual(await values(page, 'Ana'), ['50,00', today, '00:01', '+5511000000000']);
  assert.deepEqual(await stored(a.id), before);
  await inPlace(page);
});

test('NAD-02 AC12: "Excluir" pede confirmação, tira a venda da lista e mostra "Venda excluída."', async () => {
  const a = await sale('Ana');
  const b = await sale('Beto');
  const { page } = await admin.window();
  await open(admin, page, base);
  const asked: string[] = [];
  page.once('dialog', (d) => void (asked.push(d.message()), d.dismiss()));
  await button(page, 'Ana', 'Excluir').click();
  await page.waitForTimeout(500);
  assert.deepEqual(asked, ['Excluir esta venda?']);
  assert.ok(await stored(a.id));

  page.once('dialog', (d) => void d.accept());
  await button(page, 'Ana', 'Excluir').click();
  await notice(page, 'Venda excluída.');
  assert.equal(await card(page, 'Ana').count(), 0);
  assert.equal(await stored(a.id), undefined);
  assert.ok(await stored(b.id));

  page.once('dialog', (d) => void d.accept());
  await button(page, 'Beto', 'Excluir').click();
  await page.locator('.empty', { hasText: 'Nenhuma venda nos últimos 60 dias.' }).waitFor();
  await inPlace(page);
});

test('NAD-01 AC15: venda já enviada ao Ads leva o aviso', async () => {
  const a = await sale('Ana');
  await admin.db.update(sales).set({ exportadaEm: Date.now() }).where(eq(sales.id, a.id));
  const { page } = await admin.window();
  await open(admin, page, base);
  assert.match((await card(page, 'Ana').locator('.badge').textContent())!, /^Enviada ao Ads em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.equal(await card(page, 'Ana').locator('p.small').textContent(), 'Alterar aqui não muda o que já está no Google Ads; corrija lá com um ajuste de conversão.');
});

test('NAD-02 AC17 AC18: sem rede mantém o digitado; enquanto grava o mesmo botão não envia de novo', async () => {
  const a = await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  await page.route('**/admin/api/lojas/*/vendas/*', (route) => route.abort());
  await field(page, 'Ana', 'Valor').fill('999,00');
  await button(page, 'Ana', 'Salvar').click();
  await notice(page, NETWORK_ERROR);
  assert.equal(await field(page, 'Ana', 'Valor').inputValue(), '999,00');
  assert.equal((await stored(a.id))!.valorCentavos, 10_000);
  await page.unroute('**/admin/api/lojas/*/vendas/*');

  const held = await hold(page, '**/admin/api/lojas/*/vendas/*');
  await button(page, 'Ana', 'Salvar').click();
  assert.equal(await button(page, 'Ana', 'Salvar').isDisabled(), true);
  await button(page, 'Ana', 'Salvar').click({ force: true });
  await held.release();
  await notice(page, 'Venda atualizada.');
  assert.equal(held.seen.length, 1);
});

test('NAD-02 AC19: salvar com a sessão vencida manda para /login sem gravar', async () => {
  const a = await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await field(page, 'Ana', 'Valor').fill('999,00');
  await button(page, 'Ana', 'Salvar').click();
  await page.waitForURL(`${admin.proxy.url}/login`);
  assert.equal((await stored(a.id))!.valorCentavos, 10_000);
});

test('NAD-01 AC17: vendas de uma loja que não existe respondem 404 com o aviso', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999/vendas`);
  assert.equal(res!.status(), 404);
  await page.locator('h1', { hasText: 'Cliente não encontrado' }).waitFor();
});

test('NAD-02 AC18: enquanto exclui, o mesmo "Excluir" não envia de novo', async () => {
  const a = await sale('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  page.on('dialog', (d) => void d.accept());
  const held = await hold(page, '**/admin/api/lojas/*/vendas/*/excluir');
  await button(page, 'Ana', 'Excluir').click();
  assert.equal(await button(page, 'Ana', 'Excluir').isDisabled(), true);
  await button(page, 'Ana', 'Excluir').click({ force: true });
  await page.waitForTimeout(500);
  await held.release();
  await notice(page, 'Venda excluída.');
  assert.equal(held.seen.length, 1);
  assert.equal(await stored(a.id), undefined);
});

test('NAD-02 AC10: respostas de duas vendas salvas fora de ordem não desfazem o que a outra gravou', async () => {
  const a = await sale('Ana');
  const b = await sale('Beto');
  const { page } = await admin.window();
  await open(admin, page, base);
  const answer = await crossed(page, '**/admin/api/lojas/*/vendas/*');
  await field(page, 'Ana', 'Valor').fill('11,00');
  await button(page, 'Ana', 'Salvar').click();
  await field(page, 'Beto', 'Valor').fill('22,00');
  await button(page, 'Beto', 'Salvar').click();
  await answer();
  assert.deepEqual([(await stored(a.id))!.valorCentavos, (await stored(b.id))!.valorCentavos], [1100, 2200]);
  assert.deepEqual([await field(page, 'Ana', 'Valor').inputValue(), await field(page, 'Beto', 'Valor').inputValue()], ['11,00', '22,00']);
  await inPlace(page);
});
