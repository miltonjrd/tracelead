// One conversation and its reading note, in Next (NAR-01, NAR-02, NAR-04).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, readingNotes, sales, users } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { listOptions, saveNote } from '../../src/services/readingNotes.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { address, hold, inPlace, open, startAdmin, until, type Admin } from './adminHarness.js';
import { choose } from './select.js';

const SECRET = 'segredo-da-conversa-4417';
let admin: Admin;
let store: string;
before(async () => {
  admin = await startAdmin();
  store = `/admin/c/${admin.client.id}`;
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

/** Eight seconds of silence in a WAV container: something the browser really plays and seeks. */
function wav(seconds = 8, rate = 8000) {
  const data = rate * seconds;
  const out = Buffer.alloc(44 + data, 128);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + data, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate, 28);
  out.writeUInt16LE(1, 32);
  out.writeUInt16LE(8, 34);
  out.write('data', 36);
  out.writeUInt32LE(data, 40);
  return out;
}

/** A conversation with `texts` stored texts, the first one the secret, and then an audio. */
async function talk(opts: { texts?: number; audio?: boolean; name?: string } = {}) {
  const { texts = 1, audio = false, name = 'Maria' } = opts;
  const start = Date.now() - 400 * MIN;
  const lead = await addLead(admin.db, admin.client, [['c', start]], { name });
  const [first] = await admin.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  const row = (i: number, kind: 'texto' | 'audio') => ({ conversationId: lead.conversationId, clientId: admin.client.id, waId: `${lead.phone}-x${i}`, sender: 'loja' as const, sentAt: start + i * 1000, kind, content: 'guardado' as const, audioSeconds: kind === 'audio' ? 8 : null });
  await admin.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, first!.id));
  admin.content.putText(admin.client.id, first!.id, SECRET);
  for (let i = 1; i < texts; i++) {
    const [m] = await admin.db.insert(conversationMessages).values(row(i, 'texto')).returning();
    admin.content.putText(admin.client.id, m!.id, `mensagem ${i}`);
  }
  let audioId = 0;
  if (audio) {
    const [m] = await admin.db.insert(conversationMessages).values(row(texts, 'audio')).returning();
    audioId = m!.id;
    admin.content.putAudio(admin.client.id, audioId, wav());
  }
  return { ...lead, path: `${store}/conversas/${lead.conversationId}`, messageId: first!.id, audioId };
}

const notes = () => admin.db.select().from(readingNotes);
const notice = (page: Page, text: string) => page.locator('main .flash', { hasText: text }).waitFor();
const obs = (page: Page) => page.getByLabel('Observação');
const lead = (page: Page, label: string) => page.getByRole('group', { name: 'Qualidade do lead' }).getByLabel(label);
const save = (page: Page) => page.getByRole('button', { name: 'Salvar ficha' });
const messages = (page: Page) => page.locator('main ol.thread li');

async function screen(path: string) {
  const { page } = await admin.window();
  await open(admin, page, path);
  return page;
}

/** Answers every confirmation with `accept`, and keeps what was asked. */
function dialogs(page: Page) {
  const seen = { asked: [] as string[], accept: true };
  page.on('dialog', (d) => void (seen.asked.push(d.message()), seen.accept ? d.accept() : d.dismiss()));
  return seen;
}

