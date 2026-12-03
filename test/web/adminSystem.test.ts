// The admin's "Sistema" of a store, in Next (NAR-01, NAR-03), with a real worker behind it.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clicks, clients, jobRuns, users } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { loadAuthState } from '../../src/services/whatsappAuthState.js';
import { crossed, hold, inPlace, open, startAdmin, type Admin } from './adminHarness.js';

let admin: Admin;
let base: string;
let backupDir: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}/sistema`;
  backupDir = admin.config.backupDir;
});
after(async () => {
  await admin.stop();
});
beforeEach(async () => {
  await admin.db.delete(jobRuns);
  admin.config.backupDir = backupDir;
  admin.google.fetch = async () => Promise.reject(new Error('sem rede nos testes'));
  await set({
    whatsappMode: 'baileys', conversationMode: 'off', conversationConsentBy: null, conversationConsentAt: null, businessHours: null, alertMinutes: 30,
    googleAdsCustomerId: null, googleAdsDeveloperToken: null, googleAdsClientId: null, googleAdsClientSecret: null, googleAdsRefreshToken: null,
  });
});

const set = (values: Partial<typeof clients.$inferInsert>) => admin.db.update(clients).set(values).where(eq(clients.id, admin.client.id));
const stored = async () => (await admin.db.query.clients.findFirst({ where: eq(clients.id, admin.client.id) }))!;
const section = (page: Page, title: string) => page.locator('main section.card', { has: page.locator('h3', { hasText: title }) });
const ads = (page: Page) => section(page, 'Configuração do Google Ads');
const analysis = (page: Page) => section(page, 'Análise de conversas');
const spend = (page: Page) => section(page, 'Gasto do Google Ads');
const backup = (page: Page) => section(page, 'Backup do banco');
const field = (page: Page, label: string) => ads(page).getByLabel(label);
const mode = (page: Page, value: string) => analysis(page).locator(`input[name="modo"][value="${value}"]`);
const input = (page: Page, name: string) => analysis(page).locator(`input[name="${name}"]`);
const notice = (page: Page, text: string) => page.locator('.flash', { hasText: text }).waitFor();
const saveAnalysis = (page: Page) => analysis(page).getByRole('button', { name: 'Salvar' }).click();
const saveAds = (page: Page) => ads(page).getByRole('button', { name: 'Salvar' }).click();
const statuses = (page: Page, card: ReturnType<typeof section>) => card.locator('tbody .badge').allTextContents();
async function screen() {
  const { page } = await admin.window();
  await open(admin, page, base);
  return page;
}

test('NAR-01 AC18: Sistema aparece no menu de hoje, com "Sistema" marcado e o título', async () => {
  const page = await screen();
  assert.equal(await page.title(), 'Sistema · TraceLead');
  assert.equal(await page.locator('nav.side-nav a').count(), 10);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Sistema']);
});

test('NAR-01 AC19: sem execução, com o registro desligado, os textos e quadros são os de hoje', async () => {
  const page = await screen();
  assert.equal(await spend(page).locator('.empty').textContent(), 'Nunca rodou.');
  assert.equal(await backup(page).locator('.empty').textContent(), 'Nunca rodou.');
  assert.equal(await analysis(page).locator('.empty').textContent(), 'Nunca rodou.');
  assert.equal(await mode(page, 'off').isChecked(), true);
  assert.equal(await mode(page, 'metrics').isChecked(), false);
  for (const d of [1, 2, 3, 4, 5, 6]) {
    assert.deepEqual([await input(page, `inicio_${d}`).inputValue(), await input(page, `fim_${d}`).inputValue(), await input(page, `fechado_${d}`).isChecked()], ['08:00', '18:00', false]);
  }
  assert.equal(await input(page, 'fechado_0').isChecked(), true);
  assert.equal(await input(page, 'prazo').inputValue(), '30');
  const text = (await page.locator('main').textContent())!;
  for (const line of [
    'Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”.',
    'Última mensagem registradanenhuma ainda',
    'Roda todo dia às 4h',
    'Roda todo dia às 6h e relê os últimos 7 dias.',
    'Roda todo dia às 3h.',
    'A loja conecta pelo QR code em /painel/whatsapp.',
  ]) assert.ok(text.includes(line), line);
  assert.equal(await page.locator('pre.code').textContent(), `<script src="http://loja.exemplo/t.js" data-client="${admin.client.publicKey}" async></script>`);
  assert.equal(await spend(page).getByRole('button', { name: 'Sincronizar agora' }).isDisabled(), true);
});

test('NAR-01 AC19: loja em Cloud API mostra o quadro do webhook com o que falta, sem "Desconectar"', async () => {
  await set({ whatsappMode: 'cloud', whatsappPhoneNumberId: null });
  const page = await screen();
  const card = section(page, 'WhatsApp (Cloud API)');
  const text = (await card.textContent())!;
  for (const line of ['URL de callback do webhook', 'http://loja.exemplo/webhook', 'META_VERIFY_TOKEN', 'META_APP_SECRET', 'Phone number ID deste cliente', 'faltando', 'assine o campo messages']) {
    assert.ok(text.includes(line), line);
  }
  assert.equal(await page.getByRole('button', { name: 'Desconectar' }).count(), 0);
  assert.ok((await page.locator('main').textContent())!.includes('Sem alerta de lead sem resposta no modo Cloud API.'));
});

test('NAR-03 AC5: "Salvar" da análise grava com o efeito de hoje e mostra a mensagem, inclusive a de conteúdo apagado', async () => {
  const page = await screen();
  await mode(page, 'content').check();
  await input(page, 'aceite').check();
  await input(page, 'inicio_1').fill('09:30');
  await input(page, 'fechado_6').check();
  await input(page, 'prazo').fill('45');
  await saveAnalysis(page);
  await notice(page, 'Análise de conversas salva. O novo modo vale para as mensagens a partir de agora.');
  let client = await stored();
  assert.deepEqual([client.conversationMode, client.conversationConsentBy, client.alertMinutes], ['content', 'admin', 45]);
  const hours = JSON.parse(client.businessHours!);
  assert.deepEqual([hours[1], hours[6], hours[0]], [{ start: '09:30', end: '18:00' }, null, null]);
  assert.match((await analysis(page).textContent())!, /Guardar conversas autorizado por admin em \d{2}\/\d{2}\/\d{4}/);
  assert.deepEqual([await input(page, 'inicio_1').inputValue(), await input(page, 'fechado_6').isChecked(), await input(page, 'prazo').inputValue()], ['09:30', true, '45']);

  await mode(page, 'metrics').check();
  await input(page, 'apagar').check();
  await saveAnalysis(page);
  await notice(page, 'Análise de conversas salva. O texto e os áudios guardados desta loja foram apagados.');
  client = await stored();
  assert.deepEqual([client.conversationMode, client.conversationConsentBy], ['metrics', null]);
  assert.equal(await input(page, 'aceite').isChecked(), false);
  await inPlace(page);
});

test('NAR-03 AC6: análise recusada mostra a mensagem de hoje, mantém o digitado e não grava', async () => {
  const page = await screen();
  const before = await stored();
  await mode(page, 'metrics').check();
  await input(page, 'inicio_2').fill('18:00');
  await input(page, 'fim_2').fill('08:00');
  await saveAnalysis(page);
  await notice(page, 'O início precisa ser antes do fim');
  assert.deepEqual([await input(page, 'inicio_2').inputValue(), await input(page, 'fim_2').inputValue(), await mode(page, 'metrics').isChecked()], ['18:00', '08:00', true]);

  await input(page, 'inicio_2').fill('08:00');
  await input(page, 'fim_2').fill('18:00');
  await mode(page, 'content').check();
  await saveAnalysis(page);
  await notice(page, 'Marque que a loja autorizou guardar as conversas');
  assert.equal(await mode(page, 'content').isChecked(), true);

  // The browser would hold this one by itself: its limit is lifted to reach the server.
  await input(page, 'prazo').evaluate((el) => el.removeAttribute('min'));
  await input(page, 'prazo').fill('4');
  await mode(page, 'metrics').check();
  await saveAnalysis(page);
  await notice(page, 'O prazo do alerta vai de 5 a 480 minutos.');
  assert.equal(await input(page, 'prazo').inputValue(), '4');
  assert.deepEqual(await stored(), before);
  await inPlace(page);
});

test('NAR-03 AC7: "Salvar" do Google Ads grava, esvazia os campos secretos e mostra a mensagem', async () => {
  const page = await screen();
  await field(page, 'Customer ID').fill('111-222-3333');
  await field(page, 'Developer token').fill('SEGREDO-DEV');
  await field(page, 'OAuth client secret').fill('SEGREDO-CLIENT');
  await field(page, 'Refresh token').fill('SEGREDO-REFRESH');
  await field(page, 'Conversão de lead').fill('Lead Loja');
  await saveAds(page);
  await notice(page, 'Configuração do Google Ads salva.');
  const client = await stored();
  assert.deepEqual([client.googleAdsCustomerId, client.googleAdsRefreshToken, client.conversionNameLead], ['1112223333', 'SEGREDO-REFRESH', 'Lead Loja']);
  for (const label of ['Developer token', 'OAuth client secret', 'Refresh token']) {
    assert.equal(await field(page, label).inputValue(), '', label);
    assert.equal(await field(page, label).getAttribute('placeholder'), 'salvo; deixe em branco para manter');
  }
  assert.equal(await field(page, 'Customer ID').inputValue(), '1112223333');
  await inPlace(page);
});

test('NAR-03 AC8: um segredo salvo não volta ao navegador, nem na primeira pintura', async () => {
  await set({ googleAdsDeveloperToken: 'SEGREDO-DEV', googleAdsClientSecret: 'SEGREDO-CLIENT', googleAdsRefreshToken: 'SEGREDO-REFRESH' });
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}${base}`);
  assert.doesNotMatch(await res!.text(), /SEGREDO/);
  assert.doesNotMatch(await page.content(), /SEGREDO/);
});

