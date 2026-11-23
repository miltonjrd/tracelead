import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, type Client, type Rating } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { listOptions, saveNote } from '../src/services/readingNotes.js';
import { FEW_NOTES, readingReport } from '../src/services/readingReport.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const NOW = Date.UTC(2026, 10, 23, 15, 0, 0);
const RANGE = { from: NOW - 30 * DAY, to: NOW + DAY };

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) })) as Client;
  const criteria = await listOptions(db, 'criterio');
  const reasons = await listOptions(db, 'motivo');
  const objections = await listOptions(db, 'objecao');
  let n = 0;
  /** A conversation read in the period: `ratings` follow the six criteria in order, '-' leaves one unrated. */
  const note = async (o: {
    status?: 'vendeu' | 'nao_comprou' | 'aberto' | null;
    quality?: 'bom' | 'medio' | 'ruim' | null;
    ratings?: (Rating | '-')[];
    reason?: number;
    objs?: number[];
    replyMin?: number | null;
    savedAt?: number;
  }) => {
    n++;
    const phone = `+55119000000${String(n).padStart(2, '0')}`;
    const first = NOW - 5 * DAY - n * MIN;
    const msgs: ['cliente' | 'loja', number][] = [['cliente', first]];
    if (o.replyMin != null) msgs.push(['loja', first + o.replyMin * MIN]);
    const [conv] = await db.insert(conversations).values({ clientId: client.id, phone, startedBy: 'cliente', startedAt: first, firstClientAt: first, lastMessageAt: msgs[msgs.length - 1]![1], lastSender: msgs[msgs.length - 1]![0] }).returning();
    for (const [i, [sender, at]] of msgs.entries()) await db.insert(conversationMessages).values({ conversationId: conv!.id, clientId: client.id, waId: `${phone}-${i}`, sender, sentAt: at, kind: 'texto' });
    if (o.status !== null) await db.insert(contacts).values({ clientId: client.id, phone, firstMessageAt: first, lastMessageAt: first, origem: 'anuncio', status: o.status ?? 'aberto', statusAt: first });
    const crit: Record<number, Rating> = {};
    (o.ratings ?? []).forEach((r, i) => r !== '-' && (crit[criteria[i]!.id] = r));
    const saved = await saveNote(db, client, conv!.id, { leadQuality: o.quality ?? null, lossReasonId: o.reason ?? null, objectionIds: o.objs ?? [], criteria: crit }, o.savedAt ?? NOW - DAY);
    assert.equal(saved.ok, true);
    return conv!.id;
  };
  const report = (range = RANGE) => readingReport(db, client, range, NOW);
  return { db, client, criteria, reasons, objections, note, report };
}

