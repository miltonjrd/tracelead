import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, sales, sessions, users } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { createClient } from '../../src/services/accounts.js';
import { openContentStore } from '../../src/services/conversations/contentStore.js';
import { loadAuthState } from '../../src/services/whatsappAuthState.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { seed, startNext } from './harness.js';

const TOKEN = 'token-do-admin';
const dir = mkdtempSync(join(tmpdir(), 'tracelead-admin-'));
const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });

let ctx: Awaited<ReturnType<typeof seed>>;
let api: NonNullable<Awaited<ReturnType<typeof startInternalApi>>>;
let next: Awaited<ReturnType<typeof startNext>>;
/** A second Next whose worker never answers. */
let alone: Awaited<ReturnType<typeof startNext>>;
let admin: string;

before(async () => {
  ctx = await seed();
  api = (await startInternalApi({ token: TOKEN, port: 0, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, contentStore: content }))!;
  const { port } = api.server.address() as { port: number };
  const env = { DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, BASE_URL: 'http://loja.exemplo' };
  next = await startNext({ ...env, INTERNAL_API_URL: `http://127.0.0.1:${port}` });
  alone = await startNext({ ...env, INTERNAL_API_URL: 'http://127.0.0.1:1' });
  const [row] = await ctx.db.select().from(users).where(eq(users.username, 'admin'));
  admin = `${SESSION_COOKIE}=${await createSession(ctx.db, row!.id)}`;
  const saved = await loadAuthState(ctx.db, ctx.client.id);
  saved.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await saved.saveCreds();
});
after(async () => {
  await next.stop();
  await alone.stop();
  await api.close();
  await ctx.app.close();
  ctx.db.$client.close();
  content.close();
});
beforeEach(async () => {
  await ctx.db.delete(sales);
  await ctx.db.delete(conversations);
  await ctx.db.delete(conversationBlocks);
  await ctx.db.delete(contacts);
});

const get = async (path: string, cookie: string | null = admin) => {
  const res = await fetch(`${next.url}/admin/api/${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  return { res, body: (await res.json()) as any };
};

async function post(path: string, body: unknown = {}, opts: { cookie?: string | null; headers?: Record<string, string>; server?: typeof next } = {}) {
  const server = opts.server ?? next;
  const cookie = opts.cookie === undefined ? admin : opts.cookie;
  const res = await fetch(`${server.url}/admin/api/${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json', origin: server.url, ...(cookie ? { cookie } : {}), ...opts.headers },
    body: JSON.stringify(body),
  });
  return { res, body: (await res.json()) as any };
}

/** A lead with a recorded conversation and text, plus one sale of it. */
async function soldLead(name = 'Carla Sigilosa') {
  const now = Date.now();
  const lead = await addLead(ctx.db, ctx.client, [['c', now - MIN]], { name });
  const [message] = await ctx.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  content.putText(ctx.client.id, message!.id, 'quero o preço');
  const [sale] = await ctx.db
    .insert(sales)
    .values({ clientId: ctx.client.id, contactId: lead.contactId, valorCentavos: 10_000, soldAt: now - MIN, createdAt: now, updatedAt: now })
    .returning();
  return { ...lead, saleId: sale!.id, messageId: message!.id };
}

const stored = async () => ({
  clients: await ctx.db.select().from(clients),
  users: await ctx.db.select().from(users),
  contacts: await ctx.db.select().from(contacts),
  sales: await ctx.db.select().from(sales),
  conversations: await ctx.db.select().from(conversations),
  blocks: await ctx.db.select().from(conversationBlocks),
});

const store = () => `lojas/${ctx.client.id}`;
const VALID = { valor: '1.250,90', data: '2026-11-30', hora: '14:30' };