test('NAR-03 AC9: "Voltar ao padrão do servidor" remove a configuração própria e mostra a mensagem', async () => {
  await set({ googleAdsCustomerId: '1112223333', googleAdsRefreshToken: 'SEGREDO-REFRESH' });
  const page = await screen();
  await ads(page).getByRole('button', { name: 'Voltar ao padrão do servidor' }).click();
  await notice(page, 'Configuração própria removida; o cliente volta a usar o padrão do servidor.');
  assert.equal((await stored()).googleAdsRefreshToken, null);
  assert.equal(await field(page, 'Refresh token').getAttribute('placeholder'), 'usa o padrão do servidor');
  await inPlace(page);
});

test('NAR-03 AC10: "Desconectar" desconecta a loja, mostra o estado novo e "WhatsApp desconectado.", sem confirmar', async () => {
  const saved = await loadAuthState(admin.db, admin.client.id);
  saved.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await saved.saveCreds();
  await admin.sessions.connect(admin.client.id);
  const sock = admin.fake.last();
  sock.open('5511999990000:3@s.whatsapp.net');
  const page = await screen();
  const card = section(page, 'WhatsApp (Baileys)');
  assert.match((await card.textContent())!, /Conectado \(11\) 99999-0000/);
  let asked = 0;
  page.on('dialog', (d) => void (asked++, d.dismiss()));
  await card.getByRole('button', { name: 'Desconectar' }).click();
  await notice(page, 'WhatsApp desconectado.');
  assert.equal(await card.locator('dd .badge').textContent(), 'Desconectado');
  assert.equal(await card.getByRole('button', { name: 'Desconectar' }).count(), 0);
  assert.deepEqual([asked, sock.loggedOut, admin.sessions.status(admin.client.id).state], [0, true, 'desconectado']);
  await inPlace(page);
});

