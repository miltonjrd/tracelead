// "Exportações" and "Sistema" through /admin/api/, with a real worker behind the Next app.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clicks, clients, contacts, exports as exportRows, jobRuns, users } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { openContentStore } from '../../src/services/conversations/contentStore.js';
import { loadAuthState } from '../../src/services/whatsappAuthState.js';
import { seed, startNext } from './harness.js';

const TOKEN = 'token-do-sistema';
const dir = mkdtempSync(join(tmpdir(), 'tracelead-sys-'));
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
  await ctx.db.delete(exportRows);
  await ctx.db.delete(contacts);
  await ctx.db.delete(clicks);
  await ctx.db.delete(jobRuns);
});

const get = async (path: string, cookie: string | null = admin, base = next.url) => {
  const res = await fetch(`${base}/admin/api/${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  return { res, body: (await res.json()) as any };
};
const post = async (path: string, body: object = {}, opts: { cookie?: string | null; base?: string; origin?: string } = {}) => {
  const base = opts.base ?? next.url;
  const cookie = opts.cookie === undefined ? admin : opts.cookie;
  const res = await fetch(`${base}/admin/api/${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json', origin: opts.origin ?? base, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { res, body: (await res.json()) as any };
};

const store = () => `lojas/${ctx.client.id}`;
const client = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
const week = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`inicio_${i}`, '09:00'], [`fim_${i}`, '17:00']]).flat());

async function readyLead() {
  const at = Date.now() - 60_000;
  const [click] = await ctx.db.insert(clicks).values({ clientId: ctx.client.id, ref: 'ABC23', gclid: 'g1', createdAt: at - 60_000 }).returning();
  await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone: '+5511990000001', firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'anuncio', clickId: click!.id });
}

test('NAR-03 AC1: gerar o arquivo devolve a mensagem com contagens e lista novas', async () => {
  await readyLead();
  const first = await get(`${store()}/exportacoes`);
  assert.deepEqual([first.res.status, first.res.headers.get('cache-control'), first.body.caixas[0].prontos, first.body.arquivos], [200, 'no-store', 1, []]);
  const done = await post(`${store()}/exportacoes`, { tipo: 'lead' });
  assert.deepEqual([done.res.status, done.body.mensagem, done.body.caixas[0].prontos, done.body.arquivos.length], [200, 'Arquivo gerado. Baixe e envie no Google Ads.', 0, 1]);

  // NAR-03 AC4
  const marked = await post(`${store()}/exportacoes/${done.body.arquivos[0].arquivo}/importado`);
  assert.deepEqual([marked.res.status, marked.body.mensagem, marked.body.arquivos[0].status], [200, 'Arquivo marcado como importado.', 'Importado']);
  assert.deepEqual((await ctx.db.select().from(exportRows)).map((r) => r.status), ['importado']);
});

test('NAR-03 AC2: sem nada pronto responde a mensagem e não cria arquivo; tipo desconhecido é recusado', async () => {
  const none = await post(`${store()}/exportacoes`, { tipo: 'venda' });
  assert.deepEqual([none.res.status, none.body.mensagem], [200, 'Não há nada pronto para exportar.']);
  const bad = await post(`${store()}/exportacoes`, { tipo: 'tudo' });
  assert.deepEqual([bad.res.status, bad.body], [422, { erro: 'Tipo inválido' }]);
  assert.deepEqual(await ctx.db.select().from(exportRows), []);
});

test('NAR-03 AC8: salvar o Google Ads não devolve segredo, e voltar ao padrão remove a configuração', async () => {
  const saved = await post(`${store()}/sistema/google-ads`, { customerId: '111-222-3333', developerToken: 'SEGREDO-DEV', clientSecret: 'SEGREDO-CLIENT', refreshToken: 'SEGREDO-REFRESH', clientId: 'id-publico' });
  assert.deepEqual([saved.res.status, saved.body.mensagem], [200, 'Configuração do Google Ads salva.']);
  assert.equal((await client()).googleAdsRefreshToken, 'SEGREDO-REFRESH');
  const read = await get(`${store()}/sistema`);
  for (const body of [saved.body, read.body]) assert.doesNotMatch(JSON.stringify(body), /SEGREDO/);
  assert.deepEqual(read.body.googleAds.salvos, { developerToken: true, clientSecret: true, refreshToken: true });

  const cleared = await post(`${store()}/sistema/google-ads`, { limpar: '1' });
  assert.equal(cleared.body.mensagem, 'Configuração própria removida; o cliente volta a usar o padrão do servidor.');
  assert.equal((await client()).googleAdsRefreshToken, null);
});

test('NAR-03 AC5: a análise válida é gravada pelo worker e a recusada responde o motivo sem gravar', async () => {
  const refused = await post(`${store()}/sistema/conversas`, { ...week, modo: 'content', prazo: '30' });
  assert.deepEqual([refused.res.status, refused.body], [422, { erro: 'Marque que a loja autorizou guardar as conversas para ligar “Conteúdo”.' }]);
  assert.equal((await client()).conversationMode, ctx.client.conversationMode);

  const saved = await post(`${store()}/sistema/conversas`, { ...week, modo: 'content', aceite: '1', prazo: '30' });
  assert.deepEqual([saved.res.status, saved.body.mensagem, saved.body.conversas.modo, saved.body.conversas.autorizadoPor], [200, 'Análise de conversas salva. O novo modo vale para as mensagens a partir de agora.', 'content', 'admin']);
  const left = await post(`${store()}/sistema/conversas`, { ...week, modo: 'metrics', apagar: '1', prazo: '30' });
  assert.equal(left.body.mensagem, 'Análise de conversas salva. O texto e os áudios guardados desta loja foram apagados.');
});