test('REL-01 AC02: conta cada motivo de perda e cada objeção', async () => {
  const s = await setup();
  const [r0, r1] = [s.reasons[0]!, s.reasons[1]!];
  const [o0, o1, o2] = [s.objections[0]!, s.objections[1]!, s.objections[2]!];
  await s.note({ reason: r0.id, objs: [o0.id, o1.id] });
  await s.note({ reason: r0.id, objs: [o0.id] });
  await s.note({ reason: r1.id, objs: [o0.id, o2.id] });
  await s.note({ status: 'vendeu' }); // ficha sem motivo não entra na contagem de motivos
  const r = await s.report();
  assert.deepEqual(r.motivos, [{ name: r0.name, count: 2 }, { name: r1.name, count: 1 }]);
  assert.deepEqual(r.objecoes, [{ name: o0.name, count: 3 }, { name: o1.name, count: 1 }, { name: o2.name, count: 1 }].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR')));
  assert.equal(r.notes, 4);
});

test('REL-01 AC03: a parcela de Fez, Parcial e Não fez por critério, e o critério com mais Não fez', async () => {
  const s = await setup();
  await s.note({ ratings: ['fez', 'nao_fez', 'parcial', 'na', 'fez', 'nao_fez'] });
  await s.note({ ratings: ['fez', 'nao_fez', 'fez', 'fez', 'parcial', 'fez'] });
  await s.note({ ratings: ['parcial', 'fez', 'nao_fez', 'nao_fez', '-', 'fez'] });
  const r = await s.report();
  const by = (i: number) => r.criteria[i]!;
  assert.deepEqual([by(0).fez, by(0).parcial, by(0).naoFez, by(0).rated], [2, 1, 0, 3]);
  assert.deepEqual([by(1).fez, by(1).parcial, by(1).naoFez, by(1).rated], [1, 0, 2, 3]);
  assert.deepEqual([by(3).fez, by(3).naoFez, by(3).rated], [1, 1, 2], '"não se aplica" e sem avaliação ficam fora');
  assert.deepEqual([by(4).rated], [2]);
  assert.equal(r.criteria.length, 6);
  assert.equal(r.worst!.name, by(1).name, 'Descoberta tem 2 "não fez" contra 1 de Oferta e Objeções');
  const none = await setup();
  await none.note({ ratings: ['fez', 'fez'] });
  assert.equal((await none.report()).worst, null, 'ninguém marcado "não fez": nada a apontar');
});

test('REL-01 AC04: nota média de quem vendeu e de quem não vendeu', async () => {
  const s = await setup();
  const all = (r: Rating): Rating[] => [r, r, r, r, r, r];
  await s.note({ status: 'vendeu', ratings: all('fez') }); // 100
  await s.note({ status: 'vendeu', ratings: ['fez', 'fez', 'fez', 'na', 'na', 'na'] }); // 100 (n/a fora do máximo)
  await s.note({ status: 'nao_comprou', ratings: all('parcial') }); // 50
  await s.note({ status: 'aberto', ratings: ['fez', 'nao_fez', 'na', 'na', 'na', 'na'] }); // 50
  await s.note({ status: null, ratings: all('nao_fez') }); // 0, sem contato conta como não vendeu
  await s.note({ status: 'vendeu', ratings: ['na', 'na'] }); // sem critério aplicável: fica fora da média
  const r = await s.report();
  assert.equal(r.avgSold, 100);
  assert.equal(r.avgNotSold, (50 + 50 + 0) / 3);
  assert.equal(r.avgPct, (100 + 100 + 50 + 50 + 0) / 5);
  assert.equal(r.notes, 6);
  const empty = await setup();
  const e = await empty.report();
  assert.deepEqual([e.notes, e.avgPct, e.avgSold, e.avgNotSold], [0, null, null, null]);
});

test('REL-01 AC05: qualidade do lead contra o resultado (vendeu, não comprou, aberto)', async () => {
  const s = await setup();
  await s.note({ quality: 'bom', status: 'vendeu' });
  await s.note({ quality: 'bom', status: 'vendeu' });
  await s.note({ quality: 'bom', status: 'nao_comprou' });
  await s.note({ quality: 'ruim', status: 'aberto' });
  await s.note({ quality: null, status: 'nao_comprou' });
  await s.note({ quality: 'medio', status: null });
  const r = await s.report();
  assert.deepEqual(r.quality.bom, { vendeu: 2, nao_comprou: 1, aberto: 0 });
  assert.deepEqual(r.quality.ruim, { vendeu: 0, nao_comprou: 0, aberto: 1 });
  assert.deepEqual(r.quality.sem, { vendeu: 0, nao_comprou: 1, aberto: 0 });
  assert.deepEqual(r.quality.medio, { vendeu: 0, nao_comprou: 0, aberto: 0 });
  assert.equal(r.withoutContact, 1, 'sem contato fica fora do cruzamento');
});

test('REL-01 AC06: nota média por faixa de tempo da primeira resposta', async () => {
  const s = await setup();
  const full: Rating[] = ['fez', 'fez', 'fez', 'fez', 'fez', 'fez'];
  const half: Rating[] = ['parcial', 'parcial', 'parcial', 'parcial', 'parcial', 'parcial'];
  await s.note({ replyMin: 2, ratings: full });
  await s.note({ replyMin: 3, ratings: half });
  await s.note({ replyMin: 45, ratings: half });
  await s.note({ replyMin: 300, ratings: full });
  await s.note({ replyMin: null, ratings: ['nao_fez', 'nao_fez'] });
  await s.note({ replyMin: 1, ratings: ['na'] }); // sem critério: não entra na média
  const r = await s.report();
  assert.deepEqual(r.byBucket.ate5, { notes: 2, avgPct: 75 });
  assert.deepEqual(r.byBucket.ate30, { notes: 0, avgPct: null });
  assert.deepEqual(r.byBucket.ate2h, { notes: 1, avgPct: 50 });
  assert.deepEqual(r.byBucket.mais2h, { notes: 1, avgPct: 100 });
  assert.deepEqual(r.byBucket.sem, { notes: 1, avgPct: 0 });
});

test('REL-01 AC07: com menos de 5 fichas no período avisa que são poucas', async () => {
  const s = await setup();
  assert.equal(FEW_NOTES, 5);
  assert.equal((await s.report()).few, true, 'sem fichas também');
  for (let i = 0; i < 4; i++) await s.note({ ratings: ['fez'] });
  assert.equal((await s.report()).few, true);
  await s.note({ ratings: ['fez'] });
  assert.equal((await s.report()).few, false);
});

test('REL-01: o período vale pela data em que a ficha foi salva e só entram fichas desta loja', async () => {
  const s = await setup();
  await s.note({ savedAt: NOW - 2 * DAY });
  await s.note({ savedAt: NOW - 40 * DAY });
  assert.equal((await s.report()).notes, 1);
  assert.equal((await s.report({ from: NOW - 50 * DAY, to: NOW })).notes, 2);
  assert.equal((await s.report({ from: NOW - 2 * DAY, to: NOW - 2 * DAY + 1 })).notes, 1, 'início inclusivo');
  assert.equal((await s.report({ from: NOW - 3 * DAY, to: NOW - 2 * DAY })).notes, 0, 'fim exclusivo');
  const other = await createClient(s.db, { name: 'Outra' });
  const otherClient = (await s.db.query.clients.findFirst({ where: eq(clients.id, other.id) })) as Client;
  assert.equal((await readingReport(s.db, otherClient, RANGE, NOW)).notes, 0);
});