test('NAR-01 AC19: WhatsApp conectado que pode ter parado de receber mostra "Confira a conexão." com os motivos', async () => {
  const saved = await loadAuthState(admin.db, admin.client.id);
  saved.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await saved.saveCreds();
  await admin.sessions.connect(admin.client.id);
  admin.fake.last().open('5511999990000:3@s.whatsapp.net');
  // Five clicks in the last day and not one message: the reason of `connectionHealth`.
  await admin.db.insert(clicks).values(Array.from({ length: 5 }, (_, i) => ({ clientId: admin.client.id, ref: `SAU${i}`, createdAt: Date.now() - 60_000 })));
  try {
    const page = await screen();
    const box = section(page, 'WhatsApp (Baileys)').getByRole('alert');
    const text = (await box.textContent())!;
    assert.ok(text.startsWith('Confira a conexão. O WhatsApp aparece como conectado, mas pode ter parado de receber.'), text);
    assert.ok(text.endsWith('Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.'), text);
    assert.deepEqual(await box.locator('li').allTextContents(), ['5 cliques no WhatsApp nas últimas 24 h e nenhuma mensagem recebida.']);
  } finally {
    await admin.db.delete(clicks);
    await admin.sessions.disconnect(admin.client.id);
  }
});

test('NAR-03 AC11: "Fazer backup agora" e "Sincronizar agora" que terminam bem atualizam a tabela e mostram "Concluído."', async () => {
  await set({ googleAdsCustomerId: '1112223333', googleAdsDeveloperToken: 'd', googleAdsClientId: 'c', googleAdsClientSecret: 's', googleAdsRefreshToken: 'r' });
  admin.google.fetch = async (url) => (url.includes('oauth2') ? Response.json({ access_token: 'tok', expires_in: 3600 }) : Response.json([{ results: [] }]));
  const page = await screen();
  await backup(page).getByRole('button', { name: 'Fazer backup agora' }).click();
  await notice(page, 'Concluído. Veja o resultado na tabela.');
  assert.deepEqual(await statuses(page, backup(page)), ['ok']);
  assert.match((await backup(page).locator('tbody').textContent())!, /tracelead-.+\.db \(\d+ KB\)/);
  await spend(page).getByRole('button', { name: 'Sincronizar agora' }).click();
  await spend(page).locator('tbody .badge', { hasText: 'ok' }).waitFor();
  assert.equal(await page.locator('.flash-ok').textContent(), 'Concluído. Veja o resultado na tabela.');
  await inPlace(page);
});

