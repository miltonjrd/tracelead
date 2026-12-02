// The results screen and its api, against the production build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createClient } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { localDate, addDays } from '../../src/lib/time.js';
import { loadResults, type ResultsDto } from '../../src/services/resultsDto.js';
import { addContact, addSale, TZ } from '../resultsSeed.js';
import { seed, startNext } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  cookie = `sid=${await createSession(ctx.db, ctx.user.id)}`;
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const day = (back: number) => addDays(localDate(Date.now(), TZ), -back);
const get = (path: string, headers: Record<string, string> = { cookie }) => fetch(`${next.url}${path}`, { redirect: 'manual', headers });
const card = (dto: ResultsDto, rotulo: string) => dto.cartoes.find((c) => c.rotulo === rotulo)?.valor;

test('NPS-01 AC3: a API de Resultados devolve o que loadResults devolve, e web/ não repete as regras', async () => {
  const sold = await addContact(ctx.db, ctx.client, day(2), { status: 'vendeu', origem: 'site' });
  await addSale(ctx.db, ctx.client, sold, day(2), 12_300);
  await addContact(ctx.db, ctx.client, day(20));
  for (const query of ['', '?atalho=30', `?de=${day(25)}&ate=${day(10)}`, `?de=${day(1)}&ate=${day(5)}`]) {
    const res = await get(`/painel/api/resultados${query}`);
    assert.equal(res.status, 200, query);
    assert.match(res.headers.get('content-type')!, /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const expected = await loadResults(ctx.db, ctx.client, Object.fromEntries(new URLSearchParams(query)));
    assert.deepEqual(await res.json(), JSON.parse(JSON.stringify(expected)), query);
  }
  const route = readFileSync(join(import.meta.dirname, '../../web/app/painel/api/resultados/route.ts'), 'utf8');
  assert.doesNotMatch(route, /drizzle-orm|resolveResultsPeriod|resultsReport|attendanceReport|countOverdueWaits/);
});

test('NPS-06 AC2: sem sessão válida de loja a API de Resultados responde 401 em JSON com no-store', async () => {
  const admin = ctx.db.$client.prepare("select id from users where username = 'admin'").get() as { id: number };
  for (const headers of [{}, { cookie: 'sid=desconhecido' }, { cookie: `sid=${await createSession(ctx.db, admin.id)}` }]) {
    const res = await get('/painel/api/resultados?atalho=30', headers as Record<string, string>);
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('location'), null);
    assert.deepEqual(Object.keys((await res.json()) as object), ['erro']);
  }
});

test('NPS-06 AC4: a API de Resultados identifica a loja só pela sessão', async () => {
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  for (let i = 0; i < 5; i++) await addContact(ctx.db, other, day(1), { origem: 'maps' });
  const res = await get(`/painel/api/resultados?clientId=${other.id}&client_id=${other.id}&loja=${other.id}`, { cookie, 'x-client-id': String(other.id) });
  const dto = (await res.json()) as ResultsDto;
  assert.equal(card(dto, 'Conversas'), card(await loadResults(ctx.db, ctx.client, {}), 'Conversas'));
  assert.ok(!dto.origens.some((o) => o.nome === 'Google Maps'));
});
