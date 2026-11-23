import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conversations, contacts } from '../src/db/schema.js';
import { addDays, localDate } from '../src/lib/time.js';
import { listOptions, saveNote } from '../src/services/readingNotes.js';
import { login, setup } from './helpers.js';

const DAY = 24 * 60 * 60_000;

async function screen() {
  const ctx = await setup();
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const loja = await login(ctx.app, 'loja', 'loja-pass-123');
  const criteria = await listOptions(ctx.db, 'criterio');
  const reasons = await listOptions(ctx.db, 'motivo');
  let n = 0;
  const note = async (savedDaysAgo: number, o: { status?: 'vendeu' | 'nao_comprou'; ratings: ('fez' | 'parcial' | 'nao_fez')[]; reason?: number } = { ratings: [] }) => {
    n++;
    const phone = `+551190000${String(n).padStart(4, '0')}`;
    const at = Date.now() - 3 * DAY;
    const [conv] = await ctx.db.insert(conversations).values({ clientId: ctx.client.id, phone, startedBy: 'cliente', startedAt: at, firstClientAt: at, lastMessageAt: at, lastSender: 'cliente' }).returning();
    if (o.status) await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone, firstMessageAt: at, lastMessageAt: at, origem: 'anuncio', status: o.status, statusAt: at });
    await saveNote(ctx.db, ctx.client, conv!.id, { leadQuality: 'bom', lossReasonId: o.reason, criteria: Object.fromEntries(o.ratings.map((r, i) => [criteria[i]!.id, r])) }, Date.now() - savedDaysAgo * DAY);
  };
  const get = (query = '', cookie = admin) => ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/leituras${query}`, headers: { cookie } });
  const tile = (body: string, label: string) => new RegExp(`${label}</span><span class="tile-value">([^<]*)<`).exec(body)?.[1];
  return { ...ctx, admin, loja, criteria, reasons, note, get, tile, today: localDate(Date.now(), ctx.client.timezone) };
}

test('REL-01 AC01: a tela mostra quantas conversas têm ficha e a nota média, mais as tabelas do relatório', async () => {
  const s = await screen();
  for (let i = 0; i < 3; i++) await s.note(1, { status: 'vendeu', ratings: ['fez', 'fez', 'fez', 'fez', 'fez', 'fez'] });
  for (let i = 0; i < 3; i++) await s.note(2, { status: 'nao_comprou', ratings: ['fez', 'nao_fez', 'parcial', 'fez', 'fez', 'fez'], reason: s.reasons[0]!.id });
  await s.note(45, { ratings: ['nao_fez'] }); // fora do período
  const res = await s.get();
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<title>Leituras/);
  assert.equal(s.tile(res.body, 'Conversas com ficha'), '6');
  assert.equal(s.tile(res.body, 'Nota média'), '88%');
  assert.equal(s.tile(res.body, 'Nota média de quem comprou'), '100%');
  assert.equal(s.tile(res.body, 'Nota média de quem não comprou'), '75%');
  for (const t of ['Motivos de perda', 'Objeções', 'Critérios de atendimento', 'Qualidade do lead e resultado', 'Nota média por tempo da primeira resposta']) assert.match(res.body, new RegExp(t));
  assert.match(res.body, /Preço<\/td><td class="num">3</);
  assert.match(res.body, new RegExp(`<tr class="highlight"><td>${s.criteria[1]!.name} <span class="badge badge-warn">mais “não fez”`));
  assert.match(res.body, /O critério com mais “não fez” é <strong>Descoberta<\/strong>: 3 de 6 fichas/);
  assert.doesNotMatch(res.body, /Poucas fichas/, '6 fichas bastam');
  assert.match(res.body, /href="\/admin\/c\/\d+\/leituras"[^>]*>Leituras/, 'item no menu');
});

test('REL-01: período com De/até e os atalhos, como na tela Atendimento', async () => {
  const s = await screen();
  await s.note(0, { ratings: ['fez'] });
  await s.note(5, { ratings: ['fez'] });
  await s.note(20, { ratings: ['fez'] });
  const count = async (q: string) => s.tile((await s.get(q)).body, 'Conversas com ficha') ?? '0';
  assert.equal(await count(''), '3', 'padrão: 30 dias');
  assert.equal(await count('?atalho=30'), '3');
  assert.equal(await count('?atalho=7'), '2');
  assert.equal(await count(`?de=${addDays(s.today, -25)}&ate=${addDays(s.today, -10)}`), '1');
  const ontem = await s.get('?atalho=ontem');
  assert.ok(ontem.body.includes(`name="de" value="${addDays(s.today, -1)}"`));
  assert.match(ontem.body, /Nenhuma ficha salva neste período/);
  const bad = await s.get(`?de=${s.today}&ate=${addDays(s.today, -3)}`);
  assert.match(bad.body, /data inicial vem depois da final/);
  assert.equal((await s.get('?de=x&ate=y')).statusCode, 200);
});

test('REL-01: estado vazio sem fichas e aviso com menos de 5', async () => {
  const s = await screen();
  const empty = await s.get();
  assert.match(empty.body, /Nenhuma ficha salva neste período/);
  assert.match(empty.body, /href="\/admin\/c\/\d+\/conversas"/);
  assert.doesNotMatch(empty.body, /tile-value/);
  for (let i = 0; i < 4; i++) await s.note(1, { ratings: ['fez', 'nao_fez'] });
  const few = await s.get();
  assert.match(few.body, /Poucas fichas neste período \(4, menos de 5\)/);
  assert.equal(s.tile(few.body, 'Conversas com ficha'), '4');
  await s.note(1, { ratings: ['fez'] });
  assert.doesNotMatch((await s.get()).body, /Poucas fichas/);
});

test('Leituras: usuário de loja recebe acesso negado', async () => {
  const s = await screen();
  await s.note(1, { ratings: ['fez'] });
  const loja = await s.get('', s.loja);
  assert.equal(loja.statusCode, 303);
  assert.equal(loja.headers.location, '/painel');
  assert.equal((await s.app.inject({ method: 'GET', url: `/admin/c/${s.client.id}/leituras` })).statusCode, 303);
  assert.equal((await s.get('', s.admin)).statusCode, 200);
});