test('NAR-03 AC12: execução que falha atualiza a tabela e mostra "Falhou. Veja o detalhe na tabela."', async () => {
  const page = await screen();
  // A backup folder that is a file.
  const file = join(admin.path, '..', 'nao-e-pasta');
  writeFileSync(file, 'x');
  admin.config.backupDir = file;
  await backup(page).getByRole('button', { name: 'Fazer backup agora' }).click();
  await page.getByRole('alert').filter({ hasText: 'Falhou. Veja o detalhe na tabela.' }).waitFor();
  assert.deepEqual(await statuses(page, backup(page)), ['erro']);
  assert.equal(await page.locator('.flash-ok').count(), 0);
  await inPlace(page);
});

test('NAR-03 AC13: o fim de uma ação mantém o digitado e não salvo nos outros formulários', async () => {
  const page = await screen();
  await field(page, 'Customer ID').fill('999-999-9999');
  await field(page, 'Refresh token').fill('ainda-nao-salvo');
  await input(page, 'prazo').fill('90');
  await mode(page, 'metrics').check();
  await backup(page).getByRole('button', { name: 'Fazer backup agora' }).click();
  await notice(page, 'Concluído.');
  const typed = async () => [await field(page, 'Customer ID').inputValue(), await field(page, 'Refresh token').inputValue()];
  assert.deepEqual(await typed(), ['999-999-9999', 'ainda-nao-salvo']);
  assert.deepEqual([await input(page, 'prazo').inputValue(), await mode(page, 'metrics').isChecked()], ['90', true]);
  await saveAnalysis(page);
  await notice(page, 'Análise de conversas salva.');
  assert.deepEqual(await typed(), ['999-999-9999', 'ainda-nao-salvo']);
  await input(page, 'prazo').fill('120');
  await saveAds(page);
  await notice(page, 'Configuração do Google Ads salva.');
  assert.equal(await input(page, 'prazo').inputValue(), '120');
  assert.equal((await stored()).alertMinutes, 90);
  await inPlace(page);
});

