// "Opções da ficha", in Next (NAR-01, NAR-05).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { conversations, readingNotes, readingOptions, users } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { saveNote } from '../../src/services/readingNotes.js';
import { addLead } from '../alertSeed.js';
import { address, crossed, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

let admin: Admin;
let base: string;
/** The lists as the database was born, put back before each test. */
let seeded: (typeof readingOptions.$inferSelect)[];
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/leituras/opcoes`;
  seeded = await admin.db.select().from(readingOptions);
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(conversations);
  await admin.db.delete(readingOptions);
  await admin.db.insert(readingOptions).values(seeded);
});

const all = () => admin.db.select().from(readingOptions).orderBy(readingOptions.id);
const named = async (name: string) => (await all()).find((o) => o.name === name);
const list = (page: Page, title: string) => page.locator('main section.card', { has: page.locator('h3', { hasText: title }) });
/** The row of an item by the place it has in its list. */
const row = (page: Page, title: string, i: number) => list(page, title).locator('.option-row').nth(i);
const name = (page: Page, title: string, i: number) => row(page, title, i).getByLabel('Nome');
const button = (page: Page, title: string, i: number, label: string) => row(page, title, i).getByRole('button', { name: label });
const newItem = (page: Page, title: string) => list(page, title).getByLabel('Novo item');
const add = (page: Page, title: string) => list(page, title).getByRole('button', { name: 'Adicionar' });
const notice = (page: Page, text: string) => page.locator('.flash', { hasText: text }).waitFor();
async function screen() {
  const { page } = await admin.window();
  await open(admin, page, base);
  return page;
}
/** A note that uses the second reason, which is the second row of its list. */
async function useSecondReason() {
  const lead = await addLead(admin.db, admin.client, [['c', Date.now()]]);
  const reason = (await admin.db.select().from(readingOptions).where(eq(readingOptions.kind, 'motivo')).orderBy(readingOptions.position))[1]!;
  assert.equal((await saveNote(admin.db, admin.client, lead.conversationId, { lossReasonId: reason.id })).ok, true);
  return reason;
}

test('NAR-01 AC18: Opções da ficha mostra o menu de hoje com "Conversas" marcado, as três listas e "← Conversas"', async () => {
  const page = await screen();
  assert.equal(await page.title(), 'Opções da ficha · TraceLead');
  assert.equal(await page.locator('nav.side-nav a').count(), 10);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Conversas']);
  assert.deepEqual(await page.locator('main h3').allTextContents(), ['Motivos de perda', 'Objeções', 'Critérios de atendimento']);
  assert.equal(await page.getByRole('button', { name: 'Adicionar' }).count(), 2, 'critérios não têm adicionar');
  assert.equal(await page.getByRole('button', { name: 'Ocultar' }).count(), 16, 'nem ocultar');
  assert.equal(await page.getByRole('link', { name: '← Conversas' }).getAttribute('href'), `/admin/c/${admin.client.id}/conversas`);
  assert.ok((await page.locator('main').textContent())!.includes('As listas valem para todas as lojas. Ocultar um item o tira das novas fichas e mantém as fichas já feitas.'));
});

test('NAR-02 AC1: o link "Opções da ficha" de Leituras abre a tela sem recarregar', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/leituras`);
  await page.locator('main').getByRole('link', { name: 'Opções da ficha' }).click();
  await page.locator('main h1', { hasText: 'Opções da ficha' }).waitFor();
  assert.equal(address(page), base);
  await inPlace(page);
});

