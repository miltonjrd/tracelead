// The admin's "Exportações" of a store, in Next (NAR-01, NAR-02, NAR-03). The behaviour every screen of this
// stage shares (skeleton, retry, dropping the older reading, failed write, single send, login) is proven here.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clicks, contacts, exports as exportRows, sales, sessions, users } from '../../src/db/schema.js';
import { resolveConversionNames } from '../../src/services/googleAdsSettings.js';
import { exportFileCsv } from '../../src/services/exports.js';
import { createSession } from '../../src/services/auth.js';
import { address, crossed, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';
const GENERATED = 'Arquivo gerado. Baixe e envie no Google Ads.';

let admin: Admin;
let base: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/exportacoes`;
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(exportRows);
  await admin.db.delete(contacts);
  await admin.db.delete(clicks);
});

let seq = 0;
async function adLead(gclid: string | null = 'g1') {
  const n = ++seq;
  const at = Date.now() - 60_000;
  const [click] = await admin.db.insert(clicks).values({ clientId: admin.client.id, ref: `AB${100 + n}`, gclid, createdAt: at - 60_000 }).returning();
  await admin.db.insert(contacts).values({ clientId: admin.client.id, phone: `+55119900000${String(n).padStart(2, '0')}`, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'anuncio', clickId: click!.id });
}

const h1 = (page: Page, text = 'Exportações para o Google Ads') => page.locator('main h1', { hasText: text }).waitFor();
const box = (page: Page, title: string) => page.locator('main .card', { has: page.locator('h3', { hasText: title }) });
const generate = (page: Page, title = 'Leads') => box(page, title).getByRole('button', { name: 'Gerar arquivo' });
const notice = (page: Page, text: string) => page.locator('.flash', { hasText: text }).waitFor();
const rows = () => admin.db.select().from(exportRows);
const link = (page: Page, name: string) => page.locator('nav.side-nav').getByRole('link', { name, exact: true });

test('NAR-01 AC18: o menu de Exportações tem os itens, a ordem, os destinos, o item marcado e a contagem de hoje', async () => {
  const { page } = await admin.window();
  await open(admin, page, base);
  await h1(page);
  assert.equal(await page.title(), 'Exportações · TraceLead');
  const c = `/admin/c/${admin.client.id}`;
  const items = await page.locator('nav.side-nav a').evaluateAll((links) => links.map((a) => [a.getAttribute('href'), a.firstChild!.textContent!.trim(), a.getAttribute('aria-current')]));
  assert.deepEqual(items, [
    ['/admin?todos=1', 'Clientes', null],
    ['/admin/sem-resposta', 'Sem resposta', null],
    [c, 'Relatório', null],
    [`${c}/atendimento`, 'Atendimento', null],
    [`${c}/conversas`, 'Conversas', null],
    [`${c}/leituras`, 'Leituras', null],
    [`${c}/contatos`, 'Contatos', null],
    [`${c}/vendas`, 'Vendas', null],
    [base, 'Exportações', 'page'],
    [`${c}/sistema`, 'Sistema', null],
  ]);
  assert.equal(await page.locator('#alert-count').isHidden(), true);
});

test('NAR-01 AC19: sem arquivo nem nada pronto, os textos de hoje e o botão desligado; com anúncio sem identificador, o aviso', async () => {
  const { page } = await admin.window();
  await open(admin, page, base);
  await page.locator('.empty', { hasText: 'Nenhum arquivo gerado ainda.' }).waitFor();
  assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['0', '0']);
  assert.equal(await generate(page).isDisabled(), true);
  assert.equal(await generate(page, 'Vendas').isDisabled(), true);
  const text = (await page.locator('main').textContent())!;
  assert.match(text, /Gere o arquivo, baixe e envie em Google Ads → Metas → Conversões → Uploads\. Depois marque como importado\./);
  assert.match(text, /Conversões com gbraid ou wbraid exigem que a ação de conversão no Google Ads esteja com a contagem em “Todas”\./);
  assert.doesNotMatch(text, /sem identificador de clique/);
  await adLead(null);
  await open(admin, page, base);
  assert.match((await page.locator('main').textContent())!, /1 contato\(s\) de anúncio chegaram sem identificador de clique \(gclid, gbraid ou wbraid\)/);
});

test('NAR-03 AC1: "Gerar arquivo" cria o CSV, atualiza contagens e lista e mostra a mensagem, sem recarregar', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['1', '0']);
  await generate(page).click();
  await notice(page, GENERATED);
  assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['0', '0']);
  assert.equal(await generate(page).isDisabled(), true);
  const [row] = await rows();
  assert.deepEqual(await page.locator('main tbody tr td:first-child').allTextContents(), [row!.arquivo]);
  assert.equal(await page.locator('main tbody tr td').nth(5).textContent(), 'Aguardando upload');
  await inPlace(page);
});

test('NAR-03 AC2: sem nada pronto quando o pedido chega, mostra "Não há nada pronto para exportar." sem criar arquivo', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  // It stopped being ready after the screen was read.
  await admin.db.delete(contacts);
  await generate(page).click();
  await notice(page, 'Não há nada pronto para exportar.');
  assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['0', '0']);
  assert.deepEqual(await rows(), []);
  await inPlace(page);
});

test('NAR-03 AC3: o nome do arquivo baixa o mesmo CSV de hoje, com o mesmo nome', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  await generate(page).click();
  await notice(page, GENERATED);
  const [row] = await rows();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: row!.arquivo }).click()]);
  assert.equal(download.suggestedFilename(), row!.arquivo);
  const csv = await exportFileCsv(admin.db, admin.client, row!.arquivo, resolveConversionNames(admin.config, admin.client));
  assert.equal(await readFile((await download.path())!, 'utf8'), csv);
  assert.equal(address(page), base);
  await inPlace(page);
});

test('NAR-03 AC4: "Marcar importado" marca o arquivo e mostra "Arquivo marcado como importado."', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  await generate(page).click();
  await notice(page, GENERATED);
  await page.getByRole('button', { name: 'Marcar importado' }).click();
  await notice(page, 'Arquivo marcado como importado.');
  assert.equal(await page.locator('main tbody tr td').nth(5).textContent(), 'Importado');
  assert.equal(await page.getByRole('button', { name: 'Marcar importado' }).count(), 0);
  assert.deepEqual((await rows()).map((r) => r.status), ['importado']);
  await inPlace(page);
});

test('NAR-02 AC1: o menu entra e sai de Exportações sem recarregar, com endereço e item marcado', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/vendas`);
  await link(page, 'Exportações').click();
  await h1(page);
  assert.equal(address(page), base);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Exportações']);
  await link(page, 'Vendas').click();
  await h1(page, 'Vendas (60 dias)');
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Vendas']);
  await page.goBack();
  await h1(page);
  assert.equal(address(page), base);
  await page.goForward();
  await h1(page, 'Vendas (60 dias)');
  await inPlace(page);
});

