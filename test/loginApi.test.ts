import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { createUser } from '../src/services/accounts.js';
import { form, login, setup } from './helpers.js';

const JSON_REPLY = { accept: 'application/json' };

test('NLG AC3: o login responde o destino de cada usuário em JSON, com a sessão', async () => {
  const ctx = await setup();
  await createUser(ctx.db, { username: 'nova', password: 'nova-pass-123', role: 'client', clientId: ctx.client.id, mustChangePassword: true });
  for (const [username, password, destino] of [['admin', 'admin-pass-123', '/admin'], ['loja', 'loja-pass-123', '/painel'], ['nova', 'nova-pass-123', '/senha']] as const) {
    const res = await ctx.app.inject({ method: 'POST', url: '/login', ...form('', { username, password }, JSON_REPLY) });
    assert.deepEqual([res.statusCode, res.json()], [200, { destino }]);
    assert.match(String(res.headers['set-cookie']), /^sid=/);
  }
});

test('NLG AC4: o login recusado responde a mensagem em JSON, sem sessão', async () => {
  const ctx = await setup();
  const res = await ctx.app.inject({ method: 'POST', url: '/login', ...form('', { username: 'loja', password: 'errada-123' }, JSON_REPLY) });
  assert.deepEqual([res.statusCode, res.json()], [401, { erro: 'Usuário ou senha incorretos.' }]);
  assert.equal(res.headers['set-cookie'], undefined);
});

test('NLG AC10: a troca de senha responde a mensagem ou o destino em JSON', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const send = (current: string, next: string, confirm: string) => ctx.app.inject({ method: 'POST', url: '/senha', ...form(cookie, { current, next, confirm }, JSON_REPLY) });
  for (const [current, next, confirm, erro] of [
    ['errada-123', 'senha-nova-123', 'senha-nova-123', 'A senha atual está incorreta'],
    ['loja-pass-123', 'curta', 'curta', 'A nova senha precisa ter pelo menos 8 caracteres'],
    ['loja-pass-123', 'senha-nova-123', 'outra-coisa-1', 'A confirmação não confere com a nova senha.'],
    ['loja-pass-123', 'loja-pass-123', 'loja-pass-123', 'A nova senha precisa ser diferente da atual'],
  ] as const) {
    const res = await send(current, next, confirm);
    assert.deepEqual([res.statusCode, res.json()], [400, { erro }]);
  }
  const ok = await send('loja-pass-123', 'senha-nova-123', 'senha-nova-123');
  assert.deepEqual([ok.statusCode, ok.json()], [200, { destino: '/painel' }]);
});

test('NLG AC14: senha de outra origem responde 403', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const data = { current: 'loja-pass-123', next: 'senha-nova-123', confirm: 'senha-nova-123' };
  const res = await ctx.app.inject({ method: 'POST', url: '/senha', ...form(cookie, data, { ...JSON_REPLY, origin: 'https://outro.example' }) });
  assert.equal(res.statusCode, 403);
  await login(ctx.app, 'loja', 'loja-pass-123');
});

test('NLG AC3: a página de erro é mínima', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'admin', 'admin-pass-123');
  ctx.db.$client.exec('alter table clients rename to clients_gone');
  const res = await ctx.app.inject({ method: 'GET', url: '/admin/sem-resposta/estado', headers: { cookie } });
  assert.equal(res.statusCode, 500);
  assert.match(String(res.headers['content-type']), /^text\/html/);
  assert.match(String(res.headers['content-security-policy']), /script-src 'self'/);
  assert.match(res.body, /<h1>Algo deu errado<\/h1><p>Tente de novo\. Se continuar, avise o gestor\.<\/p>/);
  assert.doesNotMatch(res.body, /<script|<nav|<aside|<form/);
});

test('NLG AC1: o HTML e o HTMX antigos não existem mais', () => {
  const file = (path: string) => new URL(`../${path}`, import.meta.url);
  for (const path of ['src/views/layout.ts', 'src/views/alerts.ts', 'public/app.js', 'public/alerts.js']) assert.ok(!existsSync(file(path)), path);
  assert.doesNotMatch(readFileSync(file('package.json'), 'utf8') + readFileSync(file('package-lock.json'), 'utf8'), /htmx/);
  const sources = ['src', 'public', 'web/app', 'web/lib'].flatMap((dir) => readdirSync(file(dir), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|js|css)$/.test(f)).map((f) => `${dir}/${f}`));
  for (const path of sources) assert.doesNotMatch(readFileSync(file(path), 'utf8'), /htmx|hx-(get|post|target|swap)/, path);
});
