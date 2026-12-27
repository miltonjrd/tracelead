// The admin's "Sem resposta" page, in Next (NAD-01, NAD-02; ALRT C43-C48).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq, ne } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, contacts, conversations, sessions } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { address, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

const STALE = 'WhatsApp desconectado: a lista pode estar desatualizada.';

let admin: Admin;
let a: Awaited<ReturnType<typeof alertStore>>;
before(async () => {
  admin = await startAdmin();
  a = await alertStore(admin.db, admin.client);
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(contacts);
  await admin.db.delete(clients).where(ne(clients.id, a.id));
});

const lead = (store: typeof a, name: string, minutes: number) => addLead(admin.db, store, [['c', Date.now() - minutes * MIN]], { name });
const groups = (page: Page) =>
  page.locator('#sem-resposta section').evaluateAll((all) => all.map((s) => [s.querySelector('h2')!.firstChild!.textContent!.trim(), [...s.querySelectorAll('li strong')].map((n) => n.textContent)]));
const badge = (page: Page) => page.locator('#alert-count');

test('NAD-01 AC15: o menu tem "Sem resposta" marcado, com o total, e os grupos vêm por loja', async () => {
  const b = await alertStore(admin.db, await createClient(admin.db, { name: 'Loja B' }));
  await lead(a, 'Nova A', 40);
  await lead(a, 'Antiga A', 90);
  await lead(b, 'Marina B', 90);
  const { page } = await admin.window();
  await open(admin, page, '/admin/sem-resposta');
  assert.equal(await page.title(), 'Sem resposta · TraceLead');
  assert.deepEqual(await page.locator('nav a').evaluateAll((all) => all.map((x) => [x.getAttribute('href'), x.firstChild!.textContent, x.getAttribute('aria-current')])), [
    ['/admin/sem-resposta', 'Sem resposta', 'page'],
  ]);
  assert.equal(await badge(page).textContent(), '3');
  assert.deepEqual(await groups(page), [['Loja B', ['Marina B']], ['Loja Teste', ['Antiga A', 'Nova A']]]);
  const antiga = page.locator('#sem-resposta li', { hasText: 'Antiga A' });
  assert.match((await antiga.locator('> span').textContent())!, /^Antiga A \(11\) [\d-]+ espera há 1 h 30 min$/);
  assert.equal(await page.getByRole('link', { name: 'Abrir no WhatsApp' }).count(), 0);
  assert.equal(await page.locator('main button, [data-alert-controls], [data-alert-enable], [data-alert-gesture]').count(), 0);
  const chat = antiga.getByRole('link', { name: 'Abrir conversa' });
  const href = (await chat.getAttribute('href'))!;
  assert.match(href, new RegExp(`^/admin/c/${a.id}/conversas/\\d+$`));
  await chat.click();
  await page.locator('main h1', { hasText: 'Antiga A' }).waitFor();
  assert.equal(address(page), href);
  await inPlace(page);
});

test('NAD-01 AC15: loja desconectada leva o aviso, e as lojas sem alerta vêm com o motivo e o link de "Sistema"', async () => {
  const b = await alertStore(admin.db, await createClient(admin.db, { name: 'Loja B' }));
  const off = await alertStore(admin.db, await createClient(admin.db, { name: 'Loja Desligada' }), { conversationMode: 'off' });
  await alertStore(admin.db, await createClient(admin.db, { name: 'Loja Cloud' }), { whatsappMode: 'cloud' });
  await alertStore(admin.db, await createClient(admin.db, { name: 'Loja Inativa' }), { conversationMode: 'off', active: false });
  await lead(a, 'De A', 60);
  await lead(b, 'De B', 60);
  await admin.sessions.connect(a.id);
  admin.fake.last().open();
  try {
    const { page } = await admin.window();
    await open(admin, page, '/admin/sem-resposta');
    const sections = page.locator('#sem-resposta section');
    assert.equal(await sections.filter({ hasText: 'Loja B' }).locator('.flash-erro').textContent(), STALE);
    assert.equal(await sections.filter({ hasText: 'Loja Teste' }).locator('.flash-erro').count(), 0);
    const without = page.locator('ul.list li');
    assert.deepEqual((await without.allTextContents()).sort(), ['Loja Cloud modo Cloud API', 'Loja Desligada análise de conversas em “Desligado”']);
    assert.equal(await without.filter({ hasText: 'Loja Desligada' }).locator('a').getAttribute('href'), `/admin/c/${off.id}/sistema`);
  } finally {
    admin.sessions.pause(a.id);
  }
});

