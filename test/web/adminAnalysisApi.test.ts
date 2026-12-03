// The analysis screens and the conversations through /admin/api/, with a real worker behind the Next app.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationBlocks, conversationMessages, conversations, readingNotes, readingOptions, users } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { openContentStore } from '../../src/services/conversations/contentStore.js';
import { listOptions } from '../../src/services/readingNotes.js';
import { addLead, MIN } from '../alertSeed.js';
import { seed, startNext } from './harness.js';

const TOKEN = 'token-da-analise';
const SECRET_TEXT = 'segredo-da-conversa-8731';
const NOTE_TEXT = 'segredo-da-ficha-5502';
const dir = mkdtempSync(join(tmpdir(), 'tracelead-ana-'));
const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });

let ctx: Awaited<ReturnType<typeof seed>>;
let api: NonNullable<Awaited<ReturnType<typeof startInternalApi>>>;
let next: Awaited<ReturnType<typeof startNext>>;
/** A second Next whose worker never answers. */
let alone: Awaited<ReturnType<typeof startNext>>;
let admin: string;

before(async () => {
  ctx = await seed();
  api = (await startInternalApi({ token: TOKEN, port: 0, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, contentStore: content, config: ctx.config }))!;
  const { port } = api.server.address() as { port: number };
  const env = { DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, BASE_URL: 'http://loja.exemplo' };
  next = await startNext({ ...env, INTERNAL_API_URL: `http://127.0.0.1:${port}` });
  alone = await startNext({ ...env, INTERNAL_API_URL: 'http://127.0.0.1:1' });
  const [row] = await ctx.db.select().from(users).where(eq(users.username, 'admin'));
  admin = `${SESSION_COOKIE}=${await createSession(ctx.db, row!.id)}`;
  await ctx.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, ctx.client.id));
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
  await ctx.db.delete(conversations);
  await ctx.db.delete(conversationBlocks);
  await ctx.db.delete(contacts);
});

const get = async (path: string, cookie: string | null = admin, base = next.url) => {
  const res = await fetch(`${base}/admin/api/${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  return { res, body: (await res.json()) as any };
};
const post = async (path: string, body: object = {}, opts: { cookie?: string | null; base?: string } = {}) => {
  const base = opts.base ?? next.url;
  const cookie = opts.cookie === undefined ? admin : opts.cookie;
  const res = await fetch(`${base}/admin/api/${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { res, body: (await res.json()) as any };
};

const store = () => `lojas/${ctx.client.id}`;

/** A conversation with one stored text. */
async function chat(name = 'Maria') {
  const lead = await addLead(ctx.db, ctx.client, [['c', Date.now() - 10 * MIN]], { name });
  const [message] = await ctx.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  await ctx.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, message!.id));
  content.putText(ctx.client.id, message!.id, SECRET_TEXT);
  return { ...lead, messageId: message!.id };
}

test('NAR-02 AC3: Atendimento e Leituras respondem o período do endereço e avisam a data invertida', async () => {
  await chat();
  for (const screen of ['atendimento', 'leituras']) {
    const ok = await get(`${store()}/${screen}?atalho=7`);
    assert.deepEqual([ok.res.status, ok.res.headers.get('cache-control'), ok.body.erro, ok.body.periodo.atalho], [200, 'no-store', null, '7'], screen);
    const inverted = await get(`${store()}/${screen}?de=2026-12-02&ate=2026-12-01`);
    assert.deepEqual([inverted.body.erro, inverted.body.periodo.atalho], ['A data inicial vem depois da final. Mostrando os últimos 30 dias.', '30'], screen);
  }
  assert.equal((await get(`${store()}/atendimento`)).body.estado, 'dados');
  assert.equal((await get(`${store()}/leituras`)).body.dados, null);
});