test('NAR-05 AC1: "Adicionar" e "Renomear" gravam sem recarregar e mostram a mensagem', async () => {
  const page = await screen();
  await newItem(page, 'Motivos de perda').fill('Achou longe');
  await add(page, 'Motivos de perda').click();
  await notice(page, 'Item adicionado.');
  assert.equal((await named('Achou longe'))!.kind, 'motivo');
  assert.equal(await newItem(page, 'Motivos de perda').inputValue(), '');
  assert.equal(await list(page, 'Motivos de perda').locator('.option-row').last().getByLabel('Nome').inputValue(), 'Achou longe');
  await name(page, 'Critérios de atendimento', 0).fill('Primeiro contato');
  await button(page, 'Critérios de atendimento', 0, 'Renomear').click();
  await notice(page, 'Item renomeado.');
  assert.equal((await named('Primeiro contato'))!.kind, 'criterio');
  assert.equal(await name(page, 'Critérios de atendimento', 0).inputValue(), 'Primeiro contato');
  await inPlace(page);
});

test('NAR-05 AC2: "Ocultar" num item em uso pede a confirmação de hoje; cancelar não oculta; sem uso não pergunta', async () => {
  const reason = await useSecondReason();
  const page = await screen();
  assert.ok((await row(page, 'Motivos de perda', 1).textContent())!.includes('Em 1 ficha'));
  const asked: string[] = [];
  let accept = false;
  page.on('dialog', (d) => void (asked.push(d.message()), accept ? d.accept() : d.dismiss()));
  await button(page, 'Motivos de perda', 1, 'Ocultar').click();
  await page.waitForTimeout(500);
  assert.deepEqual(asked, ['Este item está em 1 ficha. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele.']);
  assert.equal((await named(reason.name))!.hidden, false);
  accept = true;
  await button(page, 'Motivos de perda', 1, 'Ocultar').click();
  await notice(page, 'Item oculto.');
  assert.equal((await named(reason.name))!.hidden, true);
  assert.equal((await admin.db.select().from(readingNotes))[0]!.lossReasonId, reason.id);
  await button(page, 'Motivos de perda', 0, 'Ocultar').click();
  await row(page, 'Motivos de perda', 0).locator('.badge').waitFor();
  assert.equal(asked.length, 2, 'o item sem uso não pergunta');
});

test('NAR-05 AC3: "Ocultar" e "Mostrar de novo" atualizam a lista e mostram a mensagem de cada um', async () => {
  const page = await screen();
  await button(page, 'Objeções', 0, 'Ocultar').click();
  await notice(page, 'Item oculto. As fichas já feitas continuam com ele.');
  assert.equal(await row(page, 'Objeções', 0).locator('.badge').textContent(), 'Oculto');
  assert.equal(await name(page, 'Objeções', 0).getAttribute('class'), 'muted');
  await button(page, 'Objeções', 0, 'Mostrar de novo').click();
  await notice(page, 'Item de volta nas novas fichas.');
  assert.equal(await row(page, 'Objeções', 0).locator('.badge').count(), 0);
  assert.equal(await button(page, 'Objeções', 0, 'Ocultar').count(), 1);
  assert.deepEqual(await all(), seeded);
  await inPlace(page);
});

test('NAR-05 AC4: ação recusada mostra a mensagem de hoje, mantém o digitado e não grava', async () => {
  const page = await screen();
  const existing = await name(page, 'Objeções', 1).inputValue();
  await newItem(page, 'Objeções').fill(existing.toUpperCase());
  await add(page, 'Objeções').click();
  await page.getByRole('alert').filter({ hasText: 'Já existe um item com esse nome.' }).waitFor();
  assert.equal(await newItem(page, 'Objeções').inputValue(), existing.toUpperCase());
  await name(page, 'Objeções', 0).fill('   ');
  await button(page, 'Objeções', 0, 'Renomear').click();
  await page.getByRole('alert').filter({ hasText: 'Escreva um nome.' }).waitFor();
  assert.equal(await name(page, 'Objeções', 0).inputValue(), '   ');
  assert.deepEqual(await all(), seeded);
  await inPlace(page);
});

