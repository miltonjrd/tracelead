import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '../src/services/accounts.js';
import { waitingView } from '../src/services/adminView.js';
import { markNotBought } from '../src/services/panel.js';
import { addLead, addMessage, alertStore, MIN } from './alertSeed.js';
import { answer, browser, item, openPage, settle } from './alertBrowser.js';
import { loadsAlertScript, login, setup } from './helpers.js';

const STALE = 'WhatsApp desconectado: a lista pode estar desatualizada.';
const EMPTY = 'Nenhum lead sem resposta acima do prazo.';

async function screen() {
  const ctx = await setup();
  const a = await alertStore(ctx.db, ctx.client);
  const b = await alertStore(ctx.db, await createClient(ctx.db, { name: 'Loja B' }));
  const disconnected = new Set<number>();
  ctx.sessions.status = (id: number) => (disconnected.has(id) ? { state: 'desconectado' } : { state: 'conectado', phone: '5511999990000' }) as never;
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const get = (url: string, cookie = admin) => ctx.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
  const feed = async () => (await get('/admin/sem-resposta/estado')).json() as { count: number; blockHtml: string };
  return { ...ctx, a, b, disconnected, get, feed };
}

/** The "Sem resposta" container as [store, names]. */
const groups = (page: string) =>
  [...page.matchAll(/<section class="card waiting">([\s\S]*?)<\/section>/g)].map((m) => [
    m[1]!.match(/<h2 class="section-title">([^<]*?) <span/)![1],
    [...m[1]!.matchAll(/<strong>([^<]*)<\/strong>/g)].map((x) => x[1]),
  ]);

test('ALRT C43: a página Sem resposta agrupa por loja as esperas pelas regras do bloco da loja', async () => {
  const s = await screen();
  const now = Date.now();
  await addLead(s.db, s.a, [['c', now - 40 * MIN]], { name: 'Nova A' });
  await addLead(s.db, s.a, [['c', now - 90 * MIN]], { name: 'Antiga A' });
  const answered = await addLead(s.db, s.b, [['c', now - 90 * MIN]], { name: 'Marina B' });
  const marked = await addLead(s.db, s.b, [['c', now - 90 * MIN]], { name: 'Marcado B' });
  await addLead(s.db, s.b, [['c', now - 5 * MIN]], { name: 'Dentro do prazo' });
  await markNotBought(s.db, s.b.id, marked.contactId);
  // The page is Next's (`web/adminWaiting.test.ts`); these are the groups it draws.
  const view = await waitingView(s.db, () => true);
  assert.deepEqual(view.lojas.map((l) => [l.nome, l.leads.map((x) => x.quem)]), [['Loja B', ['Marina B']], ['Loja Teste', ['Antiga A', 'Nova A']]]);
  assert.equal(view.lojas[1]!.leads[0]!.espera, 'espera há 1 h 30 min');
  const block = (await s.feed()).blockHtml;
  assert.deepEqual(groups(block), [['Loja B', ['Marina B']], ['Loja Teste', ['Antiga A', 'Nova A']]]);
  assert.match(block, /<strong>Antiga A<\/strong> <span class="muted">espera há 1 h 30 min<\/span>/);
  assert.doesNotMatch(block, /dispensar|Não precisa responder/);
  await addMessage(s.db, s.b, answered.conversationId, ['l', Date.now()]);
  const after = await s.feed();
  assert.equal(after.count, 2);
  assert.deepEqual(groups(after.blockHtml), [['Loja Teste', ['Antiga A', 'Nova A']]]);
});

test('ALRT C44: a página lista as lojas ativas sem alerta e o motivo', async () => {
  const s = await screen();
  const off = await alertStore(s.db, await createClient(s.db, { name: 'Loja Desligada' }), { conversationMode: 'off' });
  await alertStore(s.db, await createClient(s.db, { name: 'Loja Cloud' }), { whatsappMode: 'cloud' });
  await alertStore(s.db, await createClient(s.db, { name: 'Loja Inativa' }), { conversationMode: 'off', active: false });
  const list = (await waitingView(s.db, () => true)).semAlerta;
  assert.deepEqual(list.find((l) => l.nome === 'Loja Cloud')!.motivo, 'modo Cloud API');
  assert.deepEqual(list.find((l) => l.nome === 'Loja Desligada'), { id: off.id, nome: 'Loja Desligada', motivo: 'análise de conversas em “Desligado”' });
  assert.deepEqual(list.map((l) => l.nome).sort(), ['Loja Cloud', 'Loja Desligada']);
});

