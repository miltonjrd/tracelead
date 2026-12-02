import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { login } from '../helpers.js';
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

// Only Next's responses carry a nonce in the policy.
const call = async (path: string, withCookie = true) => {
  const res = await fetch(`${proxy.url}${path}`, { redirect: 'manual', headers: withCookie ? { cookie } : {} });
  await res.arrayBuffer();
  return { res, fromNext: /'nonce-/.test(res.headers.get('content-security-policy') ?? '') };
};

test('NPC-07 AC7: o proxy do harness leva /painel, /painel/api/ e /painel/whatsapp ao Next', async () => {
  for (const path of ['/painel', '/painel?q=ana', '/painel?', '/painel/api/contatos', '/painel/resultados', '/painel/whatsapp', '/_next/inexistente']) {
    assert.ok((await call(path)).fromNext, path);
  }
});

test('NPC-07 AC7: o proxy do harness leva os demais caminhos ao Fastify, diferenciando maiúsculas', async () => {
  for (const path of ['/painel/funil', '/painel/sem-resposta', '/painel/', '/painel/apix', '/painel/whatsapp/estado', '/login', '/static/app.css', '/health']) {
    assert.ok(!(await call(path)).fromNext, path);
  }
  for (const path of ['/PAINEL', '/Painel?q=1', '/PAINEL/WHATSAPP', '/painel/Whatsapp', '/painel/Resultados', '/painel/API/contatos', '/_NEXT/x']) {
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

test('NPS-06 AC7: os dois Caddyfiles levam /painel/resultados ao Next, e /painel/sem-resposta continua no Fastify', async () => {
  for (const file of ['Caddyfile', 'Caddyfile.spike']) {
    const rule = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').match(/@next path_regexp (\S+)/)![1]!;
    assert.equal(rule, NEXT_PATHS.source.replace(/\\\//g, '/'), file);
    const next = new RegExp(rule);
    for (const path of ['/painel/resultados']) assert.ok(next.test(path), `${file} ${path}`);
    for (const path of ['/painel/sem-resposta', '/painel/resultados/x', '/painel/Resultados']) assert.ok(!next.test(path), `${file} ${path}`);
  }
  assert.ok((await call('/painel/resultados?atalho=30')).fromNext);
  assert.ok(!(await call('/painel/sem-resposta')).fromNext);
});

test('NPS-06 AC8: o Fastify responde 404 à rota antiga de Resultados', async () => {
  for (const url of ['/painel/resultados', '/painel/resultados?atalho=30']) {
    assert.equal((await ctx.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode, 404, url);
  }
});