test('NAR-05 AC5: o fim de uma ação mantém o digitado e não salvo nos outros campos', async () => {
  const page = await screen();
  await name(page, 'Motivos de perda', 0).fill('rascunho de nome');
  await newItem(page, 'Objeções').fill('rascunho de item');
  await newItem(page, 'Motivos de perda').fill('Achou longe');
  await add(page, 'Motivos de perda').click();
  await notice(page, 'Item adicionado.');
  await button(page, 'Objeções', 0, 'Ocultar').click();
  await notice(page, 'Item oculto.');
  assert.equal(await name(page, 'Motivos de perda', 0).inputValue(), 'rascunho de nome');
  assert.equal(await newItem(page, 'Objeções').inputValue(), 'rascunho de item');
  await inPlace(page);
});

test('NAR-02 AC8: enquanto adiciona, o mesmo botão não envia de novo', async () => {
  const page = await screen();
  const held = await hold(page, '**/admin/api/lojas/*/leituras/opcoes/novo');
  await newItem(page, 'Objeções').fill('Uma vez');
  await add(page, 'Objeções').click();
  assert.equal(await add(page, 'Objeções').isDisabled(), true);
  await newItem(page, 'Objeções').press('Enter');
  await page.waitForTimeout(500);
  await held.release();
  await notice(page, 'Item adicionado.');
  assert.equal(held.seen.length, 1);
});

test('NAR-01 AC20: sem sessão de administrador, a tela e as ações das opções recusam sem gravar', async () => {
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    const res = await fetch(`${admin.proxy.url}${base}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to]);
    assert.doesNotMatch(await res.text(), /Motivos de perda/);
    for (const path of ['novo', `${seeded[0]!.id}/renomear`, `${seeded[0]!.id}/ocultar`]) {
      const write = await fetch(`${admin.proxy.url}/admin/api/lojas/${admin.client.id}/leituras/opcoes/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: admin.proxy.url, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({ kind: 'motivo', name: 'Hack' }),
      });
      assert.equal(write.status, 401, path);
    }
  }
  assert.deepEqual(await all(), seeded);
});

test('NAR-01 AC21: Opções de uma loja que não existe respondem 404', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/9999/leituras/opcoes`);
  assert.equal(res!.status(), 404);
  assert.equal(await page.getByText('Motivos de perda').count(), 0);
});

test('NAR-06 AC1: o que é digitado num campo com a própria gravação pendente fica', async () => {
  const page = await screen();
  const held = await hold(page, '**/admin/api/lojas/*/leituras/opcoes/**');
  await newItem(page, 'Objeções').fill('Primeiro');
  await add(page, 'Objeções').click();
  await newItem(page, 'Objeções').fill('Segundo');
  await name(page, 'Objeções', 0).fill('Nome enviado');
  await button(page, 'Objeções', 0, 'Renomear').click();
  await name(page, 'Objeções', 0).fill('Nome digitado depois');
  await held.release();
  await notice(page, 'Item');
  await list(page, 'Objeções').locator('.option-row').nth(7).waitFor();
  await page.waitForLoadState('networkidle');
  assert.deepEqual([await newItem(page, 'Objeções').inputValue(), await name(page, 'Objeções', 0).inputValue()], ['Segundo', 'Nome digitado depois']);
  assert.ok((await named('Primeiro')) && (await named('Nome enviado')));
});

test('NAR-06 AC1: respostas de duas gravações fora de ordem não escondem o que a outra gravou', async () => {
  const page = await screen();
  const answer = await crossed(page, '**/admin/api/lojas/*/leituras/opcoes/**');
  const renamed = await name(page, 'Objeções', 0).inputValue();
  await name(page, 'Objeções', 0).fill('Nome enviado');
  await button(page, 'Objeções', 0, 'Renomear').click();
  await newItem(page, 'Objeções').fill('Primeiro');
  await add(page, 'Objeções').click();
  await answer();
  assert.ok((await named('Nome enviado')) && (await named('Primeiro')) && !(await named(renamed)));
  assert.equal(await list(page, 'Objeções').locator('.option-row').count(), 8);
  assert.equal(await name(page, 'Objeções', 7).inputValue(), 'Primeiro');
  assert.equal(await name(page, 'Objeções', 0).inputValue(), 'Nome enviado');
  await inPlace(page);
});