test('NAR-01 AC18: a conversa mostra o menu de hoje com "Conversas" marcado e a contagem, calado, e a ficha ao lado das mensagens', async () => {
  const c = await talk();
  // Business hours around the clock: with the default ones the count depends on the time the test runs.
  await alertStore(admin.db, admin.client, { conversationMode: 'content' });
  await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]], { name: 'Sem Resposta' });
  for (const path of [`${store}/conversas`, c.path]) {
    const page = await screen(path);
    assert.equal(await page.locator('nav.side-nav a').count(), 9, path);
    assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Conversas'], path);
    const nav = page.locator('nav.side-nav');
    assert.deepEqual([await nav.getAttribute('data-alert-feed'), await nav.getAttribute('data-alert-silent')], [`/admin/sem-resposta/estado?loja=${admin.client.id}`, ''], path);
    // The conversation of `talk` waits too, so there are two.
    await until(() => page.locator('#alert-count').textContent(), '2');
    for (const mark of ['[data-alert-controls]', '[data-alert-enable]', '[data-alert-gesture]']) assert.equal(await page.locator(mark).count(), 0, `${path} ${mark}`);
    assert.equal(await page.getByText('Ativar alertas').count(), 0);
  }
  const page = await screen(c.path);
  assert.equal(await page.title(), 'Conversa · TraceLead');
  assert.deepEqual(await page.locator('main h3').allTextContents(), ['Contato', 'Ficha de leitura', 'Encerrar análise']);
  assert.deepEqual(await page.locator('main legend').allTextContents(), ['Qualidade do lead', 'Objeções', 'Atendimento da loja']);
  for (const label of ['Motivo de perda', 'Bom exemplo', 'Precisa de treinamento', 'Observação']) assert.equal(await page.getByLabel(label).count(), 1, label);
  assert.equal(await obs(page).getAttribute('maxlength'), '2000');
  await page.getByText('Ainda sem ficha. Funciona mesmo sem contato e depois de o conteúdo ser apagado.').waitFor();
  assert.equal(await page.locator('#ficha .badge').count(), 0);
  assert.match((await messages(page).first().textContent())!, new RegExp(`Cliente · .*${SECRET}`));
});

test('NAR-02 AC1: da lista à conversa e de volta por "← Conversas" sem recarregar, com o item marcado', async () => {
  const c = await talk();
  const page = await screen(`${store}/conversas?q=Maria`);
  await page.getByRole('link', { name: 'Maria' }).click();
  await page.locator('main h1', { hasText: 'Maria' }).waitFor();
  assert.equal(address(page), c.path);
  assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), ['Conversas']);
  await page.getByRole('link', { name: '← Conversas' }).click();
  await page.locator('main h1', { hasText: 'Conversas' }).waitFor();
  assert.equal(address(page), `${store}/conversas?q=Maria`);
  await inPlace(page);
});

test('NAR-04 AC11: da conversa sorteada, voltar e "← Conversas" mostram a mesma amostra com a ficha atualizada', async () => {
  for (const name of ['Ana', 'Bia', 'Caio']) await talk({ name });
  const page = await screen(`${store}/conversas`);
  await page.getByRole('button', { name: 'Sortear conversas' }).click();
  await until(() => new URL(page.url()).searchParams.has('amostra'), true);
  const sample = address(page);
  const names = () => page.locator('main tbody td:first-child a').allTextContents();
  const drawn = await names();
  await page.locator('main tbody a').first().click();
  await lead(page, 'Bom').check();
  await save(page).click();
  await notice(page, 'Ficha salva.');
  await page.goBack();
  await page.locator('main tbody', { hasText: 'Lead bom' }).waitFor();
  assert.deepEqual([address(page), await names()], [sample, drawn]);
  await page.locator('main tbody a').first().click();
  await page.getByRole('link', { name: '← Conversas' }).click();
  await page.locator('main tbody', { hasText: 'Lead bom' }).waitFor();
  assert.deepEqual([address(page), await names()], [sample, drawn]);
  await inPlace(page);
});

