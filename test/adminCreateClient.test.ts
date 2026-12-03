import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clients, users } from '../src/db/schema.js';
import { createStore, siteSnippet } from '../src/services/adminActions.js';
import { storesView } from '../src/services/adminView.js';
import { form, login, setup } from './helpers.js';

test('admin cria cliente com login pelo painel', async () => {
  const ctx = await setup();
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const store = await login(ctx.app, 'loja', 'loja-pass-123');

  // The screen and who may open it are in `web/adminNewStore.test.ts` and `web/adminAccess.test.ts`.
  const res = await createStore(ctx.db, { name: 'Padaria Nova', timezone: 'America/Sao_Paulo', adsCustomerId: '111-222-3333', whatsappMode: 'baileys', username: 'Padaria' });
  assert.ok(res.ok);
  const [created] = (await ctx.db.select().from(clients)).filter((c) => c.name === 'Padaria Nova');
  assert.ok(created);
  assert.equal(created.googleAdsCustomerId, '1112223333');
  const snippet = siteSnippet('http://localhost', created.publicKey);
  assert.ok(snippet.includes(created.publicKey) && snippet.includes('/t.js'));
  const user = (await ctx.db.select().from(users)).find((u) => u.username === 'padaria');
  assert.equal(user?.role, 'client');
  assert.equal(user?.clientId, created.id);
  assert.ok(await login(ctx.app, 'padaria', res.login!.password));
});

test('admin: nome vazio, usuário repetido e fuso inválido voltam ao formulário', async () => {
  const ctx = await setup();
  const before = (await ctx.db.select().from(clients)).length;
  for (const data of [{ name: '' }, { name: 'X', username: 'loja' }, { name: 'X', timezone: 'Marte/Olimpo' }]) {
    const res = await createStore(ctx.db, data);
    assert.ok(!res.ok && res.erro);
  }
  assert.equal((await ctx.db.select().from(clients)).length, before);
});

test('cliente criado pelo admin é obrigado a trocar a senha no primeiro acesso', async () => {
  const ctx = await setup();
  const res = await createStore(ctx.db, { name: 'Nova Loja', username: 'nova' });
  assert.ok(res.ok);
  const temp = res.login!.password;
  const cookie = await login(ctx.app, 'nova', temp);

  const blocked = await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie } });
  assert.equal(blocked.statusCode, 303);
  assert.equal(blocked.headers.location, '/senha');
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/senha', headers: { cookie } })).statusCode, 200);

  const bad = [
    { current: 'errada-123', next: 'senha-nova-123', confirm: 'senha-nova-123' },
    { current: temp, next: 'curta', confirm: 'curta' },
    { current: temp, next: 'senha-nova-123', confirm: 'outra-coisa-1' },
    { current: temp, next: temp, confirm: temp },
  ];
  for (const data of bad) {
    const r = await ctx.app.inject({ method: 'POST', url: '/senha', ...form(cookie, data) });
    assert.equal(r.statusCode, 400);
  }
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie } })).statusCode, 303);

  const ok = await ctx.app.inject({ method: 'POST', url: '/senha', ...form(cookie, { current: temp, next: 'senha-nova-123', confirm: 'senha-nova-123' }) });
  assert.equal(ok.statusCode, 303);
  assert.equal(ok.headers.location, '/painel');
  assert.notEqual((await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie } })).headers.location, '/senha');
  await login(ctx.app, 'nova', 'senha-nova-123');
  const old = await ctx.app.inject({ method: 'POST', url: '/login', ...form('', { username: 'nova', password: temp }) });
  assert.equal(old.statusCode, 401);
});

test('login de cliente novo cai direto na troca de senha', async () => {
  const ctx = await setup();
  const res = await createStore(ctx.db, { name: 'Loja Z', username: 'lojaz' });
  assert.ok(res.ok);
  const temp = res.login!.password;
  const r = await ctx.app.inject({ method: 'POST', url: '/login', ...form('', { username: 'lojaz', password: temp }) });
  assert.equal(r.statusCode, 303);
  assert.equal(r.headers.location, '/senha');
});

test('admin desativa e reativa cliente', async () => {
  const ctx = await setup();
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const store = await login(ctx.app, 'loja', 'loja-pass-123');
  const id = ctx.client.id;
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie: store } })).statusCode, 200);

  const off = await ctx.app.inject({ method: 'POST', url: `/admin/c/${id}/desativar`, ...form(admin, {}) });
  assert.equal(off.statusCode, 303);
  const after = await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie: store } });
  assert.equal(after.statusCode, 303);
  assert.equal(after.headers.location, '/login');
  const denied = await ctx.app.inject({ method: 'POST', url: '/login', ...form('', { username: 'loja', password: 'loja-pass-123' }) });
  assert.equal(denied.statusCode, 401);
  const click = await ctx.app.inject({
    method: 'POST',
    url: '/click',
    payload: JSON.stringify({ k: ctx.client.publicKey, ref: 'ABC23' }),
    headers: { 'content-type': 'text/plain' },
  });
  assert.equal(click.statusCode, 404);
  // What the list marks "Desativado"; the screen itself is in `web/adminStores.test.ts`.
  assert.deepEqual((await storesView(ctx.db)).lojas.map((l) => [l.id, l.ativa]), [[id, false]]);

  await ctx.app.inject({ method: 'POST', url: `/admin/c/${id}/ativar`, ...form(admin, {}) });
  assert.ok(await login(ctx.app, 'loja', 'loja-pass-123'));
});