test('ALRT C45: as páginas do admin com menu têm o acesso com o total, atualizado a cada 30 s', async () => {
  const s = await screen();
  const talk = (await addLead(s.db, s.a, [['c', Date.now() - 60 * MIN]])).conversationId;
  await addLead(s.db, s.b, [['c', Date.now() - 60 * MIN]]);
  const base = `/admin/c/${s.a.id}`;
  // The report, the contacts, the sales, the exports, "Sistema", "Atendimento", "Conversas", "Leituras" and "Sem resposta" are Next's: their menu is checked in the `web/admin*.test.ts` files.
  const urls = [`${base}/conversas/${talk}`];
  for (const url of urls) {
    const res = await s.get(url);
    assert.equal(res.statusCode, 200, url);
    assert.match(res.body, /href="\/admin\/sem-resposta"[^>]*>Sem resposta<span id="alert-count" class="count alert-count">2<\/span><\/a>/, url);
    assert.match(res.body, /data-alert-feed="\/admin\/sem-resposta\/estado" data-alert-silent/, url);
    assert.ok(await loadsAlertScript(s.app, res.body), url);
  }
  const page = openPage({}, { 'data-alert-feed': '/admin/sem-resposta/estado', 'data-alert-silent': '' });
  page.state.next = { count: 2, blockHtml: 'duas' };
  await page.start();
  page.state.next = { count: 3, blockHtml: 'tres' };
  await page.tick();
  assert.deepEqual(page.state.timers.map((t) => t.ms), [30_000]);
  assert.deepEqual(page.state.requests, ['/admin/sem-resposta/estado', '/admin/sem-resposta/estado']);
  assert.equal(page.els['#alert-count']!.textContent, '3');
  assert.equal(page.els['#sem-resposta']!.innerHTML, 'tres');
});

test('ALRT C46: sem espera a página mostra "Nenhum lead sem resposta acima do prazo."', async () => {
  const s = await screen();
  const view = await waitingView(s.db, () => true);
  assert.deepEqual([view.total, view.lojas, view.vazio], [0, [], EMPTY]);
  assert.ok((await s.feed()).blockHtml.includes(EMPTY));
});

test('ALRT C47: loja com WhatsApp desconectado leva o aviso junto do nome', async () => {
  const s = await screen();
  await addLead(s.db, s.a, [['c', Date.now() - 60 * MIN]]);
  await addLead(s.db, s.b, [['c', Date.now() - 60 * MIN]]);
  s.disconnected.add(s.b.id);
  const view = await waitingView(s.db, (c) => !s.disconnected.has(c.id));
  assert.deepEqual(view.lojas.map((l) => [l.nome, l.aviso]), [['Loja B', STALE], ['Loja Teste', null]]);
  const sections = (await s.feed()).blockHtml.match(/<section class="card waiting">[\s\S]*?<\/section>/g)!;
  assert.match(sections[0]!, /Loja B[\s\S]*WhatsApp desconectado: a lista pode estar desatualizada\./);
  assert.ok(!sections[1]!.includes(STALE));
});

test('ALRT C48: no admin não há som, pedido de permissão nem notificação', async () => {
  const s = await screen();
  const talk = (await addLead(s.db, s.a, [['c', Date.now() - 60 * MIN]])).conversationId;
  for (const url of [`/admin/c/${s.a.id}/conversas/${talk}`]) {
    const body = (await s.get(url)).body;
    for (const mark of ['data-alert-controls', 'data-alert-enable', 'data-alert-gesture', 'Ativar alertas']) assert.ok(!body.includes(mark), `${url} ${mark}`);
  }
  // Even in a browser that activated the store alerts, the admin menu stays silent.
  const b = browser({ permission: 'granted' });
  b.store.set('tl-alertas', JSON.stringify({ sound: true, notify: true }));
  const page = openPage(b.env, { 'data-alert-silent': '' });
  page.state.next = answer([item('1:10')]);
  await page.start();
  await page.click('[data-alert-enable]');
  await page.tick();
  await settle();
  assert.deepEqual([b.sounds.length, b.shown.length, b.asked.length], [0, 0, 0]);
});

test('ALRT C49: quem não é admin não acessa a página nem a consulta', async () => {
  const s = await screen();
  await addLead(s.db, s.a, [['c', Date.now() - 60 * MIN]], { name: 'Segredo' });
  const store = await login(s.app, 'loja', 'loja-pass-123');
  for (const url of ['/admin/sem-resposta/estado']) {
    for (const [cookie, to] of [[store, '/painel'], ['', '/login']] as const) {
      const res = await s.get(url, cookie);
      assert.equal(res.statusCode, 303, url);
      assert.equal(res.headers.location, to, url);
      assert.doesNotMatch(res.body, /Segredo/);
    }
  }
});
