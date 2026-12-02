import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, sessions as sessionRows, users } from '../../src/db/schema.js';
import { createSession, hashToken } from '../../src/services/auth.js';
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
