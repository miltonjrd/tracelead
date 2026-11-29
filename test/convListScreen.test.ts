import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationMessages, conversations, readingNoteCriteria, readingNotes, readingOptions, type ConversationMode } from '../src/db/schema.js';
import { localDate } from '../src/lib/time.js';
import { login, setup } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

async function screen(mode: ConversationMode = 'content') {
  const ctx = await setup();
  await ctx.db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, ctx.client.id));
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const store = await login(ctx.app, 'loja', 'loja-pass-123');
  let n = 0;
  const conv = async (ageDays: number, replyMin: number | null, c?: { name?: string; origem?: 'anuncio' | 'site'; status?: 'vendeu' | 'aberto'; campanha?: string }) => {
    n++;
    const phone = `+551190000${String(n).padStart(4, '0')}`;
    const first = Date.now() - ageDays * DAY;
    const msgs: ['cliente' | 'loja', number][] = [['cliente', first]];
    if (replyMin !== null) msgs.push(['loja', first + replyMin * MIN]);
    const last = msgs[msgs.length - 1]!;
    const [row] = await ctx.db.insert(conversations).values({ clientId: ctx.client.id, phone, startedBy: 'cliente', startedAt: first, firstClientAt: first, lastMessageAt: last[1], lastSender: last[0] }).returning();
    for (const [i, [sender, at]] of msgs.entries()) await ctx.db.insert(conversationMessages).values({ conversationId: row!.id, clientId: ctx.client.id, waId: `${phone}-${i}`, sender, sentAt: at, kind: 'texto' });
    if (c) await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone, name: c.name ?? null, firstMessageAt: first, lastMessageAt: last[1], origem: c.origem ?? 'desconhecida', status: c.status ?? 'aberto', statusAt: last[1], campanha: c.campanha ?? null });
    return { id: row!.id, phone };
  };
  const get = (query = '', cookie = admin) => ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/conversas${query}`, headers: { cookie } });
  return { ...ctx, admin, store, conv, get };
}

const linkedIds = (body: string) => [...body.matchAll(/href="\/admin\/c\/\d+\/conversas\/(\d+)"/g)].map((m) => Number(m[1]));

test('LER-01 AC01: a lista traz telefone, nome, origem, status, nota da ficha, última mensagem e quem falou por último', async () => {
  const s = await screen();
  const ana = await s.conv(1, 3, { name: 'Ana Souza', origem: 'anuncio', status: 'vendeu', campanha: 'Verão' });
  const sem = await s.conv(2, null);
  const [crit] = await s.db.select().from(readingOptions).where(eq(readingOptions.kind, 'criterio')).limit(2);
  await s.db.insert(readingNotes).values({ conversationId: ana.id, leadQuality: 'bom', updatedAt: Date.now() });
  await s.db.insert(readingNoteCriteria).values({ conversationId: ana.id, optionId: crit!.id, rating: 'fez' });
  const res = await s.get();
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<title>Conversas/);
  assert.deepEqual(linkedIds(res.body), [ana.id, sem.id], 'da mais recente para a mais antiga');
  assert.match(res.body, /Ana Souza/);
  assert.match(res.body, /\(11\) 90000-0001/, 'telefone formatado');
  assert.match(res.body, /Anúncio/);
  assert.match(res.body, /Verão/);
  assert.match(res.body, /Vendeu/);
  assert.match(res.body, /Lead bom/);
  assert.match(res.body, /2 de 2/);
  assert.match(res.body, /sem ficha/);
  assert.match(res.body, /sem contato/);
  assert.match(res.body, /<td>Loja<\/td>/);
  assert.match(res.body, /<td>Cliente<\/td>/);
  assert.match(res.body, /href="\/admin\/c\/\d+\/conversas"[^>]*>Conversas/, 'item novo no menu');
});

test('LER-01 AC02/AC03/AC04 na tela: filtros, busca e sorteio usam o serviço', async () => {
  const s = await screen();
  const a = await s.conv(1, 2, { name: 'Maria', origem: 'anuncio', status: 'vendeu' });
  const b = await s.conv(3, 90, { name: 'João', origem: 'site', status: 'aberto' });
  const c = await s.conv(5, null, { name: 'Pedro', origem: 'anuncio' });
  assert.deepEqual(linkedIds((await s.get('?origem=anuncio')).body), [a.id, c.id]);
  assert.deepEqual(linkedIds((await s.get('?resultado=vendeu')).body), [a.id]);
  assert.deepEqual(linkedIds((await s.get('?situacao=lenta')).body), [b.id]);
  assert.deepEqual(linkedIds((await s.get('?situacao=sem_resposta')).body), [c.id]);
  assert.deepEqual(linkedIds((await s.get('?q=joão')).body), [b.id]);
  assert.deepEqual(linkedIds((await s.get('?q=0001')).body), [a.id]);
  const iso = (d: number) => localDate(Date.now() - d * DAY, s.client.timezone);
  assert.deepEqual(linkedIds((await s.get(`?de=${iso(4)}&ate=${iso(2)}`)).body), [b.id]);
  assert.match((await s.get('?origem=anuncio&q=maria&situacao=parada')).body, /Nenhuma conversa com estes filtros/);
  // valores inventados na URL são ignorados em vez de quebrar
  assert.equal((await s.get('?origem=xx&situacao=yy&resultado=zz&de=lixo&pagina=abc')).statusCode, 200);
  assert.equal(linkedIds((await s.get('?origem=xx')).body).length, 3);
  // o filtro volta preenchido no formulário
  assert.match((await s.get('?origem=site&q=Ana')).body, /<option value="site" selected>/);
  assert.match((await s.get('?q=Ana')).body, /name="q" value="Ana"/);

  await s.db.insert(readingNotes).values({ conversationId: a.id, leadQuality: 'bom', updatedAt: Date.now() });
  const drawn = await s.get('?acao=sortear&n=1&origem=anuncio');
  assert.deepEqual(linkedIds(drawn.body), [c.id], 'só sem ficha e dentro do filtro');
  assert.match(drawn.body, /1 conversa sorteada sem ficha/);
  const all = linkedIds((await s.get('?acao=sortear&n=10')).body);
  assert.deepEqual([...all].sort(), [b.id, c.id].sort());
  assert.match((await s.get('?acao=sortear&n=3&origem=maps')).body, /Nenhuma conversa sem ficha neste filtro/);
});

test('LER-01 AC10: loja que não está em Conteúdo mostra só horários e remetentes e o aviso para ligar', async () => {
  const s = await screen('metrics');
  await s.conv(1, 2, { name: 'Maria' });
  const res = await s.get();
  assert.match(res.body, /não está em “Conteúdo”/);
  assert.match(res.body, new RegExp(`href="/admin/c/${s.client.id}/sistema"`));
  assert.match(res.body, /Maria/);
  const on = await screen('content');
  await on.conv(1, 2);
  assert.doesNotMatch((await on.get()).body, /não está em “Conteúdo”/);
});

test('Conversas: lista vazia mostra o estado vazio e usuário de loja não entra', async () => {
  const s = await screen();
  const res = await s.get();
  assert.match(res.body, /Nenhuma conversa com estes filtros/);
  assert.match(res.body, /0 conversas/);
  assert.equal((await s.get('', s.store)).statusCode, 303);
  assert.equal((await s.app.inject({ method: 'GET', url: `/admin/c/${s.client.id}/conversas` })).statusCode, 303);
  assert.match((await s.get('?acao=sortear')).body, /Nenhuma conversa sem ficha/);
});

test('Conversas: paginação de 100 em 100 com os filtros mantidos nos links', async () => {
  const s = await screen();
  for (let i = 0; i < 101; i++) await s.conv(1 + i / 1000, 2, { origem: 'site' });
  const first = await s.get('?origem=site');
  assert.equal(linkedIds(first.body).length, 100);
  assert.match(first.body, /Página 1 de 2/);
  assert.match(first.body, /href="[^"]*origem=site[^"]*pagina=2"/);
  const second = await s.get('?origem=site&pagina=2');
  assert.equal(linkedIds(second.body).length, 1);
  assert.match(second.body, /Página 2 de 2/);
});