test('NAR-02 AC4: enquanto a leitura não chega há um skeleton, e o menu continua usável', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/vendas`);
  const held = await hold(page, '**/admin/api/lojas/*/exportacoes');
  await link(page, 'Exportações').click();
  await page.locator('main .skeleton').waitFor();
  // The skeleton brings the title, known from the address, and nothing read.
  assert.equal(await page.locator('main h1').textContent(), 'Exportações');
  assert.equal(await page.getByRole('button', { name: 'Gerar arquivo' }).count(), 0);
  await link(page, 'Contatos').click();
  await h1(page, 'Contatos');
  await held.release();
});

test('NAR-02 AC5: leitura que falha por rede ou 500 mantém o skeleton e repete a cada 5 segundos até conseguir', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/vendas`);
  const asked: number[] = [];
  await page.route('**/admin/api/lojas/*/exportacoes', (route) => {
    asked.push(performance.now());
    if (asked.length === 1) return route.abort();
    if (asked.length === 2) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    return route.continue();
  });
  await link(page, 'Exportações').click();
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator('main .skeleton').count(), 1);
  assert.equal(await page.locator('.flash').count(), 0);
  await page.locator('main .skeleton').waitFor({ state: 'detached', timeout: 15_000 });
  assert.equal(asked.length, 3);
  for (const gap of [asked[1]! - asked[0]!, asked[2]! - asked[1]!]) assert.ok(gap >= 4_900 && gap < 7_000, `${gap} ms`);
  await inPlace(page);
});

