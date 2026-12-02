import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clients, contacts, sessions as sessionRows, users } from '../../src/db/schema.js';
import { createClient } from '../../src/services/accounts.js';
import { createSession, hashToken } from '../../src/services/auth.js';
import { listPanel, parsePanelQuery } from '../../src/services/panel.js';
import type { PanelDto } from '../../src/services/panelView.js';
import { login } from '../helpers.js';
import { seed, startNext } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const call = (path: string, cookie?: string) => fetch(`${next.url}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

/** A 401 in JSON, with nothing of a store and no redirect. */
async function assert401(res: Response) {
  assert.equal(res.status, 401);
  assert.match(res.headers.get('content-type')!, /^application\/json/);
  assert.equal(res.headers.get('location'), null);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.text();
  assert.deepEqual(Object.keys(JSON.parse(body)), ['erro']);
  assert.doesNotMatch(body, /Loja Teste|data-store/);
}

test('NPC-07 AC10: /painel/api/ sem sessão válida responde 401 em JSON, sem redirecionar', async () => {
  const path = '/painel/api/contatos';
  await assert401(await call(path));
  await assert401(await call(path, 'sid=desconhecido'));
  const expired = await createSession(ctx.db, ctx.user.id);
  await ctx.db.update(sessionRows).set({ expiresAt: Date.now() - 1 }).where(eq(sessionRows.tokenHash, hashToken(expired)));
  await assert401(await call(path, `sid=${expired}`));
  await assert401(await call(path, await login(ctx.app, 'admin', 'admin-pass-123')));
  const pending = `sid=${await createSession(ctx.db, ctx.user.id)}`;
  await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, ctx.user.id));
  try {
    await assert401(await call(path, pending));
  } finally {
    await ctx.db.update(users).set({ mustChangePassword: false }).where(eq(users.id, ctx.user.id));
  }
  const inactive = `sid=${await createSession(ctx.db, ctx.user.id)}`;
  await ctx.db.update(clients).set({ active: false }).where(eq(clients.id, ctx.client.id));
  try {
    await assert401(await call(path, inactive));
  } finally {
    await ctx.db.update(clients).set({ active: true }).where(eq(clients.id, ctx.client.id));
  }
  // The api's own subpaths and writes are covered the same way.
  await assert401(await call('/painel/api/contatos/novos'));
  const post = await fetch(`${next.url}${path}/1/venda`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: '{}' });
  await assert401(post);
});

test('NPC-07 AC10: com sessão de loja a API não responde 401 e as telas seguem como no spike', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  assert.notEqual((await call('/painel/api/contatos', cookie)).status, 401);
  const page = await call('/painel/whatsapp', cookie);
  assert.equal(page.status, 200);
  const anonymous = await call('/painel/whatsapp');
  assert.equal(anonymous.status, 303);
  assert.equal(anonymous.headers.get('location'), '/login');
});

test('NPC-07 AC11: a resposta 401 de /painel/api/ leva Cache-Control no-store e a CSP', async () => {
  const res = await call('/painel/api/contatos');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-security-policy') ?? '', /nonce-/);
});

// ---- the list ----

const DAY = 86_400_000;
let seq = 0;

/** An open contact of the store whose first message was `ago` ms before now. */
async function addContact(clientId: number, opts: { name?: string | null; ago?: number; origem?: (typeof contacts.$inferInsert)['origem']; status?: 'aberto' | 'vendeu' | 'nao_comprou' } = {}) {
  const at = Date.now() - (opts.ago ?? 60_000);
  const [row] = await ctx.db
    .insert(contacts)
    .values({
      clientId,
      phone: `+55119${String(++seq).padStart(8, '0')}`,
      name: opts.name ?? null,
      firstMessageAt: at,
      lastMessageAt: at,
      origem: opts.origem ?? 'anuncio',
      status: opts.status ?? 'aberto',
      statusAt: at,
    })
    .returning();
  return row!;
}

const get = async (path: string, cookie: string, extra: Record<string, string> = {}) =>
  fetch(`${next.url}${path}`, { redirect: 'manual', headers: { cookie, ...extra } });

test('NPC-01 AC3: a lista da API é a que listPanel devolve para a mesma consulta, e web/ não repete a regra de filtro', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const maria = await addContact(ctx.client.id, { name: 'Maria Souza', origem: 'site' });
  await addContact(ctx.client.id, { name: 'Pedro Lima', origem: 'maps' });
  const query = { q: 'maria', origem: 'site' };
  const res = await get(`/painel/api/contatos?q=maria&origem=site`, cookie);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type')!, /^application\/json/);
  const dto = (await res.json()) as PanelDto;
  const expected = await listPanel(ctx.db, ctx.client, dto.agora, parsePanelQuery(query));
  assert.deepEqual(dto.pendentes.map((r) => r.id), expected.pendentes.map((r) => r.contact.id));
  assert.deepEqual(dto.pendentes.map((r) => r.id), [maria.id]);
  assert.equal(dto.totalPendentes, expected.total);
  assert.deepEqual(dto.filtros, { q: 'maria', origem: 'site', etapa: '', de: '', ate: '' });
  assert.equal(dto.pendentes[0]!.titulo, 'Maria Souza');
  // The routes only call the services: no query builder of their own.
  for (const file of ['contatos/route.ts', 'contatos/novos/route.ts']) {
    const path = join(import.meta.dirname, '../../web/app/painel/api', file);
    if (existsSync(path)) assert.doesNotMatch(readFileSync(path, 'utf8'), /drizzle-orm|\blike\(|\bgte\(/);
  }
});

test('NPC-01 AC5: origem desconhecida, data inválida e página fora do intervalo seguem parsePanelQuery, sem erro', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const raw = { origem: 'marte', de: '2026-13-45', ate: 'ontem', pagina: '999', por: '7', etapa: 'x' };
  const res = await get(`/painel/api/contatos?${new URLSearchParams(raw)}`, cookie);
  assert.equal(res.status, 200);
  const dto = (await res.json()) as PanelDto;
  const expected = await listPanel(ctx.db, ctx.client, dto.agora, parsePanelQuery(raw));
  assert.equal(dto.pagina, expected.page);
  assert.equal(dto.paginas, expected.pages);
  assert.equal(dto.porPagina, 15);
  assert.deepEqual(dto.filtros, { q: '', origem: '', etapa: '', de: '', ate: '' });
  assert.equal(dto.totalPendentes, expected.total);
});

test('NPC-07 AC4: a API lê a loja só da sessão e ignora o id de loja enviado pelo navegador', async () => {
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  const secret = await addContact(other.id, { name: 'Segredo da Outra' });
  await addContact(ctx.client.id, { name: 'Contato Da Loja' });
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const res = await get(`/painel/api/contatos?clientId=${other.id}&client_id=${other.id}&loja=${other.id}`, cookie, {
    'x-client-id': String(other.id),
    'x-store-id': String(other.id),
  });
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.doesNotMatch(text, /Segredo da Outra/);
  assert.ok(!(JSON.parse(text) as PanelDto).pendentes.some((r) => r.id === secret.id));
  assert.match(text, /Contato Da Loja/);
});

test('NPC-07 AC11: a lista da API leva Cache-Control no-store', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  assert.equal((await get('/painel/api/contatos', cookie)).headers.get('cache-control'), 'no-store');
});

// ---- the count of new contacts ----

test('NPC-04 AC8: a consulta de contatos novos responde só a contagem, com os filtros e a loja da sessão', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const other = await createClient(ctx.db, { name: 'Loja Vizinha' });
  const since = Date.now() - 30_000;
  await addContact(ctx.client.id, { name: 'Novidade Antiga', ago: 60_000 });
  await addContact(ctx.client.id, { name: 'Novidade Um', ago: 10_000, origem: 'site' });
  await addContact(ctx.client.id, { name: 'Novidade Dois', ago: 5_000, origem: 'maps' });
  await addContact(other.id, { name: 'Novidade Alheia', ago: 5_000 });

  const res = await get(`/painel/api/contatos/novos?q=novidade&desde=${since}&clientId=${other.id}`, cookie);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { novos: 2 });
  assert.deepEqual(await (await get(`/painel/api/contatos/novos?q=novidade&origem=site&desde=${since}`, cookie)).json(), { novos: 1 });
  // Without a usable `desde` nothing is new: counting from zero would announce the whole list.
  for (const query of ['', '?desde=', '?desde=ontem', '?desde=-1']) {
    assert.deepEqual(await (await get(`/painel/api/contatos/novos${query}`, cookie)).json(), { novos: 0 }, query);
  }
  assert.equal((await get(`/painel/api/contatos/novos?desde=${since}`, '')).status, 401);
});
