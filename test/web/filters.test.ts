import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createStage, deleteStage } from '../../src/services/funnel.js';
import { login } from '../helpers.js';
import { encodeFilters, filtersCookieName } from '../../web/lib/filters.js';
import { seed, startNext } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let sid: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  sid = await login(ctx.app, 'loja', 'loja-pass-123');
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const mine = () => filtersCookieName(ctx.client.id);
/** The browser writes the cookie value percent-encoded. */
const saved = (value: string, name = mine()) => `${name}=${encodeURIComponent(value)}`;
const open = (path: string, ...cookies: string[]) =>
  fetch(`${next.url}${path}`, { redirect: 'manual', headers: { cookie: [sid, ...cookies].join('; ') } });

test('NPC-03 AC3: /painel sem nenhum parâmetro e com filtros guardados responde 307 para /painel com os filtros', async () => {
  const res = await open('/painel', saved('q=ana&origem=site&por=50'));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), '/painel?q=ana&origem=site&por=50');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('NPC-03 AC3: a busca com espaço, acento e símbolo vai ao endereço como foi guardada', async () => {
  const res = await open('/painel', saved(encodeFilters({ q: 'João & 50%' })));
  assert.equal(res.status, 307);
  assert.equal(new URL(res.headers.get('location')!, 'http://x').searchParams.get('q'), 'João & 50%');
});

test('NPC-03 AC3: com qualquer parâmetro, inclusive vazio, o /painel não redireciona', async () => {
  const cookie = saved('q=ana');
  for (const path of ['/painel?q=', '/painel?pagina=2', '/painel?origem=site', '/painel?x=1']) {
    const res = await open(path, cookie);
    assert.notEqual(res.status, 307, path);
    assert.equal(res.headers.get('location'), null, path);
  }
});

test('NPC-03 AC3: sem filtros guardados, ou guardados vazios, o /painel não redireciona', async () => {
  for (const cookies of [[], [saved('')], [saved('pagina=3&origem=inexistente')], [`${mine()}=`]]) {
    const res = await open('/painel', ...cookies);
    assert.notEqual(res.status, 307, cookies.join());
  }
});

test('NPC-03 AC3: só os filtros que valem vão ao endereço, e a etapa excluída fica de fora', async () => {
  const stage = await createStage(ctx.db, ctx.client.id, 'Etapa de teste');
  const alive = await open('/painel', saved(`q=ana&etapa=${stage.id}&origem=lixo`));
  assert.equal(alive.headers.get('location'), `/painel?q=ana&etapa=${stage.id}`);
  await deleteStage(ctx.db, ctx.client.id, stage.id);
  const gone = await open('/painel', saved(`q=ana&etapa=${stage.id}`));
  assert.equal(gone.headers.get('location'), '/painel?q=ana');
  const only = await open('/painel', saved(`etapa=${stage.id}`));
  assert.notEqual(only.status, 307);
});

test('NPC-03 AC5: o cookie de outra loja não é aplicado', async () => {
  const res = await open('/painel', saved('q=ana', filtersCookieName(ctx.client.id + 1)));
  assert.notEqual(res.status, 307);
});

test('NPC-03 AC3: sem sessão válida o /painel segue para /login mesmo com filtros guardados', async () => {
  const res = await fetch(`${next.url}/painel`, { redirect: 'manual', headers: { cookie: saved('q=ana') } });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/login');
});
