// "Conversas", in Next: filters, pages and the drawn sample (NAR-01, NAR-02, NAR-04).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, conversationBlocks, contacts, conversations, users } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { saveNote } from '../../src/services/readingNotes.js';
import { addLead, MIN } from '../alertSeed.js';
import { address, hold, inPlace, open, startAdmin, until, type Admin } from './adminHarness.js';
import { choose, chosen } from './select.js';

let admin: Admin;
let base: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/conversas`;
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(conversationBlocks);
  await admin.db.delete(contacts);
  await mode('content');
});

const mode = (conversationMode: 'off' | 'metrics' | 'content') => admin.db.update(clients).set({ conversationMode }).where(eq(clients.id, admin.client.id));
/** A conversation whose last message is `age` minutes old. */
const chat = (name: string, age: number) => addLead(admin.db, admin.client, [['c', Date.now() - age * MIN]], { name });
/** Ana, Bia and Caio, newest first. */
async function three() {
  return [await chat('Ana', 10), await chat('Bia', 20), await chat('Caio', 30)];
}

const names = (page: Page) => page.locator('main tbody td:first-child a').allTextContents();
const shows = (page: Page, text: string) => page.locator('main', { hasText: text }).waitFor();
const rows = (page: Page, expected: string[]) => until(() => names(page), expected);
const sampled = (page: Page) => until(() => search(page).has('amostra'), true);
const draw = (page: Page) => page.getByRole('button', { name: 'Sortear conversas' }).click();
const search = (page: Page) => new URL(page.url()).searchParams;

async function screen(path = base) {
  const { page } = await admin.window();
  await open(admin, page, path);
  return page;
}

test('NAR-01 AC18: Conversas mostra o menu de hoje com "Conversas" marcado, o filtro, a tabela e "Opções da ficha"', async () => {
  const [ana] = await three();
  const page = await screen();
  assert.equal(await page.title(), 'Conversas · TraceLead');
  assert.equal(await page.locator('nav.side-nav a').count(), 9);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Conversas']);
  assert.deepEqual(await page.locator('main thead th').allTextContents(), ['Contato', 'Origem', 'Resultado', 'Ficha', 'Primeiro contato', 'Última mensagem', 'Falou por último']);
  assert.deepEqual(await names(page), ['Ana', 'Bia', 'Caio']);
  assert.equal(await page.locator('main tbody a').first().getAttribute('href'), `${base}/${ana!.conversationId}`);
  await shows(page, '3 conversas, da mais recente para a mais antiga.');
  assert.equal(await page.getByRole('button', { name: 'Limpar conversa' }).count(), 0);
  await page.getByRole('link', { name: 'Opções da ficha' }).click();
  await page.locator('main h1', { hasText: 'Opções da ficha' }).waitFor();
  assert.equal(await page.getByRole('link', { name: '← Conversas' }).getAttribute('href'), base);
  await inPlace(page);
});

test('NAR-02 AC2: a busca, os filtros, "Limpar filtros", "Sortear conversas", voltar e avançar mostram o resultado sem recarregar, com o pedido no endereço', async () => {
  await three();
  const page = await screen();
  await page.getByLabel('Buscar telefone ou nome').fill('Bia');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await rows(page, ['Bia']);
  await choose(page.getByLabel('Origem'), 'anuncio');
  await until(() => search(page).get('origem'), 'anuncio');
  await rows(page, ['Bia']);
  assert.deepEqual([search(page).get('q'), search(page).get('origem'), search(page).has('acao'), search(page).has('amostra')], ['Bia', 'anuncio', false, false]);
  assert.deepEqual([await page.getByLabel('Buscar telefone ou nome').inputValue(), await chosen(page.getByLabel('Origem'))], ['Bia', 'anuncio']);
  await page.getByRole('link', { name: 'Limpar filtros' }).click();
  await rows(page, ['Ana', 'Bia', 'Caio']);
  assert.equal(address(page), base);
  assert.equal(await page.getByLabel('Buscar telefone ou nome').inputValue(), '');
  await page.goBack();
  await rows(page, ['Bia']);
  assert.equal(search(page).get('q'), 'Bia');
  await page.goForward();
  await rows(page, ['Ana', 'Bia', 'Caio']);
  await draw(page);
  await shows(page, '3 conversas sorteadas sem ficha');
  await sampled(page);
  assert.equal(search(page).has('acao'), false);
  await page.goBack();
  await shows(page, 'da mais recente para a mais antiga');
  assert.equal(address(page), base);
  await inPlace(page);
});

test('um filtro vale assim que muda, sem botão "Filtrar", e o campo continua com o foco', async () => {
  await three();
  const page = await screen();
  assert.equal(await page.getByRole('button', { name: 'Filtrar' }).count(), 0);
  const period = page.getByLabel('Período da última mensagem');
  const from = page.getByLabel('De', { exact: true });
  const to = page.getByLabel('até', { exact: true });
  assert.equal(await from.count(), 0);
  await choose(period, '7 dias');
  await until(() => search(page).has('de') && search(page).has('ate'), true);
  await rows(page, ['Ana', 'Bia', 'Caio']);
  await choose(period, 'Hoje');
  await until(() => search(page).get('de') !== null && search(page).get('de') === search(page).get('ate'), true);
  assert.equal(await chosen(period), 'Hoje');
  await choose(period, '7 dias');
  await until(() => search(page).get('de') !== search(page).get('ate'), true);
  // Another filter keeps the period.
  const week = [search(page).get('de'), search(page).get('ate')];
  await choose(page.getByLabel('Origem'), 'anuncio');
  await until(() => search(page).get('origem'), 'anuncio');
  assert.deepEqual([search(page).get('de'), search(page).get('ate'), await chosen(period)], [...week, '7 dias']);
  await choose(period, 'personalizado');
  await from.fill('2000-01-01');
  await until(() => search(page).get('de'), '2000-01-01');
  assert.equal(await from.evaluate((field) => field === document.activeElement), true);
  await to.fill('2000-01-02');
  await rows(page, []);
  assert.equal(await chosen(period), 'personalizado');
  await page.getByRole('link', { name: 'Limpar filtros' }).click();
  await rows(page, ['Ana', 'Bia', 'Caio']);
  assert.deepEqual([await chosen(period), await from.count()], ['', 0]);
  await inPlace(page);
});

test('NAR-02 AC2: a paginação mostra a outra página sem recarregar, com os filtros no endereço', async () => {
  for (let i = 0; i < 101; i++) await chat(`P${String(i).padStart(3, '0')}`, i + 1);
  const page = await screen(`${base}?origem=anuncio`);
  assert.equal(await page.locator('main tbody tr').count(), 100);
  await shows(page, 'Página 1 de 2');
  await page.getByRole('link', { name: 'Próxima →' }).click();
  await rows(page, ['P100']);
  assert.deepEqual([search(page).get('origem'), search(page).get('pagina')], ['anuncio', '2']);
  await page.getByRole('link', { name: '← Anterior' }).click();
  await shows(page, 'Página 1 de 2');
  assert.equal(search(page).get('pagina'), '1');
  await inPlace(page);
});

test('NAR-04 AC11: voltar e recarregar mantêm a mesma amostra, na mesma ordem, com a coluna Ficha atualizada', async () => {
  const all = await three();
  const page = await screen();
  await draw(page);
  await shows(page, '3 conversas sorteadas sem ficha');
  await sampled(page);
  const drawn = await names(page);
  const sample = address(page);
  const first = all[['Ana', 'Bia', 'Caio'].indexOf(drawn[0]!)]!;
  await page.getByRole('link', { name: 'Opções da ficha' }).click();
  await page.locator('main h1', { hasText: 'Opções da ficha' }).waitFor();
  assert.equal((await saveNote(admin.db, admin.client, first.conversationId, { leadQuality: 'bom' })).ok, true);
  await page.goBack();
  await shows(page, 'Lead bom');
  assert.deepEqual([address(page), await names(page)], [sample, drawn]);
  await page.getByRole('link', { name: 'Opções da ficha' }).click();
  await page.getByRole('link', { name: '← Conversas' }).click();
  await shows(page, 'Lead bom');
  assert.deepEqual([address(page), await names(page)], [sample, drawn]);
  await inPlace(page);
  await page.reload();
  await shows(page, 'Lead bom');
  assert.deepEqual([address(page), await names(page)], [sample, drawn]);
  assert.equal(await page.locator('main tbody tr').first().locator('td').nth(3).textContent(), 'Lead bom');
  // The menu shows the list again: the sample belongs to its address.
  await page.locator('nav').getByRole('link', { name: 'Conversas' }).click();
  await shows(page, 'da mais recente para a mais antiga');
  assert.equal(address(page), base);
});

test('NAR-04 AC12: "Sortear conversas" de novo sorteia outra amostra pelo filtro atual', async () => {
  await three();
  const page = await screen();
  await page.getByLabel('Quantas conversas sortear').fill('1');
  await draw(page);
  await shows(page, '1 conversa sorteada sem ficha');
  await page.getByLabel('Buscar telefone ou nome').fill('Caio');
  await draw(page);
  await rows(page, ['Caio']);
  await sampled(page);
  assert.equal(search(page).get('q'), 'Caio');
  await page.getByLabel('Buscar telefone ou nome').fill('Bia');
  await draw(page);
  await rows(page, ['Bia']);
  await inPlace(page);
});

test('NAR-04 AC13: a conversa da amostra que deixou de existir sai da amostra', async () => {
  const all = await three();
  const page = await screen();
  await draw(page);
  await sampled(page);
  const drawn = await names(page);
  await admin.db.delete(conversations).where(eq(conversations.id, all[['Ana', 'Bia', 'Caio'].indexOf(drawn[1]!)]!.conversationId));
  await page.reload();
  await shows(page, '2 conversas sorteadas sem ficha');
  assert.deepEqual(await names(page), [drawn[0], drawn[2]]);
});

test('NAR-01 AC19: loja fora de "Conteúdo", filtro vazio e sorteio vazio mostram os textos de hoje', async () => {
  const page = await screen();
  await shows(page, '0 conversas, da mais recente para a mais antiga.');
  await page.locator('.empty', { hasText: 'Nenhuma conversa com estes filtros.' }).waitFor();
  await draw(page);
  await page.locator('.empty', { hasText: 'Nenhuma conversa sem ficha neste filtro para sortear.' }).waitFor();
  await mode('metrics');
  await open(admin, page, base);
  assert.equal(
    (await page.locator('main .flash-erro').textContent())!,
    'Esta loja não está em “Conteúdo”: as conversas mostram só horários e remetentes. Para ler o texto e ouvir os áudios, ligue “Conteúdo” em Sistema.',
  );
  assert.equal(await page.locator('main .flash-erro a').getAttribute('href'), `/admin/c/${admin.client.id}/sistema`);
});

test('NAR-02 AC4 AC6: enquanto lê há um skeleton com o menu, e outro destino abandona a leitura pendente', async () => {
  await three();
  const page = await screen();
  const held = await hold(page, '**/admin/api/lojas/*/conversas?**');
  await page.getByLabel('Buscar telefone ou nome').fill('Bia');
  await page.getByLabel('Buscar telefone ou nome').press('Enter');
  await page.locator('.skeleton').waitFor();
  assert.equal(await page.locator('nav.side-nav a').count(), 9);
  await page.locator('nav').getByRole('link', { name: 'Leituras' }).click();
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  await held.release();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('main h1').textContent(), 'Leituras');
});

test('clicar no cabeçalho ordena pela coluna, de novo inverte, sem recarregar e com a ordem no endereço', async () => {
  await three();
  const page = await screen();
  const header = page.locator('main thead').getByRole('link', { name: 'Contato', exact: true });
  await header.click();
  await until(() => search(page).get('dir'), 'asc');
  await page.locator('main th[aria-sort="ascending"]').waitFor();
  await header.click();
  await rows(page, ['Caio', 'Bia', 'Ana']);
  assert.deepEqual([search(page).get('ordem'), search(page).get('dir')], ['contato', 'desc']);
  await inPlace(page);
  await page.reload();
  await rows(page, ['Caio', 'Bia', 'Ana']);
});

test('NAR-01 AC20: sem sessão de administrador, a lista de conversas recusa sem dado de loja', async () => {
  await three();
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    const res = await fetch(`${admin.proxy.url}${base}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to]);
    assert.doesNotMatch(await res.text(), /Caio/);
  }
});

test('NAR-01 AC21: Conversas de uma loja que não existe responde 404', async () => {
  await three();
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/9999/conversas`);
  assert.equal(res!.status(), 404);
  assert.equal(await page.getByText('Caio').count(), 0);
});