test('NAR-04 AC1: "Salvar ficha" grava sem recarregar, atualiza a nota e a data e mostra "Ficha salva."', async () => {
  const c = await talk();
  const [motivo] = await listOptions(admin.db, 'motivo');
  const [objecao] = await listOptions(admin.db, 'objecao');
  const [criterio] = await listOptions(admin.db, 'criterio');
  const page = await screen(c.path);
  await lead(page, 'Médio').check();
  await choose(page.getByLabel('Motivo de perda'), String(motivo!.id));
  await page.getByLabel(objecao!.name).check();
  await page.locator('.criterion').first().getByLabel('Parcial').check();
  await page.getByLabel('Bom exemplo').check();
  await obs(page).fill('faltou retomar');
  await save(page).click();
  await notice(page, 'Ficha salva.');
  assert.equal(await page.locator('#ficha .badge').textContent(), 'Nota 1/2');
  assert.match((await page.locator('#ficha').textContent())!, /Salva em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\. Pode editar quando quiser\./);
  const [note] = await notes();
  assert.deepEqual([note!.leadQuality, note!.lossReasonId, note!.goodExample, note!.needsTraining, note!.observation], ['medio', motivo!.id, true, false, 'faltou retomar']);
  const stored = await screen(c.path);
  assert.equal(await stored.locator('.criterion', { hasText: criterio!.name }).first().getByLabel('Parcial').isChecked(), true);
  assert.equal(await stored.getByLabel(objecao!.name).isChecked(), true);
});

test('NAR-04 AC1: a ficha salva antes volta preenchida', async () => {
  const c = await talk();
  assert.equal((await saveNote(admin.db, admin.client, c.conversationId, { leadQuality: 'bom', needsTraining: true, observation: 'anterior' })).ok, true);
  const page = await screen(c.path);
  assert.deepEqual([await lead(page, 'Bom').isChecked(), await page.getByLabel('Precisa de treinamento').isChecked(), await obs(page).inputValue()], [true, true, 'anterior']);
});

test('NAR-04 AC2: a ficha recusada mostra a mensagem de hoje, mantém o preenchido e não grava', async () => {
  const c = await talk();
  const page = await screen(c.path);
  await lead(page, 'Ruim').check();
  await obs(page).evaluate((el) => el.removeAttribute('maxlength'));
  await obs(page).fill('x'.repeat(2001));
  await save(page).click();
  await page.getByRole('alert').filter({ hasText: 'A observação pode ter até 2000 caracteres (tem 2001).' }).waitFor();
  assert.equal(await lead(page, 'Ruim').isChecked(), true);
  assert.equal((await obs(page).inputValue()).length, 2001);
  assert.deepEqual(await notes(), []);
  await inPlace(page);
});

const audio = (page: Page) => page.locator('main audio');
const playing = (page: Page) => audio(page).evaluate((a: HTMLAudioElement) => ({ paused: a.paused, time: a.currentTime }));
const play = (page: Page) => audio(page).evaluate((a: HTMLAudioElement) => a.play());

test('NAR-04 AC3: salvar a ficha com um áudio tocando deixa o áudio continuar', async () => {
  const c = await talk({ audio: true });
  const page = await screen(c.path);
  await play(page);
  await audio(page).evaluate((a) => ((a as HTMLElement).dataset.mesmo = '1'));
  await until(async () => (await playing(page)).time > 0.2, true);
  const before = (await playing(page)).time;
  await lead(page, 'Bom').check();
  await save(page).click();
  await notice(page, 'Ficha salva.');
  await page.waitForTimeout(300);
  const now = await playing(page);
  assert.equal(now.paused, false);
  assert.ok(now.time > before, `${now.time} <= ${before}`);
  assert.equal(await audio(page).getAttribute('data-mesmo'), '1', 'o mesmo player');
});

test('NAR-04 AC4: o player toca o áudio e permite avançar', async () => {
  const c = await talk({ audio: true });
  const page = await screen(c.path);
  assert.deepEqual([await audio(page).getAttribute('src'), await audio(page).getAttribute('preload'), await audio(page).getAttribute('controls')], [`${c.path}/audio/${c.audioId}`, 'none', '']);
  assert.match((await messages(page).last().textContent())!, /8 s/);
  await play(page);
  await until(async () => (await playing(page)).time > 0.2, true);
  await audio(page).evaluate((a: HTMLAudioElement) => (a.currentTime = 5));
  await until(async () => (await playing(page)).time >= 5, true);
});

