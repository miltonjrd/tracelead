// The weekly report and the client menu of the admin, in Next (NAD-01, NAD-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq, ne } from 'drizzle-orm';
import type { Page } from 'playwright';
import { adSpend, clients, contacts, conversations, sessions } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { reportView, type ReportDto } from '../../src/services/adminView.js';
import { addDays, localDate, weekStart } from '../../src/lib/time.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { address, hold, inPlace, open, startAdmin, visit, type Admin } from './adminHarness.js';

let admin: Admin;
let base: string;
let week: string;
before(async () => {
  admin = await startAdmin();
  await alertStore(admin.db, admin.client);
  base = `/admin/c/${admin.client.id}`;
  week = weekStart(localDate(Date.now(), admin.client.timezone));
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(contacts);
  await admin.db.delete(adSpend);
  await admin.db.delete(clients).where(ne(clients.id, admin.client.id));
});

const h1 = (page: Page) => page.locator('main h1');
const title = async (semana: string) => (await reportView(admin.db, (await admin.db.select().from(clients).where(eq(clients.id, admin.client.id)))[0]!, semana)).titulo;
const shows = (page: Page, text: string) => page.locator('main h1', { hasText: text }).waitFor();
const marked = (page: Page) => page.locator('nav a[aria-current="page"]').allTextContents();
const badge = (page: Page) => page.locator('#alert-count');

const menu = (page: Page) =>
  page.locator('nav.side-nav').evaluate((nav) => ({
    label: nav.getAttribute('aria-label'),
    items: [...nav.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.firstChild!.textContent!.trim(), a.className, a.getAttribute('aria-current')]),
    count: [nav.querySelector('#alert-count')!.textContent, (nav.querySelector('#alert-count') as HTMLElement).hidden],
  }));

test('NAD-01 AC15: o menu do relatório tem os itens, a ordem, os destinos e a contagem do menu de hoje, com o Relatório marcado', async () => {
  for (const leads of [0, 2]) {
    for (let i = 0; i < leads; i++) await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]], { name: `Lead ${i}` });
    const { page } = await admin.window();
    await open(admin, page, base);
    const mine = await menu(page);
    const today = [
      ['/admin?todos=1', 'Clientes'],
      ['/admin/sem-resposta', 'Sem resposta'],
      ...[['', 'Relatório'], ['/atendimento', 'Atendimento'], ['/conversas', 'Conversas'], ['/leituras', 'Leituras'], ['/contatos', 'Contatos'], ['/vendas', 'Vendas'], ['/exportacoes', 'Exportações'], ['/sistema', 'Sistema']].map(([path, label]) => [`${base}${path}`, label]),
    ];
    const marking = today.map(([href, label]) => [href, label, `side-link${href === base ? ' active' : ''}`, href === base ? 'page' : null]);
    assert.deepEqual(mine, { label: 'Admin', items: marking, count: leads ? ['2', false] : ['', true] });
    assert.equal(mine.items.length, 10);
    assert.deepEqual(mine.count, leads ? ['2', false] : ['', true]);
  }
});

test('NAD-02 AC1: um link entre telas migradas troca a tela, o endereço e o item marcado sem recarregar', async () => {
  await createClient(admin.db, { name: 'Aurora' });
  const { page } = await admin.window();
  await open(admin, page, '/admin?todos=1');
  await page.getByRole('link', { name: 'Loja Teste' }).click();
  await shows(page, await title(week));
  assert.equal(address(page), base);
  assert.equal(await page.title(), 'Relatório · TraceLead');
  assert.deepEqual(await marked(page), ['Relatório']);
  await page.getByRole('link', { name: 'Clientes' }).click();
  await shows(page, 'Clientes');
  assert.equal(address(page), '/admin?todos=1');
  assert.equal(await page.locator('nav').count(), 0);
  await inPlace(page);
});

