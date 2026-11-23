import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { conversations, readingNotes, readingOptions } from '../src/db/schema.js';
import { saveNote } from '../src/services/readingNotes.js';
import { form, login, setup } from './helpers.js';

async function screen() {
  const ctx = await setup();
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const loja = await login(ctx.app, 'loja', 'loja-pass-123');
  const base = `/admin/c/${ctx.client.id}/leituras/opcoes`;
  const get = (url = base, cookie = admin) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (path: string, data: Record<string, string> = {}, cookie = admin) => ctx.app.inject({ method: 'POST', url: `${base}${path}`, ...form(cookie, data) });
  const option = (kind: 'motivo' | 'objecao' | 'criterio', i = 0) => ctx.db.select().from(readingOptions).where(eq(readingOptions.kind, kind)).orderBy(readingOptions.position).then((r) => r[i]!);
  return { ...ctx, admin, loja, base, get, post, option };
}

test('FIC-01 AC07: a tela lista motivos, objeções e critérios, e permite adicionar, renomear e ocultar', async () => {
  const s = await screen();
  const res = await s.get();
  assert.equal(res.statusCode, 200);
  for (const t of ['Motivos de perda', 'Objeções', 'Critérios de atendimento']) assert.match(res.body, new RegExp(t));
  for (const n of ['Preço alto ou pediu desconto', 'Abertura', 'Follow-up']) assert.match(res.body, new RegExp(`value="${n}"`));
  assert.equal((res.body.match(/Adicionar<\/button>/g) ?? []).length, 2, 'critérios não têm adicionar');
  assert.equal((res.body.match(/>Ocultar<\/button>/g) ?? []).length, 16, 'nem ocultar: 9 motivos + 7 objeções');

  const added = await s.post('/novo', { kind: 'motivo', name: 'Achou longe' });
  assert.equal(added.statusCode, 303);
  assert.match((await s.get(String(added.headers.location))).body, /Item adicionado/);
  assert.match((await s.get()).body, /value="Achou longe"/);

  const reason = await s.option('motivo', 0);
  const renamed = await s.post(`/${reason.id}/renomear`, { name: 'Valor alto' });
  assert.equal(renamed.statusCode, 303);
  assert.equal((await s.option('motivo', 0)).name, 'Valor alto');
  const crit = await s.option('criterio', 0);
  assert.equal((await s.post(`/${crit.id}/renomear`, { name: 'Primeiro contato' })).statusCode, 303);

  const hidden = await s.post(`/${reason.id}/ocultar`);
  assert.equal(hidden.statusCode, 303);
  assert.match((await s.get(String(hidden.headers.location))).body, /fichas já feitas continuam com ele/);
  const after = await s.get();
  assert.match(after.body, /<span class="badge">Oculto<\/span>/);
  assert.match(after.body, /Mostrar de novo/);
  assert.equal((await s.post(`/${reason.id}/mostrar`)).statusCode, 303);
  assert.doesNotMatch((await s.get()).body, /Oculto<\/span>/);
});

test('FIC-01: erros aparecem na tela e nada muda; critérios não são adicionados nem ocultados', async () => {
  const s = await screen();
  const dup = await s.post('/novo', { kind: 'objecao', name: 'frete ou PRAZO' });
  assert.equal(dup.statusCode, 400);
  assert.match(dup.body, /Já existe um item com esse nome/);
  assert.equal((await s.post('/novo', { kind: 'objecao', name: '  ' })).statusCode, 400);
  assert.equal((await s.post('/novo', { kind: 'criterio', name: 'Sétimo' })).statusCode, 400);
  assert.equal((await s.post('/novo', { kind: 'outra', name: 'x' })).statusCode, 400);
  const crit = await s.option('criterio', 0);
  assert.equal((await s.post(`/${crit.id}/ocultar`)).statusCode, 400);
  assert.equal((await s.post('/99999/renomear', { name: 'x' })).statusCode, 400);
  assert.equal((await s.db.select().from(readingOptions)).length, 22);
});

test('FIC-01: ocultar um item em uso pede confirmação e avisa que as fichas antigas o mantêm', async () => {
  const s = await screen();
  const [conv] = await s.db.insert(conversations).values({ clientId: s.client.id, phone: '+5511900000001', startedBy: 'cliente', startedAt: 1, firstClientAt: 1, lastMessageAt: 1, lastSender: 'cliente' }).returning();
  const reason = await s.option('motivo', 1);
  await saveNote(s.db, s.client, conv!.id, { lossReasonId: reason.id }, Date.now());
  const res = await s.get();
  assert.match(res.body, /Em 1 ficha</);
  const hide = new RegExp(`action="${s.base}/${reason.id}/ocultar"[^>]*><button[^>]*data-confirm="([^"]*)"`).exec(res.body);
  assert.ok(hide, 'o botão do item em uso tem confirmação');
  assert.match(hide![1]!, /Este item está em 1 ficha\. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele/);
  const unused = await s.option('motivo', 0);
  assert.doesNotMatch(res.body, new RegExp(`action="${s.base}/${unused.id}/ocultar"[^>]*><button[^>]*data-confirm`));
  await s.post(`/${reason.id}/ocultar`);
  assert.equal((await s.db.select().from(readingNotes))[0]!.lossReasonId, reason.id, 'a ficha antiga continua com o motivo');
});

test('Opções da ficha: usuário de loja recebe acesso negado em todas as rotas', async () => {
  const s = await screen();
  const reason = await s.option('motivo', 0);
  assert.equal((await s.get(s.base, s.loja)).statusCode, 303);
  for (const [path, data] of [['/novo', { kind: 'motivo', name: 'Hack' }], [`/${reason.id}/renomear`, { name: 'Hack' }], [`/${reason.id}/ocultar`, {}]] as const) {
    const res = await s.post(path, { ...data }, s.loja);
    assert.equal(res.statusCode, 303, path);
  }
  assert.equal((await s.option('motivo', 0)).name, reason.name);
  assert.equal((await s.db.select().from(readingOptions)).length, 22);
  assert.equal((await s.app.inject({ method: 'GET', url: s.base })).statusCode, 303);
  assert.match((await s.get(`/admin/c/${s.client.id}/conversas`)).body, /Opções da ficha/);
});