test('NAR-04 AC11: sortear devolve os ids, e a amostra relida mantém a ordem sem a conversa apagada', async () => {
  const all = [await chat('A'), await chat('B'), await chat('C')];
  const search = await get(`${store()}/conversas?q=B`);
  assert.deepEqual(search.body.linhas.map((l: any) => l.id), [all[1]!.conversationId]);
  const drawn = await get(`${store()}/conversas?acao=sortear&n=3`);
  assert.equal(drawn.body.linhas.length, 3);
  assert.equal(drawn.body.amostra, drawn.body.linhas.map((l: any) => l.id).join(','));
  const again = await get(`${store()}/conversas?amostra=${drawn.body.amostra}`);
  assert.equal(again.body.amostra, drawn.body.amostra);
  // NAR-04 AC13
  const gone = drawn.body.linhas[1].id;
  await ctx.db.delete(conversations).where(eq(conversations.id, gone));
  const without = await get(`${store()}/conversas?amostra=${drawn.body.amostra}`);
  assert.deepEqual(without.body.linhas.map((l: any) => l.id), drawn.body.linhas.map((l: any) => l.id).filter((id: number) => id !== gone));
});

test('NAR-04 AC1: a ficha lida pelo worker é salva e volta com data; a recusada responde o motivo sem gravar', async () => {
  const c = await chat();
  const path = `${store()}/conversas/${c.conversationId}`;
  const read = await get(path);
  assert.deepEqual([read.res.status, read.res.headers.get('cache-control'), read.body.titulo, read.body.ficha.salvaEm], [200, 'no-store', 'Maria', null]);
  assert.deepEqual(read.body.mensagens.map((m: any) => m.corpo), [{ tipo: 'texto', texto: SECRET_TEXT }]);

  // NAR-04 AC2
  const refused = await post(`${path}/ficha`, { obs: 'x'.repeat(2001) });
  assert.deepEqual([refused.res.status, refused.body], [422, { erro: 'A observação pode ter até 2000 caracteres (tem 2001).' }]);
  assert.deepEqual(await ctx.db.select().from(readingNotes), []);

  const [criterio] = await listOptions(ctx.db, 'criterio');
  const saved = await post(`${path}/ficha`, { lead: 'bom', [`crit_${criterio!.id}`]: 'parcial', obs: NOTE_TEXT });
  assert.deepEqual([saved.res.status, saved.res.headers.get('cache-control'), saved.body.mensagem, saved.body.ficha.nota, saved.body.ficha.obs], [200, 'no-store', 'Ficha salva.', 'Nota 1/2', NOTE_TEXT]);
  assert.match(saved.body.ficha.salvaEm, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test('NAR-04 AC8: limpar e ignorar passam pelo worker e respondem a mensagem de hoje', async () => {
  const c = await chat();
  const path = `${store()}/conversas/${c.conversationId}`;
  const cleared = await post(`${path}/limpar`);
  assert.deepEqual([cleared.res.status, cleared.body], [200, { mensagem: 'Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.' }]);
  assert.equal(content.getText(c.messageId), null);
  assert.equal((await get(path)).body.apagado, true);
  const ignored = await post(`${path}/ignorar`);
  assert.deepEqual([ignored.res.status, ignored.body], [200, { mensagem: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.' }]);
  assert.deepEqual(await ctx.db.select().from(conversations), []);
  assert.equal((await get(path)).res.status, 404);
});

test('NAR-05 AC1: adicionar, renomear, ocultar e mostrar devolvem a lista nova; a recusa responde o motivo', async () => {
  const base = `${store()}/leituras/opcoes`;
  const items = (body: any) => body.listas.find((l: any) => l.tipo === 'motivo').itens;
  const added = await post(`${base}/novo`, { kind: 'motivo', name: 'Frete caro' });
  assert.equal(added.body.mensagem, 'Item adicionado.');
  const id = items(added.body).find((i: any) => i.nome === 'Frete caro').id;
  const renamed = await post(`${base}/${id}/renomear`, { name: 'Frete' });
  assert.deepEqual([renamed.body.mensagem, items(renamed.body).find((i: any) => i.id === id).nome], ['Item renomeado.', 'Frete']);
  const hidden = await post(`${base}/${id}/ocultar`);
  assert.deepEqual([hidden.body.mensagem, items(hidden.body).find((i: any) => i.id === id).oculto], ['Item oculto. As fichas já feitas continuam com ele.', true]);
  assert.equal((await post(`${base}/${id}/mostrar`)).body.mensagem, 'Item de volta nas novas fichas.');
  assert.equal(items((await get(base)).body).find((i: any) => i.id === id).oculto, false);

  // NAR-05 AC4
  const before = await ctx.db.select().from(readingOptions);
  const refused = await post(`${base}/novo`, { kind: 'motivo', name: 'Frete' });
  assert.deepEqual([refused.res.status, refused.body], [422, { erro: 'Já existe um item com esse nome.' }]);
  assert.deepEqual(await ctx.db.select().from(readingOptions), before);
});

test('NAR-01 AC21: loja ou conversa que não existe, ou de outra loja, responde 404 sem dado de conversa', async () => {
  const c = await chat();
  const other = await createClient(ctx.db, { name: 'Outra' });
  for (const path of [`lojas/${other.id}/conversas/${c.conversationId}`, `${store()}/conversas/9999`, `${store()}/conversas/abc`]) {
    const read = await get(path);
    assert.deepEqual([read.res.status, read.body], [404, { erro: 'Conversa não encontrada.' }], path);
    for (const action of ['ficha', 'limpar', 'ignorar']) assert.equal((await post(`${path}/${action}`)).res.status, 404, `${path}/${action}`);
  }
  for (const screen of ['atendimento', 'leituras', 'leituras/opcoes', 'conversas', `conversas/${c.conversationId}`]) {
    const read = await get(`lojas/999/${screen}`);
    assert.deepEqual([read.res.status, read.body.erro], [404, 'Loja não encontrada.'], screen);
    assert.doesNotMatch(JSON.stringify(read.body), new RegExp(SECRET_TEXT));
  }
  assert.equal(content.getText(c.messageId), SECRET_TEXT);
  assert.deepEqual(await ctx.db.select().from(readingNotes), []);
  for (const path of ['leituras/opcoes/novo/x', 'leituras/opcoes/x/renomear', `conversas/${c.conversationId}/apagar`]) {
    assert.equal((await post(`${store()}/${path}`)).res.status, 404, path);
  }
});

test('NAR-01 AC20: sem sessão de administrador, as leituras e ações de análise e conversas recusam sem dado de loja', async () => {
  const c = await chat();
  const [lojista] = await ctx.db.select().from(users).where(eq(users.username, 'loja'));
  const other = `${SESSION_COOKIE}=${await createSession(ctx.db, lojista!.id)}`;
  const reads = ['atendimento', 'leituras', 'leituras/opcoes', 'conversas', `conversas/${c.conversationId}`];
  const writes = ['leituras/opcoes/novo', 'leituras/opcoes/1/ocultar', `conversas/${c.conversationId}/ficha`, `conversas/${c.conversationId}/limpar`, `conversas/${c.conversationId}/ignorar`];
  for (const cookie of [null, other]) {
    for (const path of reads) {
      const r = await get(`${store()}/${path}`, cookie);
      assert.deepEqual([r.res.status, r.body], [401, { erro: 'Sessão inválida.' }], path);
    }
    for (const path of writes) {
      const r = await post(`${store()}/${path}`, { kind: 'motivo', name: 'x' }, { cookie });
      assert.deepEqual([r.res.status, r.body], [401, { erro: 'Sessão inválida.' }], path);
    }
  }
  assert.equal(content.getText(c.messageId), SECRET_TEXT);
});

test('NAR-01 AC23: o texto da conversa e da ficha sai sem cache e não aparece em log, nem com o worker fora', async () => {
  const c = await chat();
  const path = `${store()}/conversas/${c.conversationId}`;
  const read = await get(path);
  assert.equal(read.res.headers.get('cache-control'), 'no-store');
  assert.equal((await post(`${path}/ficha`, { obs: NOTE_TEXT })).res.status, 200);

  const away = await get(path, admin, alone.url);
  assert.deepEqual([away.res.status, away.res.headers.get('cache-control'), away.body], [502, 'no-store', { erro: 'Não foi possível falar com o WhatsApp.' }]);
  for (const action of ['limpar', 'ignorar']) assert.equal((await post(`${path}/${action}`, {}, { base: alone.url })).res.status, 502, action);
  assert.equal(content.getText(c.messageId), SECRET_TEXT);
  assert.equal((await post(`${path}/ficha`, { obs: NOTE_TEXT }, { base: alone.url })).res.status, 200, 'a ficha não depende do worker');

  for (const server of [next, alone]) assert.doesNotMatch(server.logs(), /segredo-da-(conversa|ficha)/);
});