test('NAR-02 AC6: escolher outro destino com a leitura pendente mostra só o último', async () => {
  const { page } = await admin.window();
  await open(admin, page, `/admin/c/${admin.client.id}/vendas`);
  const held = await hold(page, '**/admin/api/lojas/*/exportacoes');
  await link(page, 'Exportações').click();
  await page.locator('main .skeleton').waitFor();
  await link(page, 'Vendas').click();
  await h1(page, 'Vendas (60 dias)');
  await held.release();
  await page.waitForTimeout(500);
  assert.deepEqual(await page.locator('main h1').allTextContents(), ['Vendas (60 dias)']);
  assert.equal(address(page), `/admin/c/${admin.client.id}/vendas`);
});

test('NAR-02 AC7: gravação que falha por rede ou 500 mantém a tela, mostra o texto de rede e não repete', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  for (const fail of ['rede', 'servidor']) {
    let asked = 0;
    await page.route('**/admin/api/lojas/*/exportacoes', (route) => {
      asked++;
      return fail === 'rede' ? route.abort() : route.fulfill({ status: 500, contentType: 'application/json', body: '{"erro":"x"}' });
    });
    await generate(page).click();
    await notice(page, NETWORK_ERROR);
    await page.waitForTimeout(5_500);
    assert.equal(asked, 1, fail);
    assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['1', '0']);
    assert.equal(await generate(page).isDisabled(), false);
    await page.unroute('**/admin/api/lojas/*/exportacoes');
  }
  assert.deepEqual(await rows(), []);
  await inPlace(page);
});

test('NAR-02 AC8: enquanto grava, o mesmo botão não envia de novo', async () => {
  await adLead();
  const { page } = await admin.window();
  await open(admin, page, base);
  const held = await hold(page, '**/admin/api/lojas/*/exportacoes');
  await generate(page).click();
  assert.equal(await generate(page).isDisabled(), true);
  await generate(page).click({ force: true });
  await page.waitForTimeout(500);
  await held.release();
  await notice(page, GENERATED);
  assert.equal(held.seen.length, 1);
  assert.equal((await rows()).length, 1);
});

test('NAR-02 AC9: sessão vencida numa leitura ou numa gravação manda para /login sem gravar', async () => {
  await adLead();
  for (const act of ['gravação', 'leitura']) {
    const { page } = await admin.window();
    await open(admin, page, act === 'leitura' ? `/admin/c/${admin.client.id}/vendas` : base);
    await admin.db.delete(sessions).where(eq(sessions.userId, admin.adminId));
    if (act === 'leitura') await link(page, 'Exportações').click();
    else await generate(page).click();
    await page.waitForURL(`${admin.proxy.url}/login`);
  }
  assert.deepEqual(await rows(), []);
});

test('NAR-01 AC20: sem sessão de administrador, o endereço da tela recusa com o destino de hoje', async () => {
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    const res = await fetch(`${admin.proxy.url}${base}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to]);
    assert.doesNotMatch(await res.text(), /Arquivos gerados/);
  }
});

test('NAR-01 AC21: loja que não existe responde 404 com a lista de clientes', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999/exportacoes`);
  assert.equal(res!.status(), 404);
  await h1(page, 'Clientes');
  assert.equal(await page.getByText('Arquivos gerados').count(), 0);
});

test('NAR-02: respostas de duas gravações fora de ordem não escondem o arquivo que a outra gerou', async () => {
  await adLead();
  await adLead();
  const [contact] = await admin.db.select().from(contacts);
  await admin.db.insert(sales).values({ clientId: admin.client.id, contactId: contact!.id, valorCentavos: 10_000, soldAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now() });
  const { page } = await admin.window();
  await open(admin, page, base);
  const answer = await crossed(page, '**/admin/api/lojas/*/exportacoes');
  await generate(page).click();
  await generate(page, 'Vendas').click();
  await answer();
  // Two files: one with the two leads, one with the sale.
  assert.equal((await rows()).length, 3);
  assert.equal(await page.locator('main tbody tr').count(), 2);
  assert.deepEqual(await page.locator('main .tile-value').allTextContents(), ['0', '0']);
  await inPlace(page);
});