test('NAR-04 AC5: "↑ Mensagens anteriores" e "↓ Mensagens mais recentes" trocam as mensagens sem recarregar e mantêm a ficha digitada, sem aviso', async () => {
  const c = await talk({ texts: 201 });
  const page = await screen(c.path);
  const seen = dialogs(page);
  assert.equal(await messages(page).count(), 200);
  await obs(page).fill('rascunho');
  await lead(page, 'Bom').check();
  await page.getByRole('link', { name: '↑ Mensagens anteriores' }).click();
  await page.getByText('201 mensagens registradas. Página 2 de 2.').waitFor();
  assert.equal(await messages(page).count(), 1);
  assert.equal(address(page), `${c.path}?pagina=2`);
  assert.deepEqual([await obs(page).inputValue(), await lead(page, 'Bom').isChecked()], ['rascunho', true]);
  await page.getByRole('link', { name: '↓ Mensagens mais recentes' }).click();
  await page.getByText('Página 1 de 2.').waitFor();
  assert.equal(address(page), `${c.path}?pagina=1`);
  await page.goBack();
  await page.getByText('Página 2 de 2.').waitFor();
  assert.deepEqual([await obs(page).inputValue(), seen.asked], ['rascunho', []]);
  await inPlace(page);
});

test('NAR-02 AC4: enquanto a outra página não chega há um skeleton no lugar das mensagens, e a ficha fica', async () => {
  const c = await talk({ texts: 201 });
  const page = await screen(c.path);
  const held = await hold(page, /\/admin\/api\/lojas\/\d+\/conversas\/\d+\?pagina=2/);
  await obs(page).fill('rascunho');
  await page.getByRole('link', { name: '↑ Mensagens anteriores' }).click();
  await page.locator('.skeleton').waitFor();
  assert.equal(await messages(page).count(), 0);
  assert.equal(await obs(page).inputValue(), 'rascunho');
  await held.release();
  await page.getByText('Página 2 de 2.').waitFor();
});

test('NAR-02 AC5: com o worker fora a conversa fica no skeleton e aparece quando ele volta', async () => {
  const c = await talk();
  await admin.stopWorker();
  const { page } = await admin.window();
  try {
    await page.goto(`${admin.proxy.url}${c.path}`);
    await page.locator('.skeleton').waitFor();
    assert.equal(await page.getByText(SECRET).count(), 0);
    assert.equal(await page.locator('nav.side-nav a').count(), 9);
  } finally {
    await admin.startWorker();
  }
  await page.getByText(SECRET).waitFor({ timeout: 15_000 });
});

test('NAR-02 AC7: gravação que falha mantém a tela e o digitado, avisa e não repete sozinha', async () => {
  const c = await talk();
  const page = await screen(c.path);
  let posts = 0;
  await page.route('**/admin/api/lojas/*/conversas/*/ficha', (route) => (posts++, route.abort()));
  await obs(page).fill('rascunho');
  await save(page).click();
  await page.getByRole('alert').filter({ hasText: 'Não deu para salvar. Confira a conexão e toque de novo.' }).waitFor();
  await page.waitForTimeout(6000);
  assert.deepEqual([posts, await obs(page).inputValue(), await notes()], [1, 'rascunho', []]);
});

test('NAR-02 AC8: enquanto salva, "Salvar ficha" não envia de novo', async () => {
  const c = await talk();
  const page = await screen(c.path);
  const held = await hold(page, '**/admin/api/lojas/*/conversas/*/ficha');
  await lead(page, 'Bom').check();
  await save(page).click();
  assert.equal(await save(page).isDisabled(), true);
  await held.release();
  await notice(page, 'Ficha salva.');
  assert.equal(held.seen.length, 1);
});

test('NAR-02 AC9: com a sessão vencida, salvar a ficha manda para /login', async () => {
  const c = await talk();
  const { page, bctx } = await admin.window();
  await open(admin, page, c.path);
  await bctx.clearCookies();
  await save(page).click();
  await page.waitForURL('**/login');
  assert.deepEqual(await notes(), []);
});

