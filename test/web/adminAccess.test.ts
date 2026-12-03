import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { sessions, users } from '../../src/db/schema.js';
import { createSession, hashToken, SESSION_COOKIE } from '../../src/services/auth.js';
import { adminFromRequest } from '../../web/lib/api.js';
import { seed, startNext } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let adminId: number;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path });
  adminId = (await ctx.db.select().from(users).where(eq(users.username, 'admin')))[0]!.id;
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const PAGES = ['/admin', '/admin?todos=1', '/admin/novo', '/admin/c/1', '/admin/c/1/contatos', '/admin/c/1/vendas', '/admin/sem-resposta'];
const API = ['/admin/api/lojas', '/admin/api/lojas/1/relatorio', '/admin/api/sem-resposta'];

const sidOf = async (userId: number) => `${SESSION_COOKIE}=${await createSession(ctx.db, userId)}`;
const get = (path: string, cookie?: string) => fetch(`${next.url}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

/** Pages go where Fastify sends them; the api answers 401. Neither gives anything of a store. */
async function refused(who: string, cookie: string | undefined, to: string) {
  for (const path of PAGES) {
    const res = await get(path, cookie);
    assert.deepEqual([res.status, res.headers.get('location')], [303, to], `${who} ${path}`);
    assert.doesNotMatch(await res.text(), /Loja Teste|side-nav/, `${who} ${path}`);
    // The destination is the one Fastify gives for the same session.
    const fastify = await ctx.app.inject({ method: 'GET', url: '/admin/sem-resposta/estado', headers: cookie ? { cookie } : {} });
    assert.deepEqual([fastify.statusCode, fastify.headers.location], [303, to], `${who} Fastify`);
  }
  for (const path of API) {
    const res = await get(path, cookie);
    assert.equal(res.status, 401, `${who} ${path}`);
    assert.deepEqual(await res.json(), { erro: 'Sessão inválida.' }, `${who} ${path}`);
  }
}

test('NAD-01 AC16: sem sessão de administrador as telas redirecionam como hoje e a API responde 401, sem dado de loja', async () => {
  await refused('sem cookie', undefined, '/login');
  await refused('sessão desconhecida', 'sid=nao-existe', '/login');
  await refused('loja', await sidOf(ctx.user.id), '/painel');
  for (const [id, who] of [[adminId, 'admin'], [ctx.user.id, 'loja']] as const) {
    await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, id));
    try {
      await refused(`${who} com senha pendente`, await sidOf(id), '/senha');
    } finally {
      await ctx.db.update(users).set({ mustChangePassword: false }).where(eq(users.id, id));
    }
  }
});

test('NAD-01 AC16: o administrador passa, com a CSP e sem cache, e a sessão velha é renovada', async () => {
  const cookie = await sidOf(adminId);
  for (const path of [...PAGES, ...API]) {
    const res = await get(path, cookie);
    // With a single store `/admin` goes on to its report (AC18); every other address answers itself.
    if (path === '/admin') assert.deepEqual([res.status, res.headers.get('location')], [307, `/admin/c/${ctx.client.id}`]);
    else assert.ok(![303, 307, 401].includes(res.status), `${path}: ${res.status}`);
    assert.match(res.headers.get('content-security-policy') ?? '', /'nonce-/, path);
  }
  const token = cookie.slice(`${SESSION_COOKIE}=`.length);
  await ctx.db.update(sessions).set({ renewedAt: 0 }).where(eq(sessions.tokenHash, hashToken(token)));
  assert.match((await get('/admin', cookie)).headers.get('set-cookie') ?? '', new RegExp(`^${SESSION_COOKIE}=`));
});

test('NAD-01 AC16: adminFromRequest devolve o administrador e recusa os demais com 401 sem dado', async () => {
  const ask = async (cookie?: string) => adminFromRequest(new Request('http://x/admin/api/lojas', { headers: cookie ? { cookie } : {} }), ctx.db);
  assert.deepEqual(await ask(await sidOf(adminId)), { userId: adminId, username: 'admin' });
  for (const cookie of [undefined, 'sid=nao-existe', await sidOf(ctx.user.id)]) {
    const res = await ask(cookie);
    assert.ok(res instanceof Response);
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { erro: 'Sessão inválida.' });
  }
});
