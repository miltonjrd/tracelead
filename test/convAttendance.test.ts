import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, type Client } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { attendanceReport, NO_CAMPAIGN } from '../src/services/attendance.js';

const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
// Segunda-feira, 2026-11-23, 12:00 em São Paulo (15:00 UTC): dentro do horário comercial padrão.
const T0 = Date.UTC(2026, 10, 23, 15, 0, 0);
const NOW = T0 + 10 * DAY;
const RANGE = { from: T0 - DAY, to: T0 + DAY };

type Spec = [sender: 'c' | 'l', atMs: number];

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'metrics' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) })) as Client;
  let n = 0;
  /** Inserts a conversation with the given messages (c = cliente, l = loja) the way the recorder would leave it. */
  const conv = async (msgs: Spec[], opts: { phone?: string } = {}) => {
    n++;
    const phone = opts.phone ?? `+55119000000${String(n).padStart(2, '0')}`;
    const sorted = [...msgs].sort((a, b) => a[1] - b[1]);
    const firstClient = sorted.find((m) => m[0] === 'c');
    const last = sorted[sorted.length - 1]!;
    const [row] = await db
      .insert(conversations)
      .values({
        clientId: client.id,
        phone,
        startedBy: sorted[0]![0] === 'c' ? 'cliente' : 'loja',
        startedAt: sorted[0]![1],
        firstClientAt: firstClient ? firstClient[1] : null,
        lastMessageAt: last[1],
        lastSender: last[0] === 'c' ? 'cliente' : 'loja',
      })
      .returning();
    for (const [i, [s, at]] of sorted.entries()) {
      await db.insert(conversationMessages).values({ conversationId: row!.id, clientId: client.id, waId: `${phone}-${i}`, sender: s === 'c' ? 'cliente' : 'loja', sentAt: at, kind: 'texto' });
    }
    return phone;
  };
  const contact = (phone: string, over: Partial<typeof contacts.$inferInsert> = {}) =>
    db.insert(contacts).values({ clientId: client.id, phone, firstMessageAt: T0, lastMessageAt: T0, origem: 'anuncio', status: 'aberto', statusAt: T0, ...over });
  const report = (range = RANGE, now = NOW) => attendanceReport(db, client, range, now);
  return { db, client, conv, contact, report };
}

test('MET-01 AC03: a resposta cai na faixa certa, com os limites inclusivos no fim de cada faixa', async () => {
  const s = await setup();
  await s.conv([['c', T0], ['l', T0 + 2 * MIN]]);
  await s.conv([['c', T0], ['l', T0 + 5 * MIN]]);
  await s.conv([['c', T0], ['l', T0 + 5 * MIN + 1000]]);
  await s.conv([['c', T0], ['l', T0 + 30 * MIN]]);
  await s.conv([['c', T0], ['l', T0 + 2 * H]]);
  await s.conv([['c', T0], ['l', T0 + 2 * H + 1000]]);
  await s.conv([['c', T0], ['l', T0 + 23 * H]]);
  const r = await s.report();
  assert.deepEqual(r.buckets, { ate5: 2, ate30: 2, ate2h: 1, mais2h: 2, sem: 0 });
  assert.equal(r.total, 7);
});

test('MET-01 AC04: sem mensagem da loja em 24 h a conversa é "sem resposta", mesmo com resposta tardia', async () => {
  const s = await setup();
  await s.conv([['c', T0]]);
  await s.conv([['c', T0], ['c', T0 + H]]);
  await s.conv([['c', T0], ['l', T0 + DAY + MIN]]);
  await s.conv([['c', T0], ['l', T0 + 3 * MIN]]);
  const r = await s.report();
  assert.deepEqual(r.buckets, { ate5: 1, ate30: 0, ate2h: 0, mais2h: 0, sem: 3 });
  // dentro das 24 h ainda dá tempo: não conta como sem resposta
  const fresh = await s.report(RANGE, T0 + 2 * H);
  assert.equal(fresh.waiting, 2, 'as duas sem nenhuma resposta ainda estão esperando');
  assert.deepEqual(fresh.buckets, { ate5: 1, ate30: 0, ate2h: 0, mais2h: 0, sem: 1 });
  assert.equal(fresh.total, 2);
});

test('MET-01 AC05: a mediana do primeiro tempo de resposta (2 min, 40 min e sem resposta dão 21 min)', async () => {
  const s = await setup();
  await s.conv([['c', T0], ['l', T0 + 2 * MIN]]);
  await s.conv([['c', T0], ['l', T0 + 40 * MIN]]);
  await s.conv([['c', T0]]);
  const r = await s.report();
  assert.deepEqual(r.buckets, { ate5: 1, ate30: 0, ate2h: 1, mais2h: 0, sem: 1 });
  assert.equal(r.medianMs, 21 * MIN);
  const empty = await setup();
  await empty.conv([['c', T0]]);
  assert.equal((await empty.report()).medianMs, null);
  const odd = await setup();
  for (const m of [1, 9, 4]) await odd.conv([['c', T0], ['l', T0 + m * MIN]]);
  assert.equal((await odd.report()).medianMs, 4 * MIN);
});

