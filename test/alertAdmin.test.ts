import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '../src/services/accounts.js';
import { waitingView } from '../src/services/adminView.js';
import { markNotBought } from '../src/services/panel.js';
import { addLead, addMessage, alertStore, MIN } from './alertSeed.js';
import { login, setup } from './helpers.js';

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
  const feed = async () => (await get('/admin/sem-resposta/estado')).json() as { count: number };
  return { ...ctx, a, b, disconnected, get, feed };
}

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
  assert.equal((await s.feed()).count, 3);
  await addMessage(s.db, s.b, answered.conversationId, ['l', Date.now()]);
  assert.equal((await s.feed()).count, 2);
  const after = await waitingView(s.db, () => true);
  assert.deepEqual(after.lojas.map((l) => [l.nome, l.leads.map((x) => x.quem)]), [['Loja Teste', ['Antiga A', 'Nova A']]]);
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

// The menu of each admin screen, all of them Next's, is checked in the `web/admin*.test.ts` files; the one of
// the conversations and what the admin never gets (sound, permission, notification) in `web/adminConversation.test.ts`.
test('ALRT C46: sem espera a página mostra "Nenhum lead sem resposta acima do prazo."', async () => {
  const s = await screen();
  const view = await waitingView(s.db, () => true);
  assert.deepEqual([view.total, view.lojas, view.vazio], [0, [], EMPTY]);
  assert.equal((await s.feed()).count, 0);
});

test('ALRT C47: loja com WhatsApp desconectado leva o aviso junto do nome', async () => {
  const s = await screen();
  await addLead(s.db, s.a, [['c', Date.now() - 60 * MIN]]);
  await addLead(s.db, s.b, [['c', Date.now() - 60 * MIN]]);
  s.disconnected.add(s.b.id);
  const view = await waitingView(s.db, (c) => !s.disconnected.has(c.id));
  assert.deepEqual(view.lojas.map((l) => [l.nome, l.aviso]), [['Loja B', STALE], ['Loja Teste', null]]);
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
