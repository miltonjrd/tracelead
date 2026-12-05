import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationMessages, conversations, readingNoteCriteria, readingNotes, readingOptions, type ConversationMode } from '../src/db/schema.js';
import { localDate } from '../src/lib/time.js';
import { conversationsView, type ListQuery } from '../src/services/conversationScreens.js';
import { setup } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

async function screen(mode: ConversationMode = 'content') {
  const ctx = await setup();
  await ctx.db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, ctx.client.id));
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
  /** The list as an address asks for it, read by the service both servers use. */
  const list = async (query = '') => conversationsView(ctx.db, (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!, Object.fromEntries(new URLSearchParams(query)) as ListQuery);
  return { ...ctx, conv, list };
}

// The markup, the menu, the links and who may open the screen are Next's: `web/adminConversations.test.ts`.
const ids = (view: Awaited<ReturnType<typeof conversationsView>>) => view.linhas.map((l) => l.id);

test('LER-01 AC01: a lista traz telefone, nome, origem, status, nota da ficha, última mensagem e quem falou por último', async () => {
  const s = await screen();
  const ana = await s.conv(1, 3, { name: 'Ana Souza', origem: 'anuncio', status: 'vendeu', campanha: 'Verão' });
  const sem = await s.conv(2, null);
  const [crit] = await s.db.select().from(readingOptions).where(eq(readingOptions.kind, 'criterio')).limit(2);
  await s.db.insert(readingNotes).values({ conversationId: ana.id, leadQuality: 'bom', updatedAt: Date.now() });
  await s.db.insert(readingNoteCriteria).values({ conversationId: ana.id, optionId: crit!.id, rating: 'fez' });
  const view = await s.list();
  assert.deepEqual(ids(view), [ana.id, sem.id], 'da mais recente para a mais antiga');
  const [a, b] = view.linhas;
  assert.deepEqual([a!.contato, a!.telefone, a!.origem, a!.campanha, a!.resultado, a!.ficha], ['Ana Souza', '(11) 90000-0001', 'Anúncio', 'Verão', 'Vendeu', { titulo: 'Lead bom', nota: '2 de 2' }]);
  assert.deepEqual([a!.falouPorUltimo, b!.falouPorUltimo], ['Loja', 'Cliente']);
  assert.match(a!.ultima, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.deepEqual([b!.contato, b!.telefone, b!.origem, b!.ficha], ['(11) 90000-0002', null, null, null], 'sem nome, sem contato e sem ficha');
});

test('LER-01 AC02/AC03/AC04 na tela: filtros, busca e sorteio usam o serviço', async () => {
  const s = await screen();
  const a = await s.conv(1, 2, { name: 'Maria', origem: 'anuncio', status: 'vendeu' });
  const b = await s.conv(3, 90, { name: 'João', origem: 'site', status: 'aberto' });
  const c = await s.conv(5, null, { name: 'Pedro', origem: 'anuncio' });
  assert.deepEqual(ids(await s.list('origem=anuncio')), [a.id, c.id]);
  assert.deepEqual(ids(await s.list('resultado=vendeu')), [a.id]);
  assert.deepEqual(ids(await s.list('situacao=lenta')), [b.id]);
  assert.deepEqual(ids(await s.list('situacao=sem_resposta')), [c.id]);
  assert.deepEqual(ids(await s.list('q=joão')), [b.id]);
  assert.deepEqual(ids(await s.list('q=0001')), [a.id]);
  const iso = (d: number) => localDate(Date.now() - d * DAY, s.client.timezone);
  assert.deepEqual(ids(await s.list(`de=${iso(4)}&ate=${iso(2)}`)), [b.id]);
  assert.equal((await s.list('origem=anuncio&q=maria&situacao=parada')).vazio, 'Nenhuma conversa com estes filtros.');
  // valores inventados na URL são ignorados em vez de quebrar
  assert.equal(ids(await s.list('origem=xx&situacao=yy&resultado=zz&de=lixo&pagina=abc')).length, 3);
  assert.equal(ids(await s.list('origem=xx')).length, 3);
  // o filtro volta preenchido no formulário
  const kept = (await s.list('origem=site&q=Ana')).form;
  assert.deepEqual([kept.origem, kept.q], ['site', 'Ana']);

  await s.db.insert(readingNotes).values({ conversationId: a.id, leadQuality: 'bom', updatedAt: Date.now() });
  const drawn = await s.list('acao=sortear&n=1&origem=anuncio');
  assert.deepEqual(ids(drawn), [c.id], 'só sem ficha e dentro do filtro');
  assert.equal(drawn.titulo, '1 conversa sorteada sem ficha');
  assert.deepEqual(ids(await s.list('acao=sortear&n=10')).sort(), [b.id, c.id].sort());
  assert.equal((await s.list('acao=sortear&n=3&origem=maps')).vazio, 'Nenhuma conversa sem ficha neste filtro para sortear.');
});

test('LER-01 AC10: loja que não está em Conteúdo mostra só horários e remetentes e o aviso para ligar', async () => {
  const s = await screen('metrics');
  await s.conv(1, 2, { name: 'Maria' });
  const view = await s.list();
  assert.equal(view.conteudo, false);
  assert.equal(view.linhas[0]!.contato, 'Maria');
  const on = await screen('content');
  await on.conv(1, 2);
  assert.equal((await on.list()).conteudo, true);
});

test('Conversas: lista vazia mostra o estado vazio', async () => {
  const s = await screen();
  const view = await s.list();
  assert.deepEqual([view.linhas, view.vazio], [[], 'Nenhuma conversa com estes filtros.']);
  assert.match(view.titulo, /^0 conversas/);
  assert.match((await s.list('acao=sortear')).vazio, /Nenhuma conversa sem ficha/);
});

test('Conversas: paginação de 100 em 100', async () => {
  const s = await screen();
  for (let i = 0; i < 101; i++) await s.conv(1 + i / 1000, 2, { origem: 'site' });
  const first = await s.list('origem=site');
  assert.deepEqual([first.linhas.length, first.pagina, first.paginas], [100, 1, 2]);
  const second = await s.list('origem=site&pagina=2');
  assert.deepEqual([second.linhas.length, second.pagina, second.paginas], [1, 2, 2]);
});

test('a lista traz o primeiro contato e ordena por coluna, com os vazios no fim; a amostra guarda a ordem sorteada', async () => {
  const s = await screen();
  const bia = await s.conv(1, null, { name: 'Bia', origem: 'site' });
  const ana = await s.conv(2, null, { name: 'Ana', origem: 'anuncio' });
  const sem = await s.conv(3, null);
  assert.match((await s.list()).linhas[0]!.primeiro, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.deepEqual(ids(await s.list('ordem=contato')), [sem.id, ana.id, bia.id], 'sem nome ordena pelo telefone');
  assert.deepEqual(ids(await s.list('ordem=origem&dir=asc')), [ana.id, bia.id, sem.id]);
  assert.deepEqual(ids(await s.list('ordem=origem&dir=desc')), [bia.id, ana.id, sem.id]);
  assert.deepEqual(ids(await s.list('ordem=xx')), [bia.id, ana.id, sem.id]);
  const sample = `${bia.id},${ana.id}`;
  const sorted = await s.list(`amostra=${sample}&ordem=contato`);
  assert.deepEqual([ids(sorted), sorted.amostra], [[ana.id, bia.id], sample]);
});