test('MET-01 AC06: conversas dentro e fora do horário comercial saem separadas, cada uma com suas faixas', async () => {
  const s = await setup();
  const sunday = Date.UTC(2026, 10, 22, 15, 0, 0); // domingo 12:00 em SP: fechado
  const night = Date.UTC(2026, 10, 24, 1, 0, 0); // segunda 22:00 em SP: depois das 18:00
  await s.conv([['c', T0], ['l', T0 + MIN]]);
  await s.conv([['c', T0 + 5 * MIN], ['l', T0 + 3 * H]]);
  await s.conv([['c', sunday], ['l', sunday + 10 * MIN]]);
  await s.conv([['c', night]]);
  const r = await s.report({ from: sunday - H, to: night + H });
  assert.equal(r.withinHours.total, 2);
  assert.deepEqual(r.withinHours.buckets, { ate5: 1, ate30: 0, ate2h: 0, mais2h: 1, sem: 0 });
  assert.equal(r.outsideHours.total, 2);
  assert.deepEqual(r.outsideHours.buckets, { ate5: 0, ate30: 1, ate2h: 0, mais2h: 0, sem: 1 });
  // o horário configurado na loja manda: abrindo aos domingos, o domingo passa a ser dentro
  const open = JSON.stringify(Array.from({ length: 7 }, () => ({ start: '00:00', end: '23:59' })));
  await s.db.update(clients).set({ businessHours: open }).where(eq(clients.id, s.client.id));
  const again = await attendanceReport(s.db, { ...s.client, businessHours: open }, { from: sunday - H, to: night + H }, NOW);
  assert.equal(again.outsideHours.total, 0);
  assert.equal(again.withinHours.total, 4);
});

test('MET-01 AC07: conversas paradas há mais de 24 h saem por quem falou por último', async () => {
  const s = await setup();
  await s.conv([['c', T0], ['l', T0 + MIN]]);
  await s.conv([['c', T0], ['l', T0 + MIN], ['c', T0 + H]]);
  await s.conv([['c', T0], ['c', T0 + 2 * MIN]]);
  await s.conv([['c', T0], ['l', T0 + MIN]]);
  const r = await s.report();
  assert.deepEqual(r.stalled, { loja: 2, cliente: 2 });
  // uma conversa com mensagem de menos de 24 h não está parada
  const live = await s.report(RANGE, T0 + 2 * H);
  assert.deepEqual(live.stalled, { loja: 0, cliente: 0 });
});

test('MET-01 AC08: follow-up é mensagem da loja 24 h ou mais depois da última do cliente, sem resposta dele no intervalo', async () => {
  const s = await setup();
  // três mensagens da loja passaram de 24 h desde a última do cliente: cada uma é um follow-up
  await s.conv([['c', T0], ['l', T0 + MIN], ['l', T0 + 25 * H], ['l', T0 + 25 * H + MIN], ['l', T0 + 60 * H]]);
  // a loja respondeu tarde (20 h) e voltou 25 h depois do cliente: só a segunda conta
  await s.conv([['c', T0], ['l', T0 + 20 * H], ['l', T0 + 25 * H]]);
  // exatamente 24 h depois conta
  await s.conv([['c', T0], ['l', T0 + 24 * H]]);
  // um follow-up
  await s.conv([['c', T0], ['l', T0 + 5 * MIN], ['l', T0 + 30 * H]]);
  // o cliente respondeu no intervalo: não é follow-up
  await s.conv([['c', T0], ['l', T0 + MIN], ['c', T0 + 23 * H], ['l', T0 + 24 * H]]);
  // 23 h 59 não chega
  await s.conv([['c', T0], ['l', T0 + 23 * H + 59 * MIN]]);
  // a loja chamou e ninguém respondeu: sem mensagem do cliente não há o que acompanhar
  await s.conv([['l', T0 - 2 * H], ['c', T0], ['l', T0 + 10 * MIN]]);
  const r = await s.report();
  assert.deepEqual(r.followUp, { messages: 6, conversations: 4 });
  const lojaSozinha = await setup();
  await lojaSozinha.conv([['l', T0], ['l', T0 + 2 * DAY]]);
  assert.deepEqual((await lojaSozinha.report()).followUp, { messages: 0, conversations: 0 });
});

