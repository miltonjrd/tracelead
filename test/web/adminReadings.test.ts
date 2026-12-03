// The admin's "Leituras" of a store, in Next (NAR-01, NAR-02).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { contacts, conversations, users } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { listOptions, saveNote } from '../../src/services/readingNotes.js';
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
  base = `/admin/c/${admin.client.id}/leituras`;
  today = localDate(Date.now(), admin.client.timezone);
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(contacts);
});

/** A conversation with a reading note saved `days` ago, the second criterion marked as not done. */
async function note(days: number) {
  const lead = await addLead(admin.db, admin.client, [['c', Date.now() - 3 * DAY]], { status: 'nao_comprou' });
  const criteria = await listOptions(admin.db, 'criterio');
  const [reason] = await listOptions(admin.db, 'motivo');
  const saved = await saveNote(admin.db, admin.client, lead.conversationId, { leadQuality: 'bom', lossReasonId: reason!.id, criteria: { [criteria[0]!.id]: 'fez', [criteria[1]!.id]: 'nao_fez' } }, Date.now() - days * DAY);
  assert.equal(saved.ok, true);
}
const tile = (page: Page, label: string) => page.locator('.tile', { has: page.getByText(label, { exact: true }) }).locator('.tile-value');
const shows = (page: Page, total: string) => tile(page, 'Conversas com ficha').filter({ hasText: new RegExp(`^${total}$`) }).waitFor();
const dates = async (page: Page) => [await page.getByLabel('De', { exact: true }).inputValue(), await page.getByLabel('Até').inputValue()];
async function screen(query = '') {
  const { page } = await admin.window();
  await open(admin, page, `${base}${query}`);
  return page;
}

test('NAR-01 AC18: Leituras aparece no menu de hoje, marcado, com os quadros e tabelas do relatório', async () => {
  for (let i = 0; i < 5; i++) await note(1);
  const page = await screen();
  assert.equal(await page.title(), 'Leituras · TraceLead');
  assert.equal(await page.locator('nav.side-nav a').count(), 10);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Leituras']);
  await shows(page, '5');
  assert.deepEqual(await page.locator('main h3.section-title').allTextContents(), ['Motivos de perda', 'Objeções', 'Critérios de atendimento', 'Qualidade do lead e resultado', 'Nota média por tempo da primeira resposta']);
  const [, second] = await listOptions(admin.db, 'criterio');
  assert.equal(await page.locator('tr.highlight td').first().textContent(), `${second!.name} mais “não fez”`);
  const text = (await page.locator('main').textContent())!;
  assert.ok(text.includes(`O critério com mais “não fez” é ${second!.name}: 5 de 5 fichas.`));
  assert.ok(text.includes('Contam as fichas salvas no período.'));
  assert.ok(text.includes('Nenhuma objeção marcada.'));
  assert.doesNotMatch(text, /Poucas fichas/);
});

test('NAR-01 AC19: sem ficha no período e com poucas fichas, os textos e links de hoje', async () => {
  let page = await screen();
  await page.locator('.empty', { hasText: 'Nenhuma ficha salva neste período. Leia uma conversa em Conversas e salve a ficha.' }).waitFor();
  assert.equal(await page.locator('main .empty a').getAttribute('href'), `/admin/c/${admin.client.id}/conversas`);
  assert.ok((await page.locator('main').textContent())!.includes('Edite os motivos, as objeções e os critérios em Opções da ficha.'));
  assert.equal(await page.locator('main').getByRole('link', { name: 'Opções da ficha' }).getAttribute('href'), `${base}/opcoes`);
  assert.equal(await page.locator('.tile').count(), 0);
  await note(1);
  page = await screen();
  await page.locator('.flash', { hasText: 'Poucas fichas neste período (1, menos de 5): os números abaixo são pistas, não conclusões.' }).waitFor();
});

test('NAR-02 AC2: atalhos, "Ver" e voltar mostram o período de Leituras sem recarregar, com ele no endereço', async () => {
  await note(0);
  await note(5);
  await note(20);
  const page = await screen();
  await shows(page, '3');
  await page.getByRole('link', { name: '7 dias' }).click();
  await shows(page, '2');
  assert.equal(address(page), `${base}?atalho=7`);
  const [de, ate] = [addDays(today, -25), addDays(today, -10)];
  await page.getByLabel('De', { exact: true }).fill(de);
  await page.getByLabel('Até').fill(ate);
  await page.getByRole('button', { name: 'Ver' }).click();
  await shows(page, '1');
  assert.equal(address(page), `${base}?de=${de}&ate=${ate}`);
  await page.goBack();
  await shows(page, '2');
  await page.goForward();
  await shows(page, '1');
  assert.deepEqual(await dates(page), [de, ate]);
  await inPlace(page);
});

test('NAR-02 AC3: em Leituras, a data inicial depois da final mostra o aviso com os últimos 30 dias', async () => {
  await note(0);
  const page = await screen(`?de=${today}&ate=${addDays(today, -3)}`);
  await page.getByRole('alert').filter({ hasText: PERIOD_ERROR }).waitFor();
  assert.deepEqual(await dates(page), [addDays(today, -29), today]);
  assert.deepEqual(await page.locator('.segmented a.active').allTextContents(), ['30 dias']);
  await shows(page, '1');
});

test('NAR-01 AC20: sem sessão de administrador, o endereço de Leituras recusa com o destino de hoje', async () => {
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    const res = await fetch(`${admin.proxy.url}${base}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to]);
    assert.doesNotMatch(await res.text(), /period-form/);
  }
});

test('NAR-01 AC21: Leituras de uma loja que não existe responde 404', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/9999/leituras`);
  assert.equal(res!.status(), 404);
  assert.equal(await page.locator('.period-form').count(), 0);
});