test('NAD-02 AC2 AC4: "← Anterior", "Próxima →", voltar e avançar mostram a semana sem recarregar, com semana no endereço', async () => {
  await admin.db.insert(adSpend).values({ clientId: admin.client.id, date: addDays(week, -7), campaignId: '7', campaignName: 'Semana passada', costMicros: 12_000_000, clicks: 4, impressions: 9, updatedAt: Date.now() });
  const { page } = await admin.window();
  await open(admin, page, base);
  assert.equal(await page.getByRole('link', { name: 'Próxima →' }).count(), 0);
  assert.equal(await page.locator('.empty').count(), 2);
  await page.getByRole('link', { name: '← Anterior' }).click();
  await shows(page, await title(addDays(week, -7)));
  assert.equal(address(page), `${base}?semana=${addDays(week, -7)}`);
  assert.equal(await page.locator('table td').first().textContent(), 'Semana passada');
  assert.equal(await page.locator('.tile').count(), 6);
  await page.getByRole('link', { name: '← Anterior' }).click();
  await shows(page, await title(addDays(week, -14)));
  await page.getByRole('link', { name: 'Próxima →' }).click();
  await shows(page, await title(addDays(week, -7)));
  assert.equal(address(page), `${base}?semana=${addDays(week, -7)}`);
  await page.goBack();
  await shows(page, await title(addDays(week, -14)));
  await page.goBack();
  await shows(page, await title(addDays(week, -7)));
  await page.goBack();
  await shows(page, await title(week));
  assert.equal(address(page), base);
  await page.goForward();
  await shows(page, await title(addDays(week, -7)));
  await inPlace(page);
});

test('NAD-02 AC5 AC7: o skeleton fica no lugar do conteúdo com o menu usável, e outra escolha abandona a leitura pendente', async () => {
  await createClient(admin.db, { name: 'Aurora' });
  const { page } = await admin.window();
  await open(admin, page, base);
  const held = await hold(page, '**/admin/api/lojas/*/relatorio?**');
  await page.getByRole('link', { name: '← Anterior' }).click();
  await page.locator('.skeleton').waitFor();
  assert.equal(await h1(page).textContent(), 'Relatório');
  assert.equal(await page.getByRole('link', { name: '← Anterior' }).count(), 0);
  assert.deepEqual(await marked(page), ['Relatório']);
  await page.getByRole('link', { name: 'Clientes' }).click();
  await shows(page, 'Clientes');
  await held.release();
  await page.waitForTimeout(500);
  assert.equal(await h1(page).textContent(), 'Clientes');
  assert.equal(address(page), '/admin?todos=1');
  assert.equal(held.seen.length, 1);
  await inPlace(page);
});

test('NAD-01 AC17: a leitura de uma loja que não existe mostra a lista de clientes, sem menu', async () => {
  const { page } = await admin.window();
  await open(admin, page, base);
  await visit(page, '/admin/c/999999');
  await shows(page, 'Clientes');
  assert.equal(await page.title(), 'Não encontrado · TraceLead');
  assert.equal(await page.locator('nav').count(), 0);
});

test('NAD-02 AC19: ler outra semana com a sessão vencida manda para /login', async () => {
  const { page } = await admin.window();
  await open(admin, page, base);
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await page.getByRole('link', { name: '← Anterior' }).click();
  await page.waitForURL(`${admin.proxy.url}/login`);
});

test('NAD-02 AC20: com o menu aberto a contagem se atualiza a cada 30 s, sem som nem permissão', async () => {
  const { page } = await admin.window();
  const asked: string[] = [];
  page.on('request', (r) => void (r.url().endsWith('/admin/sem-resposta/estado') && asked.push(r.url())));
  await page.addInitScript(`window.__sons = 0; window.AudioContext = class { constructor() { window.__sons++; } };
    if (window.Notification) window.Notification.requestPermission = () => { window.__sons++; return Promise.resolve('denied'); };
    localStorage.setItem('tl-alertas', JSON.stringify({ sound: true, notify: true }));`);
  await page.clock.install();
  await open(admin, page, base);
  assert.equal(await badge(page).isHidden(), true);
  await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]]);
  const before = asked.length;
  await page.clock.runFor(29_000);
  assert.equal(asked.length, before);
  await page.clock.runFor(1_500);
  await badge(page).filter({ hasText: '1' }).waitFor();
  assert.equal(asked.length, before + 1);
  assert.equal(await page.evaluate('window.__sons'), 0);
});
