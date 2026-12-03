// The admin's "Atendimento" of a store, in Next (NAR-01, NAR-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, contacts, conversations, users, type ConversationMode } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { addDays, localDate } from '../../src/lib/time.js';
import { addLead, MIN } from '../alertSeed.js';
import { address, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

const DAY = 24 * 60 * MIN;
const PERIOD_ERROR = 'A data inicial vem depois da final. Mostrando os últimos 30 dias.';

let admin: Admin;
let base: string;
let today: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/atendimento`;
  today = localDate(Date.now(), admin.client.timezone);
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(contacts);
  await mode('metrics');
});

const mode = (conversationMode: ConversationMode) => admin.db.update(clients).set({ conversationMode }).where(eq(clients.id, admin.client.id));
/** A conversation started `days` ago and answered after `reply` minutes. */
const conv = (days: number, reply: number | null) => {
  const at = Date.now() - days * DAY;
  return addLead(admin.db, admin.client, reply === null ? [['c', at]] : [['c', at], ['l', at + reply * MIN]]);
};
const tile = (page: Page, label: string) => page.locator('.tile', { has: page.getByText(label, { exact: true }) }).locator('.tile-value');
const shows = (page: Page, total: string) => tile(page, 'Conversas').filter({ hasText: new RegExp(`^${total}$`) }).waitFor();
const active = (page: Page) => page.locator('.segmented a.active').allTextContents();
const dates = async (page: Page) => [await page.getByLabel('De', { exact: true }).inputValue(), await page.getByLabel('Até').inputValue()];
async function screen(query = '') {
  const { page } = await admin.window();
  await open(admin, page, `${base}${query}`);
  return page;
}

test('NAR-01 AC18: Atendimento aparece no menu de hoje, marcado, e abre com os últimos 30 dias e os quadros', async () => {
  await conv(2, 3);
  const lead = await conv(3, 40);
  await admin.db.update(contacts).set({ status: 'vendeu' }).where(eq(contacts.id, lead.contactId));
  await conv(4, null);
  await conv(45, 1);
  const page = await screen();
  assert.equal(await page.title(), 'Atendimento · TraceLead');
  assert.equal(await page.locator('nav.side-nav a').count(), 10);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Atendimento']);
  assert.deepEqual(await dates(page), [addDays(today, -29), today]);
  assert.deepEqual(await active(page), ['30 dias']);
  await shows(page, '3');
  assert.equal(await tile(page, 'Mediana da primeira resposta').textContent(), '22 min');
  assert.equal(await tile(page, 'Sem resposta').textContent(), '1');
  assert.deepEqual(await page.locator('main h2.section-title').allTextContents(), ['Tempo da primeira resposta', 'Paradas e follow-up', 'Resposta e resultado']);
  const headings = await page.locator('main h3.section-title').allTextContents();
  assert.match(headings.join('|'), /Começaram no horário comercial \(\d+\)\|Começaram fora do horário \(\d+\)\|Por origem\|Por campanha/);
  const text = (await page.locator('main').textContent())!;
  for (const line of ['Há mensagens registradas desde', 'Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.', 'O horário comercial é o configurado em Sistema.', 'Paradas há mais de 24 h com a última palavra da loja']) {
    assert.ok(text.includes(line), line);
  }
  assert.deepEqual(await page.locator('main thead').last().locator('th').allTextContents(), ['Campanha', 'Até 5 min', '5 a 30 min', '30 min a 2 h', 'Mais de 2 h', 'Sem resposta']);
});

test('NAR-01 AC19: registro desligado, sem conversa no período e sem contato mostram os textos de hoje', async () => {
  await mode('off');
  let page = await screen();
  await page.locator('.empty', { hasText: 'O registro de conversas está desligado para esta loja. Para ver o atendimento, ligue “Só horários” em Sistema. Só vale para as mensagens a partir daí.' }).waitFor();
  assert.equal(await page.locator('.tile').count(), 0);
  assert.equal(await page.locator('main .empty a').getAttribute('href'), `/admin/c/${admin.client.id}/sistema`);
  await page.locator('main .empty a').click();
  await page.locator('main h1', { hasText: 'Sistema' }).waitFor();
  await inPlace(page);

  await mode('metrics');
  page = await screen();
  await page.locator('.empty', { hasText: 'Nenhuma conversa com mensagem do cliente neste período.' }).waitFor();
  assert.ok((await page.locator('main').textContent())!.includes('Ainda não há mensagens registradas.'));

  const lead = await conv(2, 2);
  await admin.db.delete(contacts).where(eq(contacts.id, lead.contactId));
  page = await screen();
  await page.locator('.empty', { hasText: 'Nenhuma conversa deste período está ligada a um contato.' }).waitFor();
});

test('NAR-02 AC2: atalhos, "Ver", voltar e avançar mostram o período sem recarregar, com ele no endereço', async () => {
  await conv(1, 2);
  await conv(5, 2);
  await conv(12, 2);
  const page = await screen();
  await shows(page, '3');
  await page.getByRole('link', { name: '7 dias' }).click();
  await shows(page, '2');
  assert.equal(address(page), `${base}?atalho=7`);
  assert.deepEqual(await active(page), ['7 dias']);
  await page.getByRole('link', { name: 'Ontem' }).click();
  await page.locator('.segmented a.active', { hasText: 'Ontem' }).waitFor();
  assert.equal(address(page), `${base}?atalho=ontem`);
  assert.deepEqual(await dates(page), [addDays(today, -1), addDays(today, -1)]);

  const [de, ate] = [addDays(today, -14), addDays(today, -10)];
  await page.getByLabel('De', { exact: true }).fill(de);
  await page.getByLabel('Até').fill(ate);
  await page.getByRole('button', { name: 'Ver' }).click();
  await shows(page, '1');
  assert.equal(address(page), `${base}?de=${de}&ate=${ate}`);
  assert.deepEqual(await dates(page), [de, ate]);
  assert.deepEqual(await active(page), []);

  await page.goBack();
  await page.locator('.segmented a.active', { hasText: 'Ontem' }).waitFor();
  await page.goBack();
  await shows(page, '2');
  assert.equal(address(page), `${base}?atalho=7`);
  await page.goForward();
  await page.locator('.segmented a.active', { hasText: 'Ontem' }).waitFor();
  assert.equal(address(page), `${base}?atalho=ontem`);
  await inPlace(page);
});

test('NAR-02 AC3: data inicial depois da final mostra o aviso com os últimos 30 dias', async () => {
  await conv(1, 2);
  const page = await screen();
  await page.getByLabel('De', { exact: true }).fill(today);
  await page.getByLabel('Até').fill(addDays(today, -3));
  await page.getByRole('button', { name: 'Ver' }).click();
  await page.getByRole('alert').filter({ hasText: PERIOD_ERROR }).waitFor();
  assert.deepEqual(await dates(page), [addDays(today, -29), today]);
  assert.deepEqual(await active(page), ['30 dias']);
  await shows(page, '1');
  await inPlace(page);
});

test('NAR-01 AC20: sem sessão de administrador, o endereço de Atendimento recusa com o destino de hoje', async () => {
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    const res = await fetch(`${admin.proxy.url}${base}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to]);
    assert.doesNotMatch(await res.text(), /tile-value/);
  }
});

test('NAR-01 AC21: Atendimento de uma loja que não existe responde 404', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/9999/atendimento`);
  assert.equal(res!.status(), 404);
  assert.equal(await page.locator('.period-form').count(), 0);
});