test('NAD-01 AC16: cada rota recusa quem não é administrador com 401, sem dado de loja e sem gravar', async () => {
  const lead = await soldLead();
  const before = await stored();
  const asStore = `${SESSION_COOKIE}=${await createSession(ctx.db, ctx.user.id)}`;
  const reads = ['lojas', `${store()}/relatorio`, `${store()}/contatos`, `${store()}/vendas`, 'sem-resposta'];
  const writes: [string, object][] = [
    ['lojas', { name: 'Intrusa' }],
    [`${store()}/ativar`, {}],
    [`${store()}/desativar`, {}],
    [`${store()}/contatos/${lead.contactId}/origem`, { origem: 'maps' }],
    [`${store()}/contatos/${lead.contactId}/ignorar`, {}],
    [`${store()}/vendas/${lead.saleId}`, { ...VALID, telefone: lead.phone }],
    [`${store()}/vendas/${lead.saleId}/excluir`, {}],
  ];
  for (const cookie of [null, 'sid=nao-existe', asStore]) {
    for (const path of reads) {
      const { res, body } = await get(path, cookie);
      assert.equal(res.status, 401, path);
      assert.deepEqual(body, { erro: 'Sessão inválida.' }, path);
    }
    for (const [path, data] of writes) {
      const { res, body } = await post(path, data, { cookie });
      assert.equal(res.status, 401, path);
      assert.deepEqual(body, { erro: 'Sessão inválida.' }, path);
    }
  }
  // A write that did not come from this site's own page is refused too.
  for (const headers of [{ origin: 'http://outro.exemplo' }, { 'content-type': 'text/plain' }] as Record<string, string>[]) {
    for (const [path, data] of writes) assert.equal((await post(path, data, { headers })).res.status, 403, path);
  }
  assert.deepEqual(await stored(), before);
});

test('NAD-01 AC19: cada leitura da API devolve a tela pronta, sem cache', async () => {
  const lead = await soldLead();
  const client = await alertStore(ctx.db, ctx.client);
  await addLead(ctx.db, client, [['c', Date.now() - 90 * MIN]], { name: 'Esperando' });
  const read = async (path: string) => {
    const { res, body } = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('cache-control'), 'no-store', path);
    return body;
  };
  assert.deepEqual(await read('lojas'), { lojas: [{ id: client.id, nome: 'Loja Teste', ativa: true }], unica: client.id });
  const report = await read(`${store()}/relatorio?semana=2026-01-07`);
  assert.deepEqual([report.semana, report.proxima, report.blocos.length], ['2026-01-05', '2026-01-12', 6]);
  const contactList = await read(`${store()}/contatos?filtro=todos`);
  assert.equal(contactList.filtro, 'todos');
  assert.ok(contactList.linhas.some((l: any) => l.id === lead.contactId && l.nome === 'Carla Sigilosa'));
  assert.equal((await read(`${store()}/contatos`)).filtro, 'desconhecida');
  assert.deepEqual((await read(`${store()}/vendas`)).vendas.map((v: any) => [v.id, v.valor]), [[lead.saleId, '100,00']]);
  const waiting = await read('sem-resposta');
  assert.equal(waiting.total, 1);
  assert.deepEqual(waiting.lojas[0].leads.map((l: any) => l.quem), ['Esperando']);
  assert.equal(waiting.lojas[0].aviso, 'WhatsApp desconectado: a lista pode estar desatualizada.');

  await ctx.sessions.connect(client.id);
  ctx.fake.last().open();
  assert.equal((await read('sem-resposta')).lojas[0].aviso, null);
  ctx.sessions.pause(client.id);
});

test('NAD-01 AC17: loja que não existe responde 404 com a lista de clientes, e rota desconhecida 404', async () => {
  const list = { erro: 'Loja não encontrada.', lojas: [{ id: ctx.client.id, nome: 'Loja Teste', ativa: true }], unica: ctx.client.id };
  for (const id of ['999', 'abc']) {
    for (const screen of ['relatorio', 'contatos', 'vendas']) {
      const { res, body } = await get(`lojas/${id}/${screen}`);
      assert.equal(res.status, 404, `${id} ${screen}`);
      assert.deepEqual(body, list);
    }
    for (const path of ['ativar', 'desativar', 'contatos/1/origem', 'contatos/1/ignorar', 'vendas/1', 'vendas/1/excluir']) {
      const { res, body } = await post(`lojas/${id}/${path}`);
      assert.equal(res.status, 404, `${id} ${path}`);
      assert.deepEqual(body, list);
    }
  }
  for (const path of ['nada', 'lojas/1', `${store()}/inexistente`, 'sem-resposta/x']) assert.equal((await get(path)).res.status, 404, path);
  for (const path of ['nada', `${store()}`, `${store()}/apagar`, `${store()}/vendas/1/apagar`, `${store()}/contatos/x/origem`]) {
    assert.equal((await post(path)).res.status, 404, path);
  }
});

test('NAD-02 AC8: salvar a origem grava, mesmo a de um contato rastreado, e recusa origem e contato inválidos', async () => {
  const lead = await soldLead();
  const path = `${store()}/contatos/${lead.contactId}/origem`;
  const ok = await post(path, { origem: 'maps' });
  assert.equal(ok.res.status, 200);
  assert.deepEqual(ok.body, { mensagem: 'Origem atualizada.' });
  const origem = async () => (await ctx.db.select().from(contacts))[0]!.origem;
  assert.equal(await origem(), 'maps');
  const bad = await post(path, { origem: 'tv' });
  assert.deepEqual([bad.res.status, bad.body], [422, { erro: 'Origem inválida' }]);
  assert.equal((await post(`${store()}/contatos/999/origem`, { origem: 'site' })).res.status, 422);
  assert.equal(await origem(), 'maps');
});

