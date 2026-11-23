import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, readingNoteCriteria, readingNotes, readingOptions, type Client } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { drawConversations, listConversations } from '../src/services/conversationList.js';
import { scoreNote } from '../src/services/readingScore.js';

const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
const NOW = Date.UTC(2026, 10, 23, 15, 0, 0);
type Spec = [sender: 'c' | 'l', atMs: number];

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) })) as Client;
  let n = 0;
  const conv = async (msgs: Spec[], c?: { name?: string; origem?: 'anuncio' | 'site' | 'indicacao'; status?: 'aberto' | 'vendeu' | 'nao_comprou'; phone?: string }) => {
    n++;
    const phone = c?.phone ?? `+55119000${String(n).padStart(5, '0')}`;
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
    if (c && (c.name || c.origem || c.status)) {
      await db.insert(contacts).values({ clientId: client.id, phone, name: c.name ?? null, firstMessageAt: sorted[0]![1], lastMessageAt: last[1], origem: c.origem ?? 'desconhecida', status: c.status ?? 'aberto', statusAt: last[1] });
    }
    return row!.id;
  };
  const note = async (conversationId: number, quality: 'bom' | 'medio' | 'ruim' = 'bom', ratings: ('fez' | 'parcial' | 'nao_fez' | 'na')[] = []) => {
    await db.insert(readingNotes).values({ conversationId, leadQuality: quality, updatedAt: NOW });
    const crit = await db.select().from(readingOptions).where(eq(readingOptions.kind, 'criterio'));
    for (const [i, r] of ratings.entries()) await db.insert(readingNoteCriteria).values({ conversationId, optionId: crit[i]!.id, rating: r });
  };
  const list = (f = {}, page = 1) => listConversations(db, client, f, page, NOW);
  const ids = async (f = {}) => (await list(f)).rows.map((r) => r.id);
  return { db, client, conv, note, list, ids };
}

test('LER-01: lista da mais recente para a mais antiga, com contato e ficha', async () => {
  const s = await setup();
  const a = await s.conv([['c', NOW - 3 * DAY], ['l', NOW - 3 * DAY + MIN]], { name: 'Ana', origem: 'anuncio', status: 'vendeu' });
  const b = await s.conv([['c', NOW - DAY], ['l', NOW - DAY + 5 * MIN]]);
  const c = await s.conv([['c', NOW - 2 * DAY]]);
  await s.note(a, 'bom', ['fez', 'parcial', 'na', 'nao_fez']);
  const { rows, total } = await s.list();
  assert.deepEqual(rows.map((r) => r.id), [b, c, a]);
  assert.equal(total, 3);
  const ana = rows.find((r) => r.id === a)!;
  assert.deepEqual([ana.name, ana.origem, ana.status, ana.hasNote, ana.leadQuality, ana.lastSender], ['Ana', 'anuncio', 'vendeu', true, 'bom', 'loja']);
  assert.deepEqual(ana.score, { points: 3, max: 6 });
  const semContato = rows.find((r) => r.id === b)!;
  assert.deepEqual([semContato.name, semContato.origem, semContato.status, semContato.hasNote, semContato.score], [null, null, null, false, null]);
});

test('LER-01 AC02: filtra por período, origem, resultado, situação e ficha', async () => {
  const s = await setup();
  const rapida = await s.conv([['c', NOW - 5 * DAY], ['l', NOW - 5 * DAY + 2 * MIN]], { origem: 'anuncio', status: 'vendeu' });
  const lenta = await s.conv([['c', NOW - 4 * DAY], ['l', NOW - 4 * DAY + 45 * MIN]], { origem: 'site', status: 'nao_comprou' });
  const semResp = await s.conv([['c', NOW - 3 * DAY]], { origem: 'anuncio', status: 'aberto' });
  const recente = await s.conv([['c', NOW - 2 * H]]); // dentro das primeiras 24 h: ainda não é "sem resposta"
  const followup = await s.conv([['c', NOW - 10 * DAY], ['l', NOW - 10 * DAY + MIN], ['l', NOW - 8 * DAY]], { origem: 'indicacao' });
  await s.note(rapida);

  assert.deepEqual(await s.ids({ from: NOW - 4 * DAY - H }), [recente, semResp, lenta]);
  assert.deepEqual(await s.ids({ from: NOW - 10 * DAY, to: NOW - 4 * DAY }), [rapida, followup], 'o início vale, o fim não');
  assert.deepEqual(await s.ids({ origem: 'anuncio' }), [semResp, rapida]);
  assert.deepEqual(await s.ids({ resultado: 'nao_comprou' }), [lenta]);
  assert.deepEqual(await s.ids({ resultado: 'vendeu', origem: 'anuncio' }), [rapida]);
  assert.deepEqual(await s.ids({ situacao: 'sem_resposta' }), [semResp]);
  assert.deepEqual(await s.ids({ situacao: 'lenta' }), [lenta]);
  assert.deepEqual(await s.ids({ situacao: 'parada' }), [semResp, lenta, rapida, followup]);
  assert.deepEqual(await s.ids({ situacao: 'followup' }), [followup]);
  assert.deepEqual(await s.ids({ ficha: 'com' }), [rapida]);
  assert.deepEqual(await s.ids({ ficha: 'sem' }), [recente, semResp, lenta, followup]);
  assert.deepEqual(await s.ids({ situacao: 'parada', ficha: 'sem', origem: 'anuncio' }), [semResp], 'os filtros se combinam');
});