test('MET-01: só entram conversas cuja primeira mensagem do cliente caiu no período', async () => {
  const s = await setup();
  await s.conv([['c', T0 - 2 * DAY], ['l', T0 - 2 * DAY + MIN]]);
  await s.conv([['c', T0], ['l', T0 + MIN]]);
  await s.conv([['c', T0 + 2 * DAY], ['l', T0 + 2 * DAY + MIN]]);
  await s.conv([['l', T0], ['l', T0 + MIN]]); // loja chamou e o cliente nunca falou
  const r = await s.report();
  assert.equal(r.total, 1);
  assert.equal((await s.report({ from: T0, to: T0 + 1 })).total, 1, 'começo do período é inclusivo');
  assert.equal((await s.report({ from: T0 - DAY, to: T0 })).total, 0, 'fim do período é exclusivo');
});

test('MET-01 AC09: cada faixa mostra quantas conversas viraram vendeu, não comprou e aberto', async () => {
  const s = await setup();
  const a = await s.conv([['c', T0], ['l', T0 + MIN]]);
  const b = await s.conv([['c', T0], ['l', T0 + 2 * MIN]]);
  const c = await s.conv([['c', T0], ['l', T0 + 3 * MIN]]);
  const d = await s.conv([['c', T0], ['l', T0 + 40 * MIN]]);
  const e = await s.conv([['c', T0]]);
  await s.contact(a, { status: 'vendeu' });
  await s.contact(b, { status: 'vendeu' });
  await s.contact(c, { status: 'nao_comprou' });
  await s.contact(d, { status: 'aberto' });
  await s.contact(e, { status: 'nao_comprou' });
  const r = await s.report();
  assert.deepEqual(r.outcome.ate5, { aberto: 0, vendeu: 2, nao_comprou: 1 });
  assert.deepEqual(r.outcome.ate2h, { aberto: 1, vendeu: 0, nao_comprou: 0 });
  assert.deepEqual(r.outcome.sem, { aberto: 0, vendeu: 0, nao_comprou: 1 });
  assert.deepEqual(r.outcome.mais2h, { aberto: 0, vendeu: 0, nao_comprou: 0 });
});

test('MET-01 AC10: as mesmas contagens saem por origem e por campanha', async () => {
  const s = await setup();
  const a = await s.conv([['c', T0], ['l', T0 + MIN]]);
  const b = await s.conv([['c', T0], ['l', T0 + 2 * MIN]]);
  const c = await s.conv([['c', T0]]);
  const d = await s.conv([['c', T0], ['l', T0 + H]]);
  await s.contact(a, { origem: 'anuncio', campanha: 'Verão' });
  await s.contact(b, { origem: 'anuncio', campanha: 'Verão' });
  await s.contact(c, { origem: 'indicacao', campanha: null });
  await s.contact(d, { origem: 'passou_na_frente', campanha: 'Inverno' });
  const r = await s.report();
  assert.deepEqual(r.origin.anuncio, { ate5: 2, ate30: 0, ate2h: 0, mais2h: 0, sem: 0 });
  assert.deepEqual(r.origin.indicacao, { ate5: 0, ate30: 0, ate2h: 0, mais2h: 0, sem: 1 });
  assert.deepEqual(r.origin.passou_na_frente, { ate5: 0, ate30: 0, ate2h: 1, mais2h: 0, sem: 0 });
  assert.equal(r.origin.site, undefined);
  assert.deepEqual(Object.keys(r.campaign).sort(), [NO_CAMPAIGN, 'Inverno', 'Verão'].sort());
  assert.equal(r.campaign['Verão']!.ate5, 2);
  assert.equal(r.campaign[NO_CAMPAIGN]!.sem, 1);
});

test('MET-01 AC11: conversa sem contato entra nas faixas e fica fora dos cruzamentos', async () => {
  const s = await setup();
  const known = await s.conv([['c', T0], ['l', T0 + MIN]]);
  await s.contact(known, { status: 'vendeu', origem: 'site' });
  await s.conv([['l', T0 - H], ['c', T0], ['l', T0 + 2 * MIN]]); // a loja chamou, o telefone nunca virou contato
  const r = await s.report();
  assert.equal(r.total, 2);
  assert.equal(r.buckets.ate5, 2);
  assert.equal(r.withoutContact, 1);
  assert.deepEqual(r.outcome.ate5, { aberto: 0, vendeu: 1, nao_comprou: 0 });
  assert.deepEqual(Object.keys(r.origin), ['site']);
});

test('MET-01 AC12: informa desde quando a loja tem mensagens registradas', async () => {
  const s = await setup();
  assert.equal((await s.report()).since, null);
  await s.conv([['c', T0 - 5 * DAY], ['l', T0 - 5 * DAY + MIN]]);
  await s.conv([['c', T0], ['l', T0 + MIN]]);
  const r = await s.report();
  assert.equal(r.since, T0 - 5 * DAY, 'vale também a conversa que ficou fora do período');
  assert.equal(r.total, 1);
});
