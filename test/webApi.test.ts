import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { createSession } from '../src/services/auth.js';
import { guardWrite, json, storeFromRequest } from '../web/lib/api.js';
import { setup } from './helpers.js';

const BODY = { 'content-type': 'application/json' };
const post = (headers: Record<string, string>) => new Request('http://127.0.0.1:3000/painel/api/contatos/1/venda', { method: 'POST', headers, body: '{}' });

async function asUser(username: string) {
  const ctx = await setup();
  const [user] = await ctx.db.select().from(users).where(eq(users.username, username));
  return { ...ctx, user: user!, cookie: (token: string) => new Request('http://x/painel/api/contatos', { headers: { cookie: `a=b; sid=${token}; c=d` } }) };
}

async function assert401(res: Client401) {
  assert.ok(res instanceof Response);
  assert.equal(res.status, 401);
  assert.match(res.headers.get('content-type')!, /^application\/json/);
  assert.equal(res.headers.get('location'), null, 'sem redirecionar');
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['erro']);
}
type Client401 = Awaited<ReturnType<typeof storeFromRequest>>;

test('NPC-07 AC4: storeFromRequest devolve a loja da sessão e ignora o id de loja do pedido', async () => {
  const { db, client, user, cookie } = await asUser('loja');
  const token = await createSession(db, user.id);
  const req = cookie(token);
  const other = new Request('http://x/painel/api/contatos?clientId=999&loja=999', { headers: { cookie: `sid=${token}`, 'x-client-id': '999' } });
  for (const r of [req, other]) {
    const found = await storeFromRequest(r, db);
    assert.ok(!(found instanceof Response));
    assert.equal((found as { id: number }).id, client.id);
  }
});

test('NPC-07 AC10: storeFromRequest responde 401 em JSON, sem redirecionar, sem cookie, com token desconhecido, de admin ou com troca de senha pendente', async () => {
  const { db, user } = await asUser('loja');
  await assert401(await storeFromRequest(new Request('http://x/painel/api/contatos'), db));
  await assert401(await storeFromRequest(new Request('http://x/painel/api/contatos', { headers: { cookie: 'sid=desconhecido' } }), db));
  const admin = (await db.select().from(users).where(eq(users.username, 'admin')))[0]!;
  await assert401(await storeFromRequest(new Request('http://x/painel/api/contatos', { headers: { cookie: `sid=${await createSession(db, admin.id)}` } }), db));
  const token = await createSession(db, user.id);
  await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, user.id));
  await assert401(await storeFromRequest(new Request('http://x/painel/api/contatos', { headers: { cookie: `sid=${token}` } }), db));
});

test('NPC-07 AC11: json() põe Cache-Control no-store, com o status pedido', async () => {
  const ok = json({ a: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ok.json(), { a: 1 });
  const bad = json({ erro: 'x' }, 422);
  assert.equal(bad.status, 422);
  assert.equal(bad.headers.get('cache-control'), 'no-store');
});

test('NPC-02 AC13: guardWrite deixa passar Origin do mesmo host com corpo JSON, pelo host ou por x-forwarded-host', () => {
  assert.equal(guardWrite(post({ ...BODY, origin: 'http://loja.exemplo', host: 'loja.exemplo' })), null);
  assert.equal(guardWrite(post({ ...BODY, origin: 'https://loja.exemplo', host: '127.0.0.1:3000', 'x-forwarded-host': 'loja.exemplo' })), null);
  assert.equal(guardWrite(post({ 'content-type': 'application/json; charset=utf-8', origin: 'http://loja.exemplo', host: 'loja.exemplo' })), null);
});

test('NPC-02 AC13: guardWrite responde 403 sem Origin, com Origin de outro host ou sem corpo JSON', async () => {
  const refused = [
    post({ ...BODY, host: 'loja.exemplo' }),
    post({ ...BODY, origin: 'https://outro.exemplo', host: 'loja.exemplo' }),
    post({ ...BODY, origin: 'https://loja.exemplo', host: '127.0.0.1:3000', 'x-forwarded-host': 'outro.exemplo' }),
    post({ ...BODY, origin: 'https://loja.exemplo.outro.com', host: 'loja.exemplo' }),
    post({ ...BODY, origin: 'null', host: 'loja.exemplo' }),
    post({ origin: 'http://loja.exemplo', host: 'loja.exemplo' }),
    post({ 'content-type': 'application/x-www-form-urlencoded', origin: 'http://loja.exemplo', host: 'loja.exemplo' }),
    post({ 'content-type': 'multipart/form-data; boundary=x', origin: 'http://loja.exemplo', host: 'loja.exemplo' }),
    post({ 'content-type': 'text/plain', origin: 'http://loja.exemplo', host: 'loja.exemplo' }),
  ];
  for (const req of refused) {
    const res = guardWrite(req);
    assert.equal(res?.status, 403);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
});