test('LER-01 AC03: busca por telefone (com ou sem formatação) ou por parte do nome', async () => {
  const s = await setup();
  const maria = await s.conv([['c', NOW - DAY]], { name: 'Maria da Silva', phone: '+5511988887777' });
  const joao = await s.conv([['c', NOW - 2 * DAY]], { name: 'João Pereira', phone: '+5521977776666' });
  const semNome = await s.conv([['c', NOW - 3 * DAY]], { phone: '+5531966665555' });
  assert.deepEqual(await s.ids({ q: 'maria' }), [maria]);
  assert.deepEqual(await s.ids({ q: 'SILVA' }), [maria]);
  assert.deepEqual(await s.ids({ q: '88887777' }), [maria]);
  assert.deepEqual(await s.ids({ q: '(21) 97777-6666' }), [joao], 'a formatação é ignorada');
  assert.deepEqual(await s.ids({ q: '66665555' }), [semNome], 'conversa sem contato também acha pelo telefone');
  assert.deepEqual(await s.ids({ q: 'ninguém' }), []);
  assert.deepEqual((await s.ids({ q: '   ' })).length, 3, 'busca em branco não filtra');
  assert.deepEqual(await s.ids({ q: '%' }), [], 'curinga digitado não vira filtro aberto');
  assert.deepEqual(await s.ids({ q: 'maria', origem: 'anuncio' }), [], 'busca combina com os outros filtros');
});

test('LER-01 AC04: sortear devolve N conversas sem ficha do filtro atual, ao acaso e sem repetir', async () => {
  const s = await setup();
  const made: number[] = [];
  for (let i = 0; i < 8; i++) made.push(await s.conv([['c', NOW - (i + 1) * DAY]], { origem: i % 2 ? 'site' : 'anuncio' }));
  await s.note(made[0]!);
  await s.note(made[1]!);
  const draw = (f = {}, n = 5, rand = () => 0) => drawConversations(s.db, s.client, f, n, rand, NOW);
  const five = await draw();
  assert.equal(five.length, 5);
  assert.equal(new Set(five.map((r) => r.id)).size, 5, 'sem repetir');
  assert.ok(five.every((r) => !r.hasNote), 'nunca traz conversa com ficha');
  assert.ok(five.every((r) => made.slice(2).includes(r.id)));
  // o gerador injetado decide: com 0 o primeiro sorteado é sempre o último do embaralhamento
  assert.deepEqual((await draw()).map((r) => r.id), five.map((r) => r.id), 'mesmo gerador, mesmo sorteio');
  const other = await draw({}, 5, () => 0.999);
  assert.notDeepEqual(other.map((r) => r.id), five.map((r) => r.id), 'outro gerador, outro sorteio');
  // o filtro vale para o sorteio
  const ads = await draw({ origem: 'anuncio' }, 10);
  assert.deepEqual(ads.map((r) => r.id).sort(), made.filter((_, i) => i % 2 === 0 && i > 1).sort());
  assert.equal((await draw({}, 50)).length, 6, 'N maior que o que existe devolve só o que existe');
  assert.deepEqual(await draw({}, 0), []);
  assert.deepEqual(await draw({ origem: 'indicacao' }), []);
});

test('LER-01: 100 conversas por página e nota da ficha sem critérios aplicáveis fica sem nota', async () => {
  const s = await setup();
  for (let i = 0; i < 103; i++) await s.conv([['c', NOW - (i + 1) * MIN]]);
  const first = await s.list();
  assert.deepEqual([first.rows.length, first.total, first.pages], [100, 103, 2]);
  const second = await s.list({}, 2);
  assert.equal(second.rows.length, 3);
  assert.equal((await s.list({}, 99)).rows.length, 3, 'página além do fim volta para a última');
  assert.equal((await s.list({}, -4)).rows.length, 100);
  const id = first.rows[0]!.id;
  await s.note(id, 'medio', ['na', 'na']);
  assert.equal((await s.list()).rows[0]!.score, null);
  assert.equal((await s.list()).rows[0]!.hasNote, true);
});

test('nota da ficha: Fez vale 2, Parcial 1, Não fez 0 e "Não se aplica" sai do total', () => {
  assert.deepEqual(scoreNote([]), { points: 0, max: 0 });
  assert.deepEqual(scoreNote(['fez', 'fez', 'fez', 'fez', 'fez', 'fez']), { points: 12, max: 12 });
  assert.deepEqual(scoreNote(['fez', 'parcial', 'nao_fez', 'na', 'na', 'fez']), { points: 5, max: 8 });
  assert.deepEqual(scoreNote(['na', 'na']), { points: 0, max: 0 });
});