test('"Sem resposta" aberta de uma loja mostra e conta só os leads dela', async () => {
  const b = await alertStore(admin.db, await createClient(admin.db, { name: 'Loja B' }));
  await lead(a, 'Nova A', 40);
  await lead(b, 'Marina B', 90);
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${b.id}`);
  await badge(page).filter({ hasText: '1' }).waitFor();
  await page.getByRole('link', { name: 'Sem resposta' }).click();
  await page.locator('#sem-resposta li', { hasText: 'Marina B' }).waitFor();
  assert.equal(address(page), `/admin/c/${b.id}/sem-resposta`);
  assert.deepEqual(await groups(page), [['Loja B', ['Marina B']]]);
  assert.equal(await badge(page).textContent(), '1');
  assert.equal(await page.locator('nav a[aria-current="page"]').getAttribute('href'), `/admin/c/${b.id}/sem-resposta`);
  await inPlace(page);
  await page.reload();
  await page.locator('#sem-resposta li', { hasText: 'Marina B' }).waitFor();
  assert.deepEqual(await groups(page), [['Loja B', ['Marina B']]]);
});

test('NAD-02 AC20: a lista e a contagem se atualizam a cada 30 s, sem som nem permissão, sem skeleton', async () => {
  const { page } = await admin.window();
  await page.addInitScript(`window.__sons = 0; window.AudioContext = class { constructor() { window.__sons++; } };
    if (window.Notification) window.Notification.requestPermission = () => { window.__sons++; return Promise.resolve('denied'); };
    localStorage.setItem('tl-alertas', JSON.stringify({ sound: true, notify: true }));`);
  const asked: string[] = [];
  page.on('request', (r) => void (r.url().includes('/sem-resposta') && r.resourceType() === 'fetch' && asked.push(new URL(r.url()).pathname)));
  await page.clock.install();
  await open(admin, page, '/admin/sem-resposta');
  assert.equal(await page.locator('.empty').textContent(), 'Nenhum lead sem resposta acima do prazo.');
  assert.equal(await badge(page).isHidden(), true);
  await lead(a, 'Carla', 90);
  await page.clock.runFor(29_000);
  assert.deepEqual(asked, []);
  await page.clock.runFor(1_500);
  await page.locator('#sem-resposta li', { hasText: 'Carla' }).waitFor();
  await badge(page).filter({ hasText: '1' }).waitFor();
  assert.deepEqual(asked, ['/admin/api/sem-resposta']);
  assert.equal(await page.locator('.skeleton').count(), 0);
  assert.equal(await page.evaluate('window.__sons'), 0);
  await inPlace(page);
});

test('NAD-02 AC1 AC19: o menu leva à página sem recarregar, e a sessão vencida na atualização manda para /login', async () => {
  await lead(a, 'Carla', 90);
  const { page } = await admin.window();
  await page.clock.install();
  await open(admin, page, `/admin/c/${a.id}`);
  await page.getByRole('link', { name: 'Sem resposta' }).click();
  await page.locator('#sem-resposta li', { hasText: 'Carla' }).waitFor();
  assert.equal(address(page), `/admin/c/${a.id}/sem-resposta`);
  await inPlace(page);
  await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
  await page.clock.runFor(30_500);
  await page.waitForURL(`${admin.proxy.url}/login`);
});

test('NAD-02 AC20: a aba vista de novo atualiza a lista e a contagem sem esperar o intervalo', async () => {
  const { page } = await admin.window();
  await page.clock.install();
  const seen = () => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");

  await open(admin, page, '/admin/sem-resposta');
  await page.locator('.empty').waitFor();
  await lead(a, 'Carla', 90);
  await seen();
  await page.locator('#sem-resposta li', { hasText: 'Carla' }).waitFor({ timeout: 5_000 });

  // On a store's screen only the number of the menu is asked.
  await open(admin, page, `/admin/c/${a.id}`);
  await badge(page).filter({ hasText: '1' }).waitFor();
  await lead(a, 'Dora', 90);
  await seen();
  await badge(page).filter({ hasText: '2' }).waitFor({ timeout: 5_000 });
});
