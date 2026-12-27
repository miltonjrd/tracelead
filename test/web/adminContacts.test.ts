// The admin's contacts of a store, in Next (NAD-01, NAD-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { contacts, conversationBlocks, conversationMessages, conversations, sessions } from '../../src/db/schema.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { address, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';
import { choose, chosen } from './select.js';

const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';
const IGNORED = 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.';

let admin: Admin;
let base: string;
before(async () => {
  admin = await startAdmin();
  await alertStore(admin.db, admin.client);
  base = `/admin/c/${admin.client.id}/contatos`;
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(conversationBlocks);
  await admin.db.delete(contacts);
});

/** A contact with a recorded conversation and its text. */
async function lead(name: string, over: Partial<typeof contacts.$inferInsert> = {}) {
  const added = await addLead(admin.db, admin.client, [['c', Date.now() - MIN]], { name });
  await admin.db.update(contacts).set({ origem: 'desconhecida', ...over }).where(eq(contacts.id, added.contactId));
  const [message] = await admin.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, added.conversationId));
  admin.content.putText(admin.client.id, message!.id, 'quero o preço');
  return { ...added, messageId: message!.id };
}
const origem = async (id: number) => (await admin.db.select().from(contacts).where(eq(contacts.id, id)))[0]!.origem;
const row = (page: Page, name: string) => page.locator('tbody tr', { hasText: name });
const names = (page: Page) => page.locator('tbody tr td:first-child strong').allTextContents();
const save = (page: Page, name: string) => row(page, name).getByRole('button', { name: 'Salvar' });
const ignore = (page: Page, name: string) => row(page, name).getByRole('button', { name: 'Ignorar contato' });
const notice = (page: Page, text: string) => page.locator('.flash', { hasText: text }).waitFor();
const empty = (page: Page, text: string) => page.locator('.empty', { hasText: text }).waitFor();
const answer = (page: Page, accept: boolean) => {
  const seen: string[] = [];
  page.once('dialog', (d) => {
    seen.push(d.message());
    void (accept ? d.accept() : d.dismiss());
  });
  return seen;
};