test('NAR-03 AC10: desconectar desfaz o login e devolve o estado novo', async () => {
  const saved = await loadAuthState(ctx.db, ctx.client.id);
  saved.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Loja' };
  await saved.saveCreds();
  await ctx.sessions.connect(ctx.client.id);
  const sock = ctx.fake.last();
  const done = await post(`${store()}/sistema/whatsapp/desconectar`);
  assert.deepEqual([done.res.status, done.body.mensagem, done.body.whatsapp.estado, done.body.whatsapp.podeDesconectar], [200, 'WhatsApp desconectado.', 'desconectado', false]);
  assert.equal(sock.loggedOut, true);
});

test('NAR-03 AC11: o backup que termina bem responde concluído com a tabela, e o gasto que falha responde a falha', async () => {
  const backup = await post(`${store()}/sistema/backup`);
  assert.deepEqual([backup.res.status, backup.body.mensagem, backup.body.backups.map((r: any) => r.status)], [200, 'Concluído. Veja o resultado na tabela.', ['ok']]);
  // NAR-03 AC12: no credentials, so the sync fails.
  const spend = await post(`${store()}/sistema/gasto`);
  assert.deepEqual([spend.res.status, spend.body.erro, spend.body.mensagem, spend.body.gasto.execucoes.map((r: any) => r.status)], [200, 'Falhou. Veja o detalhe na tabela.', undefined, ['erro']]);
});

test('NAR-01 AC22: com o worker fora, Sistema abre como desconectado e as ações dele respondem 502 sem gravar', async () => {
  const read = await get(`${store()}/sistema`, admin, alone.url);
  assert.deepEqual([read.res.status, read.body.whatsapp.estado, read.body.whatsapp.saude], [200, 'desconectado', []]);
  const before = await client();
  for (const [path, body] of [['conversas', { ...week, modo: 'metrics', prazo: '45' }], ['whatsapp/desconectar', {}], ['backup', {}], ['gasto', {}]] as const) {
    const r = await post(`${store()}/sistema/${path}`, body, { base: alone.url });
    assert.deepEqual([r.res.status, r.body], [502, { erro: 'Não foi possível falar com o WhatsApp.' }], path);
  }
  assert.deepEqual(await client(), before);
  assert.deepEqual(await ctx.db.select().from(jobRuns), []);
});

const WRITES = ['exportacoes', 'exportacoes/x.csv/importado', 'sistema/conversas', 'sistema/google-ads', 'sistema/whatsapp/desconectar', 'sistema/backup', 'sistema/gasto'];

test('NAR-01 AC20: sem sessão de administrador, as telas, as ações, o CSV e o áudio são recusados sem dado de loja', async () => {
  const [lojista] = await ctx.db.select().from(users).where(eq(users.username, 'loja'));
  const other = `${SESSION_COOKIE}=${await createSession(ctx.db, lojista!.id)}`;
  await readyLead();
  for (const cookie of [null, other]) {
    for (const path of ['exportacoes', 'sistema']) {
      const r = await get(`${store()}/${path}`, cookie);
      assert.deepEqual([r.res.status, r.body], [401, { erro: 'Sessão inválida.' }], path);
    }
    for (const path of WRITES) {
      const r = await post(`${store()}/${path}`, { tipo: 'lead' }, { cookie });
      assert.deepEqual([r.res.status, r.body], [401, { erro: 'Sessão inválida.' }], path);
    }
    for (const url of [`/admin/c/${ctx.client.id}/exportacoes/x.csv`, `/admin/c/${ctx.client.id}/conversas/1/audio/1`]) {
      const res = await ctx.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
      assert.deepEqual([res.statusCode, res.headers.location], [303, cookie ? '/painel' : '/login'], url);
    }
  }
  assert.deepEqual(await ctx.db.select().from(exportRows), []);
  assert.deepEqual(await ctx.db.select().from(jobRuns), []);
});

test('NAR-01 AC21: loja que não existe responde 404, e a escrita de outra origem é recusada', async () => {
  for (const id of ['999', '01', 'abc']) {
    for (const path of ['exportacoes', 'sistema']) {
      const r = await get(`lojas/${id}/${path}`);
      assert.deepEqual([r.res.status, r.body.erro], [404, 'Loja não encontrada.'], `${id}/${path}`);
    }
    assert.equal((await post(`lojas/${id}/sistema/backup`)).res.status, 404, id);
  }
  assert.equal((await post(`${store()}/sistema/inexistente`)).res.status, 404);
  assert.equal((await post(`${store()}/sistema/backup`, {}, { origin: 'http://outro.exemplo' })).res.status, 403);
  assert.deepEqual(await ctx.db.select().from(jobRuns), []);
});
