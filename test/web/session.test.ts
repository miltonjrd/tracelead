import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, sessions as sessionRows, funnelStages, users } from '../../src/db/schema.js';
import { createSession, hashToken, SESSION_TTL_MS } from '../../src/services/auth.js';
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

const open = (cookie?: string) => fetch(`${next.url}/painel/whatsapp`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

/** The page answered with a redirect and nothing about the store. */
async function assertSentTo(res: Response, to: string) {
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), to);
  assert.doesNotMatch(await res.text(), /data-store|<h1>/);
}

test('C5: o cookie do login do Fastify abre a tela do Next', async () => {
  const res = await open(await login(ctx.app, 'loja', 'loja-pass-123'));
  assert.equal(res.status, 200);
  assert.match(await res.text(), new RegExp(`data-store="${ctx.client.id}"`));
});

test('C6: sem sessão válida o Next manda para /login sem dados da loja', async () => {
  await assertSentTo(await open(), '/login');
  await assertSentTo(await open('sid=desconhecido'), '/login');
  const expired = await createSession(ctx.db, ctx.user.id);
  await ctx.db.update(sessionRows).set({ expiresAt: Date.now() - 1 }).where(eq(sessionRows.tokenHash, hashToken(expired)));
  await assertSentTo(await open(`sid=${expired}`), '/login');
  const inactive = await createSession(ctx.db, ctx.user.id);
  await ctx.db.update(clients).set({ active: false }).where(eq(clients.id, ctx.client.id));
  try {
    await assertSentTo(await open(`sid=${inactive}`), '/login');
  } finally {
    await ctx.db.update(clients).set({ active: true }).where(eq(clients.id, ctx.client.id));
  }
});

test('C7: admin é mandado para /admin', async () => {
  await assertSentTo(await open(await login(ctx.app, 'admin', 'admin-pass-123')), '/admin');
});

test('C8: quem precisa trocar a senha é mandado para /senha', async () => {
  const cookie = `sid=${await createSession(ctx.db, ctx.user.id)}`;
  await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, ctx.user.id));
  try {
    await assertSentTo(await open(cookie), '/senha');
  } finally {
    await ctx.db.update(users).set({ mustChangePassword: false }).where(eq(users.id, ctx.user.id));
  }
});

const sidCookie = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith('sid='));

test('C9: o pedido que renova a sessão reenvia o cookie com os atributos do Fastify', async () => {
  const token = await createSession(ctx.db, ctx.user.id, Date.now() - 2 * 60 * 60 * 1000);
  const res = await open(`sid=${token}`);
  assert.equal(res.status, 200);
  const cookie = sidCookie(res)!;
  assert.ok(cookie.startsWith(`sid=${token};`));
  for (const attr of [/; Path=\/(;|$)/i, /; HttpOnly/i, /; SameSite=lax/i, /; Max-Age=604800/i]) assert.match(cookie, attr);
  assert.doesNotMatch(cookie, /; Secure/i);
  const [row] = await ctx.db.select().from(sessionRows).where(eq(sessionRows.tokenHash, hashToken(token)));
  assert.ok(row!.expiresAt > Date.now() + SESSION_TTL_MS - 60_000);
  assert.equal(sidCookie(await open(`sid=${token}`)), undefined, 'sem renovação, sem cookie novo');

  const https = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'https://loja.exemplo' });
  try {
    const old = await createSession(ctx.db, ctx.user.id, Date.now() - 2 * 60 * 60 * 1000);
    const secure = await fetch(`${https.url}/painel/whatsapp`, { headers: { cookie: `sid=${old}` } });
    assert.match(sidCookie(secure)!, /; Secure/i);
  } finally {
    await https.stop();
  }
});

test('C10: depois do logout no Fastify o mesmo cookie vai para /login', async () => {
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  assert.equal((await open(cookie)).status, 200);
  assert.equal((await ctx.app.inject({ method: 'POST', url: '/logout', headers: { cookie } })).statusCode, 303);
  await assertSentTo(await open(cookie), '/login');
});

test('C3: 100 pedidos que gravam, com o worker gravando junto, não dão banco ocupado', async () => {
  const old = Date.now() - 2 * 60 * 60 * 1000;
  const tokens: string[] = [];
  for (let i = 0; i < 100; i++) tokens.push(await createSession(ctx.db, ctx.user.id, old));
  let done = false;
  let workerWrites = 0;
  const writer = (async () => {
    const [stage] = await ctx.db.select().from(funnelStages).limit(1);
    while (!done) {
      await ctx.db.update(funnelStages).set({ name: `etapa ${++workerWrites}` }).where(eq(funnelStages.id, stage!.id));
      await new Promise((r) => setImmediate(r));
    }
  })();
  const results = await Promise.all(tokens.map((t) => open(`sid=${t}`).then(async (r) => (await r.text(), r.status))));
  done = true;
  await writer;
  assert.deepEqual([...new Set(results)], [200]);
  assert.ok(workerWrites > 100, `o worker gravou ${workerWrites} vezes durante os pedidos`);
  for (const t of tokens) {
    const [row] = await ctx.db.select().from(sessionRows).where(eq(sessionRows.tokenHash, hashToken(t)));
    assert.ok(row!.renewedAt > old, 'cada pedido gravou a renovação');
  }
  assert.doesNotMatch(next.logs(), /SQLITE_BUSY|database is locked/);
});

const list = (cookie?: string, query = '') => fetch(`${next.url}/painel${query}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

test('NPC-07 AC1: /painel sem sessão válida manda para /login sem dados da loja', async () => {
  for (const query of ['', '?q=ana']) {
    await assertSentTo(await list(undefined, query), '/login');
    await assertSentTo(await list('sid=desconhecido', query), '/login');
  }
  const expired = await createSession(ctx.db, ctx.user.id);
  await ctx.db.update(sessionRows).set({ expiresAt: Date.now() - 1 }).where(eq(sessionRows.tokenHash, hashToken(expired)));
  await assertSentTo(await list(`sid=${expired}`), '/login');
  const inactive = await createSession(ctx.db, ctx.user.id);
  await ctx.db.update(clients).set({ active: false }).where(eq(clients.id, ctx.client.id));
  try {
    await assertSentTo(await list(`sid=${inactive}`), '/login');
  } finally {
    await ctx.db.update(clients).set({ active: true }).where(eq(clients.id, ctx.client.id));
  }
});

test('NPC-07 AC2: admin em /painel é mandado para /admin', async () => {
  await assertSentTo(await list(await login(ctx.app, 'admin', 'admin-pass-123')), '/admin');
});

test('NPC-07 AC3: quem precisa trocar a senha é mandado de /painel para /senha', async () => {
  const cookie = `sid=${await createSession(ctx.db, ctx.user.id)}`;
  await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, ctx.user.id));
  try {
    await assertSentTo(await list(cookie), '/senha');
  } finally {
    await ctx.db.update(users).set({ mustChangePassword: false }).where(eq(users.id, ctx.user.id));
  }
});