test('NAR-01 AC20: um usuário de loja não vê a conexão de outra loja pelo admin, nem o QR', async () => {
  const other = await createClient(admin.db, { name: 'Outra Loja' });
  await set({ whatsappMode: 'baileys' });
  await admin.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, other.id));
  await admin.sessions.connect(other.id);
  admin.fake.last().qr('QR-DA-OUTRA');
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  const res = await fetch(`${admin.proxy.url}/admin/c/${other.id}/sistema`, { redirect: 'manual', headers: { cookie: `sid=${await createSession(admin.db, lojista!.id)}` } });
  assert.equal(res.status, 303);
  assert.equal(new URL(res.headers.get('location')!, admin.proxy.url).pathname, '/painel');
  assert.doesNotMatch(await res.text(), /<svg|Instalação no site/);
});

test('NAR-01 AC21: Sistema de uma loja que não existe responde 404', async () => {
  const { page } = await admin.window();
  const res = await page.goto(`${admin.proxy.url}/admin/c/999999/sistema`);
  assert.equal(res!.status(), 404);
  assert.equal(await page.getByText('Instalação no site').count(), 0);
});

test('NAR-06 AC1: o que é digitado no Google Ads com o "Salvar" pendente fica, e os secretos enviados esvaziam', async () => {
  const page = await screen();
  const held = await hold(page, '**/admin/api/lojas/*/sistema/google-ads');
  await field(page, 'Customer ID').fill('111-222-3333');
  await field(page, 'Developer token').fill('SEGREDO-DEV');
  await field(page, 'Refresh token').fill('SEGREDO-VELHO');
  await saveAds(page);
  await field(page, 'Conversão de lead').fill('depois do envio');
  await field(page, 'Refresh token').fill('SEGREDO-NOVO');
  await held.release();
  await notice(page, 'Configuração do Google Ads salva.');
  assert.deepEqual(
    [await field(page, 'Customer ID').inputValue(), await field(page, 'Developer token').inputValue(), await field(page, 'Conversão de lead').inputValue(), await field(page, 'Refresh token').inputValue()],
    ['1112223333', '', 'depois do envio', 'SEGREDO-NOVO'],
  );
  assert.deepEqual([(await stored()).googleAdsRefreshToken, (await stored()).conversionNameLead], ['SEGREDO-VELHO', null]);
});

test('NAR-06 AC1: o que é digitado na análise com o "Salvar" pendente fica', async () => {
  const page = await screen();
  const held = await hold(page, '**/admin/api/lojas/*/sistema/conversas');
  await mode(page, 'metrics').check();
  await input(page, 'prazo').fill('45');
  await saveAnalysis(page);
  await input(page, 'prazo').fill('90');
  await input(page, 'inicio_1').fill('10:15');
  await held.release();
  await notice(page, 'Análise de conversas salva.');
  assert.deepEqual([await input(page, 'prazo').inputValue(), await input(page, 'inicio_1').inputValue(), await mode(page, 'metrics').isChecked()], ['90', '10:15', true]);
  assert.equal((await stored()).alertMinutes, 45);
});

test('NAR-03: respostas de duas gravações fora de ordem não desfazem na tela o que a outra salvou', async () => {
  const page = await screen();
  const answer = await crossed(page, '**/admin/api/lojas/*/sistema/**');
  await field(page, 'Conversão de lead').fill('Lead do site');
  await saveAds(page);
  await input(page, 'prazo').fill('45');
  await saveAnalysis(page);
  await answer();
  assert.deepEqual([(await stored()).conversionNameLead, (await stored()).alertMinutes], ['Lead do site', 45]);
  assert.deepEqual([await field(page, 'Conversão de lead').inputValue(), await input(page, 'prazo').inputValue()], ['Lead do site', '45']);
  await inPlace(page);
});
