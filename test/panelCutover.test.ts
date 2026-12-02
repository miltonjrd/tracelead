import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, sales } from '../src/db/schema.js';
import { form, login, setup } from './helpers.js';
import { addContact } from './resultsSeed.js';

test('NPC-07 AC8: o Fastify responde 404 a GET /painel e às cinco ações de contato, sem gravar nada', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const id = await addContact(ctx.db, ctx.client, '2026-11-28');
  const snapshot = async () => [await ctx.db.select().from(contacts).where(eq(contacts.id, id)), await ctx.db.select().from(sales)];
  const before = await snapshot();
  for (const url of ['/painel', '/painel?q=ana']) {
    for (const headers of [{ cookie }, {}]) assert.equal((await ctx.app.inject({ method: 'GET', url, headers })).statusCode, 404, url);
  }
  for (const [acao, body] of [['venda', { valor: '150' }], ['nao-comprou', {}], ['reabrir', {}], ['etapa', { etapa: '' }], ['origem', { origem: 'site' }]] as const) {
    const url = `/painel/contatos/${id}/${acao}`;
    for (const extra of [{}, { 'hx-request': 'true' }]) assert.equal((await ctx.app.inject({ method: 'POST', url, ...form(cookie, body, extra) })).statusCode, 404, url);
  }
  assert.deepEqual(await snapshot(), before);
  // The screens not yet moved keep answering.
  for (const url of ['/painel/funil', '/painel/whatsapp', '/painel/sem-resposta']) {
    assert.equal((await ctx.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode, 200, url);
  }
});

test('NPS-06 AC8: o Fastify responde 404 à tela de Resultados, com ou sem período e sessão, e o menu segue apontando para ela', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  for (const url of ['/painel/resultados', '/painel/resultados?atalho=30', '/painel/resultados?de=2026-11-01&ate=2026-11-10']) {
    for (const headers of [{ cookie }, {}]) assert.equal((await ctx.app.inject({ method: 'GET', url, headers })).statusCode, 404, url);
  }
  const funnel = await ctx.app.inject({ method: 'GET', url: '/painel/funil', headers: { cookie } });
  assert.match(funnel.body, /href="\/painel\/resultados">Resultados<\/a>/);
});
