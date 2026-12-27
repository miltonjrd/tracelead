import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { clients, contacts, funnelStages, readingOptions } from '../../src/db/schema.js';
import { form, login } from '../helpers.js';
import { listen, NEXT_PATHS, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
});
after(async () => {
  await proxy.stop();
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

/** One admin session for the file: the login route is rate limited. */
let session: Promise<string> | undefined;
const adminCookie = () => (session ??= login(ctx.app, 'admin', 'admin-pass-123'));

// Only Next's responses carry a nonce in the policy.
const call = async (path: string, withCookie = true) => {
  const res = await fetch(`${proxy.url}${path}`, { redirect: 'manual', headers: withCookie ? { cookie } : {} });
  await res.arrayBuffer();
  return { res, fromNext: /'nonce-/.test(res.headers.get('content-security-policy') ?? '') };
};

test('NPC-07 AC7: o proxy do harness leva /painel, /painel/api/ e /painel/whatsapp ao Next', async () => {
  for (const path of ['/painel', '/painel?q=ana', '/painel?', '/painel/api/contatos', '/painel/resultados', '/painel/funil', '/painel/whatsapp', '/_next/inexistente']) {
    assert.ok((await call(path)).fromNext, path);
  }
});

test('NPC-07 AC7: o proxy do harness leva os demais caminhos ao Fastify, diferenciando maiúsculas', async () => {
  for (const path of ['/painel/sem-resposta', '/painel/', '/painel/apix', '/painel/whatsapp/estado', '/static/app.css', '/health']) {
    assert.ok(!(await call(path)).fromNext, path);
  }
  for (const path of ['/PAINEL', '/Painel?q=1', '/PAINEL/WHATSAPP', '/painel/Whatsapp', '/painel/Resultados', '/painel/Funil', '/painel/API/contatos', '/_NEXT/x']) {
    assert.ok(!(await call(path)).fromNext, path);
  }
  const css = await call('/static/app.css', false);
  assert.equal(css.res.status, 200);
  assert.match(css.res.headers.get('content-type')!, /text\/css/);
});

test('NPC-07 AC7: a tela do Next abre com a sessão atrás do proxy do harness', async () => {
  const res = await fetch(`${proxy.url}/painel/whatsapp`, { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(await res.text(), new RegExp(`data-store="${ctx.client.id}"`));
});

test('NPS-06 AC7: os dois Caddyfiles levam /painel/resultados e /painel/funil ao Next, e /painel/sem-resposta continua no Fastify', async () => {
  for (const file of ['Caddyfile', 'Caddyfile.spike']) {
    const rule = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').match(/@next path_regexp (\S+)/)![1]!;
    assert.equal(rule, NEXT_PATHS.source.replace(/\\\//g, '/'), file);
    const next = new RegExp(rule);
    for (const path of ['/painel/resultados', '/painel/funil']) assert.ok(next.test(path), `${file} ${path}`);
    for (const path of ['/painel/sem-resposta', '/painel/resultados/x', '/painel/Resultados', '/painel/funil/1/excluir', '/painel/Funil']) assert.ok(!next.test(path), `${file} ${path}`);
  }
  assert.ok((await call('/painel/resultados?atalho=30')).fromNext);
  assert.ok((await call('/painel/funil')).fromNext);
  assert.ok(!(await call('/painel/sem-resposta')).fromNext);
});

test('NAD-01 AC15: os dois Caddyfiles levam as telas migradas do /admin ao Next, e o resto do /admin continua no Fastify', async () => {
  const moved = ['/admin', '/admin/api/lojas', '/admin/novo', '/admin/c/1', '/admin/c/1?semana=2026-01-05', '/admin/c/1/contatos', '/admin/c/1/contatos?filtro=todos', '/admin/c/1/vendas', '/admin/sem-resposta', '/admin/c/1/sem-resposta', '/admin/c/1/exportacoes', '/admin/c/1/sistema', '/admin/c/1/atendimento', '/admin/c/1/atendimento?atalho=7', '/admin/c/1/leituras', '/admin/c/1/leituras/opcoes', '/admin/c/1/conversas', '/admin/c/1/conversas?q=ana', '/admin/c/1/conversas/1', '/admin/c/1/conversas/1?pagina=2'];
  const kept = ['/admin/', '/admin/sem-resposta/', '/admin/Sem-resposta', '/admin/c/1/vendas/', '/admin/c/1/vendas/1', '/admin/c/1/contatos/', '/admin/c/1/Contatos', '/admin/c/1/contatos/1/origem', '/admin/c/1/', '/admin/c/1/atendimento/', '/admin/c/1/Atendimento', '/admin/c/1/leituras/', '/admin/c/1/Leituras', '/admin/c/1/leituras/opcoes/', '/admin/c/1/leituras/opcoes/novo', '/admin/C/1', '/admin/novo/', '/admin/Novo', '/ADMIN', '/Admin', '/admin/apix', '/admin/API/lojas', '/admin/sem-resposta/estado', '/admin/c/1/sistema/', '/admin/c/1/sistema/backup', '/admin/c/1/ativar', '/admin/c/1/desativar', '/admin/c/1/exportacoes/', '/admin/c/1/exportacoes/x.csv', '/admin/c/1/exportacoes/x.csv/importado', '/admin/c/1/conversas/', '/admin/c/1/Conversas', '/admin/c/1/conversas/1/audio/1', '/admin/c/1/conversas/1/', '/admin/c/1/conversas/1/ficha', '/admin/c/1/conversas/1/limpar', '/admin/c/1/conversas/1/ignorar'];
  for (const file of ['Caddyfile', 'Caddyfile.spike']) {
    const rule = new RegExp(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').match(/@next path_regexp (\S+)/)![1]!);
    for (const path of moved) assert.ok(rule.test(path.split('?')[0]!), `${file} ${path}`);
    for (const path of kept) assert.ok(!rule.test(path), `${file} ${path}`);
  }
  for (const path of moved) assert.ok((await call(path)).fromNext, path);
  for (const path of kept) assert.ok(!(await call(path)).fromNext, path);
});

test('NAD-02 AC15: o Fastify responde 404 à tela e à gravação antigas de "Novo cliente", sem criar nada', async () => {
  const admin = await adminCookie();
  const before = await ctx.db.select().from(clients);
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/admin/novo', headers: { cookie: admin } })).statusCode, 404);
  assert.equal((await ctx.app.inject({ method: 'POST', url: '/admin/novo', ...form(admin, { name: 'De fora' }) })).statusCode, 404);
  assert.deepEqual(await ctx.db.select().from(clients), before);
});

test('o Fastify responde 404 à tela e às ações antigas de Exportações, sem gravar', async () => {
  const admin = await adminCookie();
  const base = `/admin/c/${ctx.client.id}/exportacoes`;
  assert.equal((await ctx.app.inject({ method: 'GET', url: base, headers: { cookie: admin } })).statusCode, 404);
  for (const url of [base, `${base}/x.csv/importado`]) {
    assert.equal((await ctx.app.inject({ method: 'POST', url, ...form(admin, { tipo: 'lead' }) })).statusCode, 404, url);
  }
});

test('o Fastify responde 404 à tela e às ações antigas de Sistema, sem gravar', async () => {
  const admin = await adminCookie();
  const base = `/admin/c/${ctx.client.id}/sistema`;
  const before = await ctx.db.select().from(clients);
  assert.equal((await ctx.app.inject({ method: 'GET', url: base, headers: { cookie: admin } })).statusCode, 404);
  for (const action of ['conversas', 'google-ads', 'whatsapp/desconectar', 'backup', 'gasto']) {
    assert.equal((await ctx.app.inject({ method: 'POST', url: `${base}/${action}`, ...form(admin, { modo: 'metrics', customerId: '1' }) })).statusCode, 404, action);
  }
  assert.deepEqual(await ctx.db.select().from(clients), before);
});

test('o Fastify responde 404 às telas antigas de Atendimento, Leituras e Conversas', async () => {
  const admin = await adminCookie();
  for (const screen of ['atendimento', 'leituras', 'conversas']) {
    assert.equal((await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/${screen}`, headers: { cookie: admin } })).statusCode, 404, screen);
  }
});

test('o Fastify responde 404 à tela e às ações antigas das Opções da ficha, sem gravar', async () => {
  const admin = await adminCookie();
  const base = `/admin/c/${ctx.client.id}/leituras/opcoes`;
  const before = await ctx.db.select().from(readingOptions);
  assert.equal((await ctx.app.inject({ method: 'GET', url: base, headers: { cookie: admin } })).statusCode, 404);
  for (const path of ['novo', `${before[0]!.id}/renomear`, `${before[0]!.id}/ocultar`, `${before[0]!.id}/mostrar`]) {
    assert.equal((await ctx.app.inject({ method: 'POST', url: `${base}/${path}`, ...form(admin, { kind: 'motivo', name: 'De fora' }) })).statusCode, 404, path);
  }
  assert.deepEqual(await ctx.db.select().from(readingOptions), before);
});

test('o Fastify não tem mais o menu nem os botões Desativar e Reativar, e responde 404 em texto ao CSV e ao áudio de loja que não existe', async () => {
  const admin = await adminCookie();
  const before = await ctx.db.select().from(clients);
  for (const action of ['ativar', 'desativar']) {
    assert.equal((await ctx.app.inject({ method: 'POST', url: `/admin/c/${ctx.client.id}/${action}`, ...form(admin, {}) })).statusCode, 404, action);
  }
  assert.deepEqual(await ctx.db.select().from(clients), before);
  for (const url of ['/admin/c/999/exportacoes/x.csv', '/admin/c/999/conversas/1/audio/1']) {
    const res = await ctx.app.inject({ method: 'GET', url, headers: { cookie: admin } });
    assert.deepEqual([res.statusCode, res.body], [404, 'Cliente não encontrado'], url);
    assert.match(String(res.headers['content-type']), /text\/plain/, url);
  }
});

test('NAD-02 AC2: o Fastify responde 404 ao relatório antigo', async () => {
  const admin = await adminCookie();
  const talk = `/admin/c/${ctx.client.id}/conversas/1`;
  assert.equal((await ctx.app.inject({ method: 'GET', url: talk, headers: { cookie: admin } })).statusCode, 404, talk);
  for (const action of ['ficha', 'limpar', 'ignorar']) assert.equal((await ctx.app.inject({ method: 'POST', url: `${talk}/${action}`, ...form(admin, {}) })).statusCode, 404, action);
  assert.equal((await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}`, headers: { cookie: admin } })).statusCode, 404);
});

test('NAD-02 AC8: o Fastify responde 404 à tela e às ações antigas dos contatos do admin, sem gravar', async () => {
  const admin = await adminCookie();
  const [contact] = await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone: '+5511990000001', firstMessageAt: Date.now(), lastMessageAt: Date.now(), statusAt: Date.now(), origem: 'site' }).returning();
  const base = `/admin/c/${ctx.client.id}/contatos`;
  assert.equal((await ctx.app.inject({ method: 'GET', url: base, headers: { cookie: admin } })).statusCode, 404);
  for (const action of ['origem', 'ignorar']) {
    assert.equal((await ctx.app.inject({ method: 'POST', url: `${base}/${contact!.id}/${action}`, ...form(admin, { origem: 'maps' }) })).statusCode, 404, action);
  }
  assert.deepEqual(await ctx.db.select().from(contacts), [contact]);
});

test('NAD-02 AC10: o Fastify responde 404 à tela e às ações antigas das vendas do admin', async () => {
  const admin = await adminCookie();
  const base = `/admin/c/${ctx.client.id}/vendas`;
  assert.equal((await ctx.app.inject({ method: 'GET', url: base, headers: { cookie: admin } })).statusCode, 404);
  for (const url of [`${base}/1`, `${base}/1/excluir`]) assert.equal((await ctx.app.inject({ method: 'POST', url, ...form(admin, { valor: '1,00' }) })).statusCode, 404, url);
});

test('NAD-02 AC20: o Fastify responde 404 à página "Sem resposta" antiga e mantém a consulta do menu', async () => {
  const admin = await adminCookie();
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/admin/sem-resposta', headers: { cookie: admin } })).statusCode, 404);
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/admin/sem-resposta/estado', headers: { cookie: admin } })).statusCode, 200);
});

test('NPS-06 AC8: o Fastify responde 404 à rota antiga de Resultados', async () => {
  for (const url of ['/painel/resultados', '/painel/resultados?atalho=30']) {
    assert.equal((await ctx.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode, 404, url);
  }
});

test('NPS-06 AC8: o Fastify responde 404 à tela do Funil e a cada ação antiga dela, sem gravar', async () => {
  const stages = () => ctx.db.select().from(funnelStages);
  const before = await stages();
  const id = before[0]!.id;
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/painel/funil', headers: { cookie } })).statusCode, 404);
  for (const path of ['', '/modelo', `/${id}/renomear`, `/${id}/subir`, `/${id}/descer`, `/${id}/excluir`]) {
    const url = `/painel/funil${path}`;
    assert.equal((await ctx.app.inject({ method: 'POST', url, ...form(cookie, { nome: 'De fora' }) })).statusCode, 404, url);
  }
  assert.deepEqual(await stages(), before);
});
