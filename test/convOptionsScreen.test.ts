import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { conversations, readingNotes, readingOptions } from '../src/db/schema.js';
import { changeOption, optionsView, type OptionAction } from '../src/services/analysisView.js';
import { saveNote } from '../src/services/readingNotes.js';
import { login, setup } from './helpers.js';

/** The screen is Next's (`web/adminOptions.test.ts`): here, what it draws and what its buttons call. */
async function screen() {
  const ctx = await setup();
  const get = async () => (await optionsView(ctx.db, ctx.client)).listas;
  const items = async () => (await get()).flatMap((l) => l.itens);
  const option = (kind: 'motivo' | 'objecao' | 'criterio', i = 0) => ctx.db.select().from(readingOptions).where(eq(readingOptions.kind, kind)).orderBy(readingOptions.position).then((r) => r[i]!);
  const change = (action: OptionAction) => changeOption(ctx.db, action);
  return { ...ctx, get, items, option, change };
}

const saved = (r: Awaited<ReturnType<typeof changeOption>>) => (r.ok ? r.mensagem : r.erro);

test('FIC-01 AC07: a tela lista motivos, objeções e critérios, e permite adicionar, renomear e ocultar', async () => {
  const s = await screen();
  const lists = await s.get();
  assert.deepEqual(lists.map((l) => l.titulo), ['Motivos de perda', 'Objeções', 'Critérios de atendimento']);
  const names = (await s.items()).map((i) => i.nome);
  for (const n of ['Preço alto ou pediu desconto', 'Abertura', 'Follow-up']) assert.ok(names.includes(n), n);
  assert.deepEqual(lists.map((l) => l.fixa), [false, false, true], 'critérios não têm adicionar nem ocultar');
  assert.equal(lists[0]!.itens.length + lists[1]!.itens.length, 16, '9 motivos + 7 objeções');

  assert.match(saved(await s.change({ tipo: 'novo', kind: 'motivo', name: 'Achou longe' })), /Item adicionado/);
  assert.ok((await s.items()).some((i) => i.nome === 'Achou longe'));

  const reason = await s.option('motivo', 0);
  assert.equal((await s.change({ tipo: 'renomear', id: reason.id, name: 'Valor alto' })).ok, true);
  assert.equal((await s.option('motivo', 0)).name, 'Valor alto');
  const crit = await s.option('criterio', 0);
  assert.equal((await s.change({ tipo: 'renomear', id: crit.id, name: 'Primeiro contato' })).ok, true);

  assert.match(saved(await s.change({ tipo: 'ocultar', id: reason.id })), /fichas já feitas continuam com ele/);
  assert.equal((await s.items()).find((i) => i.id === reason.id)!.oculto, true);
  assert.equal((await s.change({ tipo: 'mostrar', id: reason.id })).ok, true);
  assert.equal((await s.items()).some((i) => i.oculto), false);
});

test('FIC-01: erros aparecem na tela e nada muda; critérios não são adicionados nem ocultados', async () => {
  const s = await screen();
  assert.match(saved(await s.change({ tipo: 'novo', kind: 'objecao', name: 'frete ou PRAZO' })), /Já existe um item com esse nome/);
  assert.equal((await s.change({ tipo: 'novo', kind: 'objecao', name: '  ' })).ok, false);
  assert.equal((await s.change({ tipo: 'novo', kind: 'criterio', name: 'Sétimo' })).ok, false);
  assert.equal((await s.change({ tipo: 'novo', kind: 'outra', name: 'x' })).ok, false);
  const crit = await s.option('criterio', 0);
  assert.equal((await s.change({ tipo: 'ocultar', id: crit.id })).ok, false);
  assert.equal((await s.change({ tipo: 'renomear', id: 99999, name: 'x' })).ok, false);
  assert.equal((await s.db.select().from(readingOptions)).length, 22);
});

test('FIC-01: ocultar um item em uso pede confirmação e avisa que as fichas antigas o mantêm', async () => {
  const s = await screen();
  const [conv] = await s.db.insert(conversations).values({ clientId: s.client.id, phone: '+5511900000001', startedBy: 'cliente', startedAt: 1, firstClientAt: 1, lastMessageAt: 1, lastSender: 'cliente' }).returning();
  const reason = await s.option('motivo', 1);
  await saveNote(s.db, s.client, conv!.id, { lossReasonId: reason.id }, Date.now());
  const item = (await s.items()).find((i) => i.id === reason.id)!;
  assert.equal(item.uso, 'Em 1 ficha');
  assert.match(item.confirmar!, /Este item está em 1 ficha\. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele/);
  const unused = await s.option('motivo', 0);
  assert.equal((await s.items()).find((i) => i.id === unused.id)!.confirmar, null);
  await s.change({ tipo: 'ocultar', id: reason.id });
  assert.equal((await s.db.select().from(readingNotes))[0]!.lossReasonId, reason.id, 'a ficha antiga continua com o motivo');
});

// A store user and a request without a session kept out of the screen and of every write: `web/adminOptions.test.ts`.
test('Opções da ficha: o acesso continua na tela Conversas', async () => {
  const s = await screen();
  const admin = await login(s.app, 'admin', 'admin-pass-123');
  assert.match((await s.app.inject({ method: 'GET', url: `/admin/c/${s.client.id}/conversas`, headers: { cookie: admin } })).body, /Opções da ficha/);
});
