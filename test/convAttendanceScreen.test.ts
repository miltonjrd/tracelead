import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, conversationMessages, conversations, type ConversationMode } from '../src/db/schema.js';
import { addDays, localDate } from '../src/lib/time.js';
import { attendanceView } from '../src/services/analysisView.js';
import { setup } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

async function screen(mode: ConversationMode = 'metrics') {
  const ctx = await setup();
  await ctx.db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, ctx.client.id));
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
  /** What the screen of Next draws for the parameters of its address (`web/adminAttendance.test.ts`). */
  const get = async (query = '') => {
    const client = (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
    return attendanceView(ctx.db, client, Object.fromEntries(new URLSearchParams(query)));
  };
  const today = localDate(Date.now(), ctx.client.timezone);
  return { ...ctx, conv, get, today };
}

const tileValue = (data: Awaited<ReturnType<typeof attendanceView>>, label: string) => data.dados?.blocos.find((b) => b.rotulo === label)?.valor;

test('MET-01 AC01: abre com os últimos 30 dias e só conta conversas com primeira mensagem do cliente no período', async () => {
  const s = await screen();
  await s.conv(Date.now() - 2 * DAY, 3);
  await s.conv(Date.now() - 20 * DAY, 90);
  await s.conv(Date.now() - 45 * DAY, 1);
  const data = await s.get();
  assert.deepEqual([data.periodo.de, data.periodo.ate], [addDays(s.today, -29), s.today]);
  assert.equal(tileValue(data, 'Conversas'), '2');
});

test('MET-01 AC02: escolhe o período por De/até e pelos atalhos Ontem, 7 dias e 30 dias', async () => {
  const s = await screen();
  await s.conv(Date.now() - 1 * DAY, 2);
  await s.conv(Date.now() - 5 * DAY, 2);
  await s.conv(Date.now() - 12 * DAY, 2);
  const count = async (q: string) => tileValue(await s.get(q), 'Conversas') ?? '0';
  assert.equal(await count('?atalho=30'), '3');
  assert.equal(await count('?atalho=7'), '2');
  assert.equal(await count(`?de=${addDays(s.today, -14)}&ate=${addDays(s.today, -10)}`), '1');
  const ontem = (await s.get('?atalho=ontem')).periodo;
  assert.deepEqual(ontem, { de: addDays(s.today, -1), ate: addDays(s.today, -1), atalho: 'ontem' });
  assert.equal((await s.get(`?de=${addDays(s.today, -14)}&ate=${addDays(s.today, -10)}`)).periodo.de, addDays(s.today, -14));
  const bad = await s.get(`?de=${s.today}&ate=${addDays(s.today, -3)}`);
  assert.match(bad.erro!, /data inicial vem depois da final/);
  assert.equal(tileValue(bad, 'Conversas'), '3', 'volta aos 30 dias');
  assert.equal((await s.get('?de=lixo&ate=x')).erro, null);
});

test('MET-01 AC13: loja desligada ou sem conversas no período mostra o estado vazio com o que fazer', async () => {
  const off = await screen('off');
  const a = await off.get();
  assert.deepEqual([a.estado, a.dados], ['desligado', null]);

  const empty = await screen('metrics');
  const b = await empty.get();
  assert.equal(b.estado, 'vazio');
  assert.equal(b.desde, 'Ainda não há mensagens registradas.');
  await empty.conv(Date.now() - 60 * DAY, 1);
  const c = await empty.get();
  assert.equal(c.estado, 'vazio');
  assert.match(c.desde!, /Há mensagens registradas desde/);
});

test('CFG-01 AC03: o horário comercial alterado vale para as conversas já registradas', async () => {
  const s = await screen();
  const noon = Date.now() - 3 * DAY;
  await s.conv(noon, 2);
  await s.conv(noon + 60 * MIN, 10);
  const open = JSON.stringify(Array.from({ length: 7 }, () => ({ start: '00:00', end: '23:59' })));
  const closed = JSON.stringify(Array.from({ length: 7 }, () => null));
  await s.db.update(clients).set({ businessHours: open }).where(eq(clients.id, s.client.id));
  const titles = async () => {
    const d = (await s.get()).dados!;
    return [d.noHorario.titulo, d.foraDoHorario.titulo];
  };
  assert.deepEqual(await titles(), ['Começaram no horário comercial (2)', 'Começaram fora do horário (0)']);
  await s.db.update(clients).set({ businessHours: closed }).where(eq(clients.id, s.client.id));
  assert.deepEqual(await titles(), ['Começaram no horário comercial (0)', 'Começaram fora do horário (2)']);
});

// Who is let in (store user, no session, unknown store) is in `web/adminAttendance.test.ts`.
test('Atendimento: mostra mediana, faixas e cruzamentos', async () => {
  const s = await screen();
  await s.conv(Date.now() - DAY, 2);
  await s.conv(Date.now() - DAY - 5 * MIN, 40);
  await s.conv(Date.now() - 3 * DAY, null);
  const data = await s.get();
  assert.equal(tileValue(data, 'Mediana da primeira resposta'), '21 min');
  assert.equal(tileValue(data, 'Sem resposta'), '1');
  assert.equal(data.dados!.resultado, null, 'nenhuma conversa ligada a um contato');
});