test('NAD-02 AC9: ignorar o contato apaga o registrado pelo worker; contato inexistente e worker fora não apagam nada', async () => {
  const lead = await soldLead();
  const path = `${store()}/contatos/${lead.contactId}/ignorar`;
  const down = await post(path, {}, { server: alone });
  assert.equal(down.res.status, 502);
  assert.equal(content.getText(lead.messageId), 'quero o preço');
  assert.equal((await ctx.db.select().from(conversations)).length, 1);
  assert.deepEqual(await ctx.db.select().from(conversationBlocks), []);
  assert.equal((await post(`${store()}/contatos/999/ignorar`)).res.status, 404);

  const ok = await post(path);
  assert.deepEqual([ok.res.status, ok.body], [200, { mensagem: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.' }]);
  assert.equal(content.getText(lead.messageId), null);
  assert.deepEqual(await ctx.db.select().from(conversations), []);
  assert.deepEqual((await ctx.db.select().from(conversationBlocks)).map((b) => b.kind), ['ignorada']);
});

test('NAD-02 AC10: salvar a venda grava e devolve a lista relida', async () => {
  const lead = await soldLead();
  const { res, body } = await post(`${store()}/vendas/${lead.saleId}`, { ...VALID, telefone: lead.phone });
  assert.equal(res.status, 200);
  assert.equal(body.mensagem, 'Venda atualizada.');
  assert.deepEqual(body.vendas.map((v: any) => [v.valor, v.data, v.hora]), [['1250,90', '2026-11-30', '14:30']]);
  assert.equal((await ctx.db.select().from(sales))[0]!.valorCentavos, 125_090);
});

test('NAD-02 AC11: venda recusada responde 422 com a mensagem de hoje e grava nada', async () => {
  const lead = await soldLead();
  const before = await stored();
  for (const [change, erro] of [
    [{ valor: 'x' }, 'Valor inválido.'],
    [{ data: '' }, 'Data ou hora inválida.'],
    [{ hora: '1:00' }, 'Data ou hora inválida.'],
    [{ telefone: '1' }, 'Telefone inválido'],
  ] as const) {
    const { res, body } = await post(`${store()}/vendas/${lead.saleId}`, { ...VALID, telefone: lead.phone, ...change });
    assert.deepEqual([res.status, body.erro], [422, erro]);
  }
  assert.deepEqual(await stored(), before);
});

test('NAD-02 AC12: excluir tira a venda da lista; a que não existe responde 422 com a lista', async () => {
  const lead = await soldLead();
  const other = await createClient(ctx.db, { name: 'Vizinha' });
  try {
    assert.equal((await post(`lojas/${other.id}/vendas/${lead.saleId}/excluir`)).res.status, 422, 'a venda é de outra loja');
    assert.equal((await ctx.db.select().from(sales)).length, 1);
    const ok = await post(`${store()}/vendas/${lead.saleId}/excluir`);
    assert.deepEqual([ok.res.status, ok.body.mensagem, ok.body.vendas], [200, 'Venda excluída.', []]);
    assert.deepEqual(await ctx.db.select().from(sales), []);
    const again = await post(`${store()}/vendas/${lead.saleId}/excluir`);
    assert.deepEqual([again.res.status, again.body.erro, again.body.vendas], [422, 'Venda não encontrada', []]);
  } finally {
    await ctx.db.delete(clients).where(eq(clients.id, other.id));
  }
});

const active = async () => (await ctx.db.select().from(clients).where(eq(clients.id, ctx.client.id)))[0]!.active;

test('NAD-02 AC13: desativar encerra os acessos e a conexão do WhatsApp; reativar reabre o login salvo', async () => {
  await alertStore(ctx.db, ctx.client);
  await ctx.sessions.connect(ctx.client.id);
  const sock = ctx.fake.last();
  await createSession(ctx.db, ctx.user.id);

  const off = await post(`${store()}/desativar`);
  assert.deepEqual([off.res.status, off.body.lojas], [200, [{ id: ctx.client.id, nome: 'Loja Teste', ativa: false }]]);
  assert.equal(await active(), false);
  assert.deepEqual(await ctx.db.select().from(sessions).where(eq(sessions.userId, ctx.user.id)), []);
  assert.deepEqual([sock.ended, sock.loggedOut, ctx.sessions.status(ctx.client.id).state], [true, false, 'desconectado']);

  const on = await post(`${store()}/ativar`);
  assert.deepEqual([on.res.status, on.body.lojas[0].ativa], [200, true]);
  assert.equal(await active(), true);
  assert.equal(ctx.sessions.status(ctx.client.id).state, 'conectando');
  ctx.sessions.pause(ctx.client.id);
});

test('NAD-02 AC13: reativar uma loja da Cloud API não pede conexão ao worker', async () => {
  await ctx.db.update(clients).set({ whatsappMode: 'cloud', active: false }).where(eq(clients.id, ctx.client.id));
  try {
    // This Next's worker never answers, so anything asked of it would come back as 502.
    const { res, body } = await post(`${store()}/ativar`, {}, { server: alone });
    assert.deepEqual([res.status, body.lojas[0].ativa], [200, true]);
    assert.equal(await active(), true);
  } finally {
    await ctx.db.update(clients).set({ whatsappMode: 'baileys', active: true }).where(eq(clients.id, ctx.client.id));
  }
});

test('NAD-02 AC14: sem o worker, desativar e reativar gravam e respondem 502 com a lista gravada', async () => {
  await alertStore(ctx.db, ctx.client);
  for (const [verb, ativa] of [['desativar', false], ['ativar', true]] as const) {
    const { res, body } = await post(`${store()}/${verb}`, {}, { server: alone });
    assert.equal(res.status, 502, verb);
    assert.deepEqual(body.lojas, [{ id: ctx.client.id, nome: 'Loja Teste', ativa }]);
    assert.ok(body.erro);
    assert.equal(await active(), ativa);
  }
});

test('NAD-02 AC15: criar cliente devolve o snippet e, com usuário, a senha provisória, em resposta sem cache', async () => {
  const { res, body } = await post('lojas', { name: 'Padaria', timezone: 'America/Sao_Paulo', whatsappMode: 'cloud', username: 'Padaria' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const [created] = await ctx.db.select().from(clients).where(eq(clients.name, 'Padaria'));
  assert.deepEqual(body.loja, { id: created!.id, nome: 'Padaria' });
  assert.equal(body.snippet, `<script src="http://loja.exemplo/t.js" data-client="${created!.publicKey}" async></script>`);
  assert.equal(body.login.username, 'padaria');
  const login = await ctx.app.inject({
    method: 'POST',
    url: '/login',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({ username: 'padaria', password: body.login.password }).toString(),
  });
  assert.deepEqual([login.statusCode, login.headers.location], [303, '/senha']);
  // No later read carries it.
  assert.ok(!JSON.stringify((await get('lojas')).body).includes(body.login.password));
  assert.equal((await post('lojas', { name: 'Sem acesso' })).body.login, null);
  await ctx.db.delete(users).where(eq(users.username, 'padaria'));
  await ctx.db.delete(clients).where(eq(clients.name, 'Padaria'));
  await ctx.db.delete(clients).where(eq(clients.name, 'Sem acesso'));
});

test('NAD-02 AC16: criar cliente recusado responde 422 com a mensagem de hoje e cria nada', async () => {
  const before = await stored();
  for (const [data, erro] of [
    [{ name: '' }, 'Informe o nome do cliente.'],
    [{ name: 'X', username: 'loja' }, 'Esse usuário já existe.'],
    [{ name: 'X', timezone: 'Marte/Olimpo' }, 'Fuso horário inválido: Marte/Olimpo'],
  ] as const) {
    const { res, body } = await post('lojas', data);
    assert.deepEqual([res.status, body], [422, { erro }]);
  }
  assert.deepEqual(await stored(), before);
});

test('NAD-02 AC17: erro do servidor numa gravação responde 500 sem detalhe e sem dado no log', async () => {
  const lead = await soldLead();
  ctx.db.$client.exec(`CREATE TRIGGER falha BEFORE UPDATE ON sales BEGIN SELECT RAISE(ABORT, 'falha de teste'); END`);
  try {
    const { res, body } = await post(`${store()}/vendas/${lead.saleId}`, { ...VALID, telefone: lead.phone });
    assert.equal(res.status, 500);
    assert.deepEqual(body, { erro: 'Não foi possível concluir. Tente de novo.' });
    assert.match(next.logs(), new RegExp(`Falha na API do admin: POST /admin/api/${store()}/vendas/${lead.saleId}`));
    assert.doesNotMatch(next.logs(), /Sigilosa|1\.250,90|falha de teste/);
  } finally {
    ctx.db.$client.exec('DROP TRIGGER falha');
  }
});
