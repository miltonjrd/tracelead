import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, conversationMessages, conversations, type ConversationMode } from '../src/db/schema.js';
import { addDays, localDate } from '../src/lib/time.js';
import { login, setup } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

async function screen(mode: ConversationMode = 'metrics') {
  const ctx = await setup();
  await ctx.db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, ctx.client.id));
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const store = await login(ctx.app, 'loja', 'loja-pass-123');
  let n = 0;
  const conv = async (firstClientAt: number, replyAfterMin: number | null) => {
    n++;
    const phone = `+5511900000${String(n).padStart(3, '0')}`;
    const msgs: ['cliente' | 'loja', number][] = [['cliente', firstClientAt]];
    if (replyAfterMin !== null) msgs.push(['loja', firstClientAt + replyAfterMin * MIN]);
    const [row] = await ctx.db
      .insert(conversations)
      .values({ clientId: ctx.client.id, phone, startedBy: 'cliente', startedAt: firstClientAt, firstClientAt, lastMessageAt: msgs[msgs.length - 1]![1], lastSender: msgs[msgs.length - 1]![0] })
      .returning();
    for (const [i, [sender, at]] of msgs.entries()) {
      await ctx.db.insert(conversationMessages).values({ conversationId: row!.id, clientId: ctx.client.id, waId: `${phone}-${i}`, sender, sentAt: at, kind: 'texto' });
    }
  };
  const get = (query = '', cookie = admin) => ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/atendimento${query}`, headers: { cookie } });
  const today = localDate(Date.now(), ctx.client.timezone);
  return { ...ctx, admin, store, conv, get, today };
}

const tileValue = (body: string, label: string) => new RegExp(`${label}</span><span class="tile-value">([^<]*)<`).exec(body)?.[1];

test('MET-01 AC01: abre com os últimos 30 dias e só conta conversas com primeira mensagem do cliente no período', async () => {
  const s = await screen();
  await s.conv(Date.now() - 2 * DAY, 3);
  await s.conv(Date.now() - 20 * DAY, 90);
  await s.conv(Date.now() - 45 * DAY, 1);
  const res = await s.get();
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<title>Atendimento/);
  assert.match(res.body, /name="de" value="[\d-]+"/);
  assert.ok(res.body.includes(`name="de" value="${addDays(s.today, -29)}"`));
  assert.ok(res.body.includes(`name="ate" value="${s.today}"`));
  assert.equal(tileValue(res.body, 'Conversas'), '2');
  assert.match(res.body, /href="\/admin\/c\/\d+\/atendimento"[^>]*>Atendimento/);
});

test('MET-01 AC02: escolhe o período por De/até e pelos atalhos Ontem, 7 dias e 30 dias', async () => {
  const s = await screen();
  await s.conv(Date.now() - 1 * DAY, 2);
  await s.conv(Date.now() - 5 * DAY, 2);
  await s.conv(Date.now() - 12 * DAY, 2);
  const count = async (q: string) => tileValue((await s.get(q)).body, 'Conversas') ?? '0';
  assert.equal(await count('?atalho=30'), '3');
  assert.equal(await count('?atalho=7'), '2');
  assert.equal(await count(`?de=${addDays(s.today, -14)}&ate=${addDays(s.today, -10)}`), '1');
  const ontem = await s.get('?atalho=ontem');
  assert.ok(ontem.body.includes(`name="de" value="${addDays(s.today, -1)}"`));
  assert.ok(ontem.body.includes(`name="ate" value="${addDays(s.today, -1)}"`));
  assert.match(ontem.body, /class="active" href="[^"]*atalho=ontem"/);
  const custom = await s.get(`?de=${addDays(s.today, -14)}&ate=${addDays(s.today, -10)}`);
  assert.ok(custom.body.includes(`name="de" value="${addDays(s.today, -14)}"`));
  const bad = await s.get(`?de=${s.today}&ate=${addDays(s.today, -3)}`);
  assert.equal(bad.statusCode, 200);
  assert.match(bad.body, /data inicial vem depois da final/);
  assert.equal(tileValue(bad.body, 'Conversas'), '3', 'volta aos 30 dias');
  assert.equal((await s.get('?de=lixo&ate=x')).statusCode, 200);
});

test('MET-01 AC13: loja desligada ou sem conversas no período mostra o estado vazio com o que fazer', async () => {
  const off = await screen('off');
  const a = await off.get();
  assert.equal(a.statusCode, 200);
  assert.match(a.body, /registro de conversas está desligado/);
  assert.match(a.body, new RegExp(`href="/admin/c/${off.client.id}/sistema"`));
  assert.doesNotMatch(a.body, /tile-value/);

  const empty = await screen('metrics');
  const b = await empty.get();
  assert.match(b.body, /Nenhuma conversa com mensagem do cliente neste período/);
  assert.match(b.body, /Ainda não há mensagens registradas/);
  await empty.conv(Date.now() - 60 * DAY, 1);
  const c = await empty.get();
  assert.match(c.body, /Nenhuma conversa com mensagem do cliente neste período/);
  assert.match(c.body, /Há mensagens registradas desde/);
});

test('CFG-01 AC03: o horário comercial alterado vale para as conversas já registradas', async () => {
  const s = await screen();
  const noon = Date.now() - 3 * DAY;
  await s.conv(noon, 2);
  await s.conv(noon + 60 * MIN, 10);
  const open = JSON.stringify(Array.from({ length: 7 }, () => ({ start: '00:00', end: '23:59' })));
  const closed = JSON.stringify(Array.from({ length: 7 }, () => null));
  await s.db.update(clients).set({ businessHours: open }).where(eq(clients.id, s.client.id));
  const within = await s.get();
  assert.match(within.body, /Começaram no horário comercial \(2\)/);
  assert.match(within.body, /Começaram fora do horário \(0\)/);
  await s.db.update(clients).set({ businessHours: closed }).where(eq(clients.id, s.client.id));
  const outside = await s.get();
  assert.match(outside.body, /Começaram no horário comercial \(0\)/);
  assert.match(outside.body, /Começaram fora do horário \(2\)/);
});

test('Atendimento: mostra mediana, faixas e cruzamentos, e usuário de loja não entra', async () => {
  const s = await screen();
  await s.conv(Date.now() - DAY, 2);
  await s.conv(Date.now() - DAY - 5 * MIN, 40);
  await s.conv(Date.now() - 3 * DAY, null);
  const res = await s.get();
  assert.equal(tileValue(res.body, 'Mediana da primeira resposta'), '21 min');
  assert.equal(tileValue(res.body, 'Sem resposta'), '1');
  assert.match(res.body, /Nenhuma conversa deste período está ligada a um contato/);
  const denied = await s.get('', s.store);
  assert.equal(denied.statusCode, 303);
  assert.doesNotMatch(denied.body, /tile-value/);
  const anon = await s.app.inject({ method: 'GET', url: `/admin/c/${s.client.id}/atendimento` });
  assert.equal(anon.statusCode, 303);
  assert.equal((await s.app.inject({ method: 'GET', url: '/admin/c/9999/atendimento', headers: { cookie: s.admin } })).statusCode, 404);
});