test('NAR-04 AC10: cancelar "Limpar conversa" ou "Ignorar contato" não apaga nada', async () => {
  const c = await talk();
  const page = await screen(c.path);
  const seen = dialogs(page);
  seen.accept = false;
  await page.getByRole('button', { name: 'Limpar conversa' }).click();
  await page.getByRole('button', { name: 'Ignorar contato' }).click();
  await page.waitForTimeout(500);
  assert.equal(seen.asked.length, 2);
  assert.match(seen.asked[0]!, /^Limpar esta conversa\?.*não pode ser desfeito/);
  assert.match(seen.asked[1]!, /^Ignorar este contato\?.*não pode ser desfeito/);
  assert.equal(admin.content.getText(c.messageId), SECRET);
  assert.deepEqual([(await admin.db.select().from(conversations)).length, (await admin.db.select().from(conversationBlocks)).length], [1, 0]);
});

test('NAR-04 AC8: "Limpar conversa" confirmada apaga texto e áudios, mantém a ficha digitada e mostra a mensagem', async () => {
  const c = await talk({ audio: true });
  const page = await screen(c.path);
  dialogs(page);
  await obs(page).fill('rascunho');
  await page.getByRole('button', { name: 'Limpar conversa' }).click();
  await notice(page, 'Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.');
  await notice(page, 'Conteúdo apagado. Os horários e os remetentes continuam.');
  assert.equal(await audio(page).count(), 0);
  assert.equal(await page.getByText(SECRET).count(), 0);
  assert.equal(await messages(page).count(), 2, 'horários e remetentes ficam');
  assert.equal(admin.content.getText(c.messageId), null);
  assert.equal(await obs(page).inputValue(), 'rascunho');
  await inPlace(page);
});