test('NAD-02 AC3: "Sem origem", "Todos (60 dias)", voltar e avançar mostram a lista sem recarregar, com filtro no endereço', async () => {
  await lead('Sem Origem');
  await lead('Do Maps', { origem: 'maps' });
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}`);
  await page.getByRole('link', { name: 'Contatos', exact: true }).click();
  await row(page, 'Sem Origem').waitFor();
  assert.deepEqual([address(page), await names(page)], [base, ['Sem Origem']]);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Contatos']);
  assert.equal(await page.title(), 'Contatos · TraceLead');
  await page.getByRole('link', { name: 'Todos (60 dias)' }).click();
  await row(page, 'Do Maps').waitFor();
  assert.equal(address(page), `${base}?filtro=todos`);
  assert.equal(await page.locator('.segmented a.active').textContent(), 'Todos (60 dias)');
  await page.getByRole('link', { name: 'Sem origem' }).click();
  await row(page, 'Do Maps').waitFor({ state: 'detached' });
  await row(page, 'Sem Origem').waitFor();
  assert.equal(address(page), `${base}?filtro=desconhecida`);
  await page.goBack();
  await row(page, 'Do Maps').waitFor();
  await page.goBack();
  await row(page, 'Do Maps').waitFor({ state: 'detached' });
  assert.equal(address(page), base);
  await page.goForward();
  await row(page, 'Do Maps').waitFor();
  await inPlace(page);
});

test('NAD-02 AC5: trocar de filtro mostra o skeleton no lugar do conteúdo, com o menu usável', async () => {
  await lead('Alguém');
  const { page } = await admin.window();
  await open(admin, page, base);
  const held = await hold(page, '**/admin/api/lojas/*/contatos?**');
  await page.getByRole('link', { name: 'Todos (60 dias)' }).click();
  await page.locator('.skeleton').waitFor();
  assert.equal(await page.locator('main table').count(), 0);
  assert.equal(await page.locator('main h1').textContent(), 'Contatos');
  assert.equal(await page.locator('nav a').count(), 9);
  await held.release();
  await row(page, 'Alguém').waitFor();
  assert.equal(await page.locator('.skeleton').count(), 0);
});

test('NAD-02 AC8: "Salvar" grava a origem, relê a lista do filtro atual e mostra "Origem atualizada."', async () => {
  const a = await lead('Ana');
  const b = await lead('Beto', { origem: 'maps' });
  const { page } = await admin.window();
  await open(admin, page, `${base}?filtro=todos`);
  await choose(row(page, 'Beto').getByLabel('Origem'), 'indicacao');
  await save(page, 'Beto').click();
  await notice(page, 'Origem atualizada.');
  assert.equal(await origem(b.contactId), 'indicacao');
  assert.equal(await chosen(row(page, 'Beto').getByLabel('Origem')), 'indicacao');
  assert.deepEqual((await names(page)).sort(), ['Ana', 'Beto']);

  await page.getByRole('link', { name: 'Sem origem' }).click();
  await row(page, 'Beto').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.flash').count(), 0);
  await choose(row(page, 'Ana').getByLabel('Origem'), 'site');
  await save(page, 'Ana').click();
  await empty(page, 'Nenhum contato sem origem nos últimos 60 dias.');
  await notice(page, 'Origem atualizada.');
  assert.equal(await origem(a.contactId), 'site');
  assert.equal(await page.locator('.skeleton').count(), 0);
  await inPlace(page);
});

test('ENC-01 AC05 AC06 NAD-02 AC9: "Ignorar contato" pede confirmação, apaga o registrado e mostra a mensagem', async () => {
  const added = await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, `${base}?filtro=todos`);
  assert.equal(await page.getByRole('button', { name: 'Limpar conversa' }).count(), 0);

  const asked = answer(page, false);
  await ignore(page, 'Ana').click();
  await page.waitForTimeout(500);
  assert.match(asked[0]!, /^Ignorar este contato\?.*Isto não pode ser desfeito\.$/);
  assert.equal(admin.content.getText(added.messageId), 'quero o preço');
  assert.equal((await admin.db.select().from(conversations)).length, 1);

  answer(page, true);
  await ignore(page, 'Ana').click();
  await notice(page, IGNORED);
  assert.equal(admin.content.getText(added.messageId), null);
  assert.deepEqual(await admin.db.select().from(conversations), []);
  assert.deepEqual((await admin.db.select().from(conversationBlocks)).map((b) => b.kind), ['ignorada']);
  assert.equal((await admin.db.select().from(contacts)).length, 1);
  assert.equal(await row(page, 'Ana').count(), 1);
  await inPlace(page);
});

test('NAD-02 AC17: sem rede ou sem o worker a tela fica como estava e mostra a falha de gravação', async () => {
  const added = await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  await page.route('**/admin/api/**/origem', (route) => route.abort());
  await choose(row(page, 'Ana').getByLabel('Origem'), 'maps');
  await save(page, 'Ana').click();
  await notice(page, NETWORK_ERROR);
  assert.equal(await chosen(row(page, 'Ana').getByLabel('Origem')), 'maps');
  assert.equal(await origem(added.contactId), 'desconhecida');

  await admin.stopWorker();
  try {
    answer(page, true);
    const reply = page.waitForResponse((r) => r.url().endsWith('/ignorar'));
    await ignore(page, 'Ana').click();
    assert.equal((await reply).status(), 502);
    await notice(page, NETWORK_ERROR);
    assert.equal(admin.content.getText(added.messageId), 'quero o preço');
    assert.equal((await admin.db.select().from(conversations)).length, 1);
  } finally {
    await admin.startWorker();
  }
  await inPlace(page);
});

test('NAD-02 AC18: enquanto grava, o mesmo "Salvar" não envia de novo', async () => {
  await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, `${base}?filtro=todos`);
  const held = await hold(page, '**/admin/api/**/origem');
  await save(page, 'Ana').click();
  assert.equal(await save(page, 'Ana').isDisabled(), true);
  await save(page, 'Ana').click({ force: true });
  await held.release();
  await notice(page, 'Origem atualizada.');
  assert.equal(held.seen.length, 1);
});

test('NAD-02 AC19: salvar com a sessão vencida manda para /login sem gravar', async () => {
  const added = await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, base);
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await choose(row(page, 'Ana').getByLabel('Origem'), 'maps');
  await save(page, 'Ana').click();
  await page.waitForURL(`${admin.proxy.url}/login`);
  assert.equal(await origem(added.contactId), 'desconhecida');
});

test('NAD-01 AC17: contatos de uma loja que não existe respondem 404 com o aviso', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999/contatos`);
  assert.equal(res!.status(), 404);
  await page.locator('h1', { hasText: 'Cliente não encontrado' }).waitFor();
});

test('NAD-02 AC18: enquanto ignora, o mesmo "Ignorar contato" não envia de novo', async () => {
  await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, `${base}?filtro=todos`);
  page.on('dialog', (d) => void d.accept());
  const held = await hold(page, '**/admin/api/**/ignorar');
  await ignore(page, 'Ana').click();
  assert.equal(await ignore(page, 'Ana').isDisabled(), true);
  await ignore(page, 'Ana').click({ force: true });
  await page.waitForTimeout(500);
  await held.release();
  await notice(page, IGNORED);
  assert.equal(held.seen.length, 1);
});

test('NAD-02 AC9: a recusa 404 de "Ignorar contato" mostra a frase dela, não a falha de rede', async () => {
  const added = await lead('Ana');
  const { page } = await admin.window();
  await open(admin, page, `${base}?filtro=todos`);
  await admin.db.delete(conversations);
  await admin.db.delete(contacts).where(eq(contacts.id, added.contactId));
  answer(page, true);
  const reply = page.waitForResponse((r) => r.url().endsWith('/ignorar'));
  await ignore(page, 'Ana').click();
  assert.equal((await reply).status(), 404);
  await notice(page, 'Contato não encontrado');
  assert.equal(await page.locator('.flash', { hasText: NETWORK_ERROR }).count(), 0);
});