test('NAR-04 AC9: "Ignorar contato" confirmado apaga a conversa, vai para Conversas sem perguntar sobre a ficha e mostra a mensagem', async () => {
  const c = await talk();
  const page = await screen(c.path);
  const seen = dialogs(page);
  await obs(page).fill('rascunho');
  await page.getByRole('button', { name: 'Ignorar contato' }).click();
  await notice(page, 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.');
  assert.equal(address(page), `${store}/conversas`);
  assert.equal(await page.locator('main h1').textContent(), 'Conversas');
  assert.equal(seen.asked.length, 1, 'só a confirmação de ignorar');
  assert.deepEqual(await admin.db.select().from(conversations), []);
  await inPlace(page);
});

test('NAR-01 AC19: loja fora de "Conteúdo", conversa apagada e sem contato mostram os textos de hoje', async () => {
  const c = await addLead(admin.db, admin.client, [['c', Date.now() - 60 * MIN]]);
  await admin.db.delete(contacts);
  await admin.db.update(conversationMessages).set({ content: 'apagado' }).where(eq(conversationMessages.conversationId, c.conversationId));
  await mode('metrics');
  const page = await screen(`${store}/conversas/${c.conversationId}`);
  assert.equal(
    await page.locator('main .flash-erro').textContent(),
    'Esta loja não está em “Conteúdo”: só aparecem horários e remetentes. Ligue “Conteúdo” em Sistema para as próximas conversas.',
  );
  assert.equal(await page.locator('main .flash-ok').textContent(), 'Conteúdo apagado. Os horários e os remetentes continuam.');
  await page.getByText('Sem contato: ainda não há contato para este número.').waitFor();
  // Today's text, "mensagen" and all.
  await page.getByText('1 mensagen registrada. Página 1 de 1.').waitFor();
  assert.match((await messages(page).textContent())!, /Conteúdo apagado/);
});

test('NAR-01 AC20: sem sessão de administrador, a conversa e o áudio recusam sem dado de loja', async () => {
  const c = await talk({ audio: true });
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    for (const path of [c.path, `${c.path}/audio/${c.audioId}`]) {
      const res = await fetch(`${admin.proxy.url}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
      assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to], path);
      assert.doesNotMatch(await res.text(), new RegExp(`${SECRET}|RIFF|Maria`), path);
    }
  }
});

test('NAR-01 AC21: conversa que não existe, ou de outra loja, responde 404 sem dado de conversa', async () => {
  const c = await talk();
  const other = await createClient(admin.db, { name: 'Outra' });
  const { page } = await admin.window();
  for (const path of [`${store}/conversas/9999`, `${store}/conversas/abc`, `/admin/c/${other.id}/conversas/${c.conversationId}`, `/admin/c/9999/conversas/${c.conversationId}`]) {
    const res = await page.goto(`${admin.proxy.url}${path}`);
    assert.equal(res!.status(), 404, path);
    assert.doesNotMatch(await res!.text(), new RegExp(`${SECRET}|Maria`), path);
    assert.equal(await page.getByText(SECRET).count(), 0, path);
  }
  // Reached without loading a page, it says so instead of waiting for what will never come.
  await open(admin, page, `${store}/conversas`);
  await admin.db.delete(conversations);
  await page.getByRole('link', { name: 'Maria' }).click();
  await page.locator('main h1', { hasText: 'Conversa não encontrada' }).waitFor();
  await inPlace(page);
});

test('NAR-01 AC23: o texto e o áudio saem só em respostas sem cache e não vão para o log', async () => {
  const c = await talk({ audio: true });
  const page = await screen(`${store}/conversas`);
  const cache: [string, string | undefined][] = [];
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.includes(`/conversas/${c.conversationId}`)) cache.push([path, r.headers()['cache-control']]);
  });
  await page.getByRole('link', { name: 'Maria' }).click();
  await page.getByText(SECRET).waitFor();
  await play(page);
  await until(async () => (await playing(page)).time > 0, true);
  assert.ok(cache.some(([p]) => p.startsWith('/admin/api/')) && cache.some(([p]) => p.includes('/audio/')), JSON.stringify(cache));
  assert.ok(cache.every(([, value]) => value?.includes('no-store')), JSON.stringify(cache));
  const full = await page.goto(`${admin.proxy.url}${c.path}`);
  assert.match(full!.headers()['cache-control']!, /no-store/);
  assert.doesNotMatch(admin.next.logs(), new RegExp(SECRET));
});

const ASK = 'Sair sem salvar a ficha?';

/** Dirties the note of the conversation reached from the list, so that back stays in this page. */
async function typing() {
  const c = await talk();
  const page = await screen(`${store}/conversas`);
  await page.getByRole('link', { name: 'Maria' }).click();
  await obs(page).fill('rascunho');
  await lead(page, 'Bom').check();
  const seen = dialogs(page);
  seen.accept = false;
  return { c, page, seen };
}

async function kept(page: Page, path: string) {
  await page.waitForTimeout(500);
  assert.deepEqual([address(page), await obs(page).inputValue(), await lead(page, 'Bom').isChecked()], [path, 'rascunho', true]);
}

test('NAR-04 AC6: link, menu e voltar com a ficha não salva perguntam; cancelar mantém o endereço e o preenchido', async () => {
  const { c, page, seen } = await typing();
  const leaving = [
    () => page.getByRole('link', { name: '← Conversas' }).click(),
    () => page.locator('nav').getByRole('link', { name: 'Leituras' }).click(),
    async () => {
      await page.locator('header summary').click();
      await page.getByRole('link', { name: 'Trocar senha' }).click();
    },
    () => page.evaluate('history.back()'),
  ];
  for (const [i, leave] of leaving.entries()) {
    await leave();
    await until(() => seen.asked.length, i + 1);
    await kept(page, c.path);
  }
  assert.deepEqual(seen.asked, [ASK, ASK, ASK, ASK]);
  await inPlace(page);
  // Confirmed, it leaves; the history is the one from before the refusals.
  seen.accept = true;
  await page.evaluate('history.back()');
  await page.locator('main h1', { hasText: 'Conversas' }).waitFor();
  assert.equal(address(page), `${store}/conversas`);
  assert.equal(seen.asked.length, 5);
  assert.deepEqual(await notes(), []);
  await inPlace(page);
});

test('NAR-04 AC6: avançar com a ficha não salva pergunta; cancelar mantém o endereço e o preenchido', async () => {
  const c = await talk();
  const page = await screen(`${store}/conversas`);
  await page.getByRole('link', { name: 'Maria' }).click();
  await save(page).waitFor();
  await page.locator('nav').getByRole('link', { name: 'Leituras' }).click();
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  await page.goBack();
  await obs(page).fill('rascunho');
  await lead(page, 'Bom').check();
  const seen = dialogs(page);
  seen.accept = false;
  await page.evaluate('history.forward()');
  await until(() => seen.asked.length, 1);
  await kept(page, c.path);
  seen.accept = true;
  await page.evaluate('history.forward()');
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  assert.deepEqual(seen.asked, [ASK, ASK]);
  await inPlace(page);
});

test('NAR-04 AC6: confirmado, o menu sai uma vez só; sem mudança, ou depois de salvar, não pergunta', async () => {
  const { page, seen } = await typing();
  seen.accept = true;
  await page.locator('nav').getByRole('link', { name: 'Leituras' }).click();
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  assert.deepEqual(seen.asked, [ASK]);
  await page.goBack();
  await save(page).waitFor();
  // Typed and put back as it was: nothing to lose.
  await obs(page).fill('x');
  await obs(page).fill('');
  await page.locator('nav').getByRole('link', { name: 'Leituras' }).click();
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  await page.goBack();
  await obs(page).fill('salvo');
  await save(page).click();
  await notice(page, 'Ficha salva.');
  await page.locator('nav').getByRole('link', { name: 'Leituras' }).click();
  await page.locator('main h1', { hasText: 'Leituras' }).waitFor();
  assert.deepEqual(seen.asked, [ASK]);
});

test('NAR-04 AC7: recarregar ou fechar a aba com a ficha não salva mostra o aviso do navegador', async () => {
  const { c, page } = await typing();
  const kinds: string[] = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => void (kinds.push(d.type()), d.dismiss()));
  await page.evaluate('setTimeout(() => location.reload(), 0)');
  await until(() => kinds.length, 1);
  await kept(page, c.path);
  await page.close({ runBeforeUnload: true });
  await until(() => kinds.length, 2);
  assert.deepEqual(kinds, ['beforeunload', 'beforeunload']);
  assert.equal(page.isClosed(), false);
  await inPlace(page);
});

test('NAR-04 AC1: o que é digitado com o "Salvar ficha" pendente continua não salvo', async () => {
  const c = await talk();
  const page = await screen(c.path);
  const held = await hold(page, '**/admin/api/lojas/*/conversas/*/ficha');
  await obs(page).fill('enviado');
  await save(page).click();
  await obs(page).fill('digitado depois');
  await held.release();
  await notice(page, 'Ficha salva.');
  assert.deepEqual([await obs(page).inputValue(), (await notes())[0]!.observation], ['digitado depois', 'enviado']);
  const seen = dialogs(page);
  seen.accept = false;
  await page.getByRole('link', { name: '← Conversas' }).click();
  await until(() => seen.asked, [ASK]);
  assert.equal(address(page), c.path);
});

test('NAR-04 AC5: salvar a ficha com a outra página de mensagens pendente relê a página e não volta à ficha antiga', async () => {
  const c = await talk({ texts: 201 });
  const page = await screen(c.path);
  // The first answer of page 2 is taken before the note is saved, and delivered after.
  let asked = 0;
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await page.route(/\/admin\/api\/lojas\/\d+\/conversas\/\d+\?pagina=2/, async (route) => {
    if (asked++) return route.continue();
    const old = await route.fetch();
    await gate;
    await route.fulfill({ response: old }).catch(() => {});
  });
  await page.getByRole('link', { name: '↑ Mensagens anteriores' }).click();
  await page.locator('.skeleton').waitFor();
  await obs(page).fill('salvo na espera');
  await save(page).click();
  await notice(page, 'Ficha salva.');
  await page.getByText('Página 2 de 2.').waitFor();
  release();
  await page.waitForTimeout(500);
  assert.equal(asked, 2, 'a página foi lida de novo');
  assert.equal(await obs(page).inputValue(), 'salvo na espera');
  assert.match((await page.locator('#ficha').textContent())!, /Salva em /);
});

/** A conversation with the note typed and not saved, whose session then ends; `kinds` are the warnings shown. */
async function expiring(texts = 1) {
  const c = await talk({ texts });
  const { page, bctx } = await admin.window();
  await open(admin, page, c.path);
  await obs(page).fill('rascunho');
  const kinds: string[] = [];
  page.on('dialog', (d) => void (kinds.push(d.type()), d.dismiss()));
  await bctx.clearCookies();
  return { page, kinds };
}

async function atLogin(page: Page, kinds: string[]) {
  await page.waitForURL('**/login');
  assert.deepEqual([kinds, await notes()], [[], []]);
}

test('NAR-04 AC1: a leitura pedida por "Limpar conversa" antes de a ficha gravar não volta à ficha antiga', async () => {
  const t = await talk();
  const page = await screen(t.path);
  dialogs(page);
  const writing = await hold(page, '**/admin/api/lojas/*/conversas/*/ficha');
  await lead(page, 'Bom').check();
  await obs(page).fill('anotado antes de limpar');
  await save(page).click();
  // The reading "Limpar conversa" asks for is answered by the server now and arrives after the save.
  let arrive!: () => void;
  const gate = new Promise<void>((done) => (arrive = done));
  let read = false;
  await page.route(`**/admin/api/lojas/*/conversas/${t.conversationId}`, async (route) => {
    if (read) return route.continue();
    const response = await route.fetch();
    read = true;
    await gate;
    await route.fulfill({ response }).catch(() => {});
  });
  await page.getByRole('button', { name: 'Limpar conversa' }).click();
  await until(() => read, true);
  await writing.release();
  await notice(page, 'Ficha salva.');
  arrive();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
  assert.equal((await notes())[0]!.observation, 'anotado antes de limpar');
  assert.deepEqual([await obs(page).inputValue(), await lead(page, 'Bom').isChecked()], ['anotado antes de limpar', true]);
  await inPlace(page);
});

test('NAR-02 AC9: com a ficha não salva e a sessão vencida, salvar manda para /login sem o aviso de saída', async () => {
  const { page, kinds } = await expiring();
  await save(page).click();
  await atLogin(page, kinds);
});

test('NAR-02 AC9: com a ficha não salva e a sessão vencida, a leitura de outra página manda para /login sem o aviso de saída', async () => {
  const { page, kinds } = await expiring(201);
  await page.getByRole('link', { name: '↑ Mensagens anteriores' }).click();
  await atLogin(page, kinds);
});

test('NAR-02 AC9: com a ficha não salva e a sessão vencida, a consulta de "Sem resposta" manda para /login sem o aviso de saída', async () => {
  const { page, kinds } = await expiring();
  // Coming back to the tab asks at once, without waiting for the interval.
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
  await atLogin(page, kinds);
});

test('NAR-01 AC19: conversa com venda não oferece "Motivo de perda" e diz por quê', async () => {
  const c = await talk();
  const now = Date.now();
  await admin.db.insert(sales).values({ clientId: admin.client.id, contactId: c.contactId, valorCentavos: 1000, soldAt: now, createdAt: now, updatedAt: now });
  const page = await screen(c.path);
  await page.getByText('A conversa tem venda, então não há motivo de perda.').waitFor();
  assert.equal(await page.getByLabel('Motivo de perda').count(), 0);
  await save(page).click();
  await notice(page, 'Ficha salva.');
  assert.equal((await notes())[0]!.lossReasonId, null);
});
