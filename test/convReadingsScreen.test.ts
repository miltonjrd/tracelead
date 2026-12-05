import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conversations, contacts } from '../src/db/schema.js';
import { addDays, localDate } from '../src/lib/time.js';
import { listOptions, saveNote } from '../src/services/readingNotes.js';
import { readingsView } from '../src/services/analysisView.js';
import { setup } from './helpers.js';

const DAY = 24 * 60 * 60_000;

async function screen() {
  const ctx = await setup();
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
  /** What the screen of Next draws for the parameters of its address (`web/adminReadings.test.ts`). */
  const get = (query = '') => readingsView(ctx.db, ctx.client, Object.fromEntries(new URLSearchParams(query)));
  const tile = (data: Awaited<ReturnType<typeof readingsView>>, label: string) => data.dados?.blocos.find((b) => b.rotulo === label)?.valor;
  return { ...ctx, criteria, reasons, note, get, tile, today: localDate(Date.now(), ctx.client.timezone) };
}

test('REL-01 AC01: a tela mostra quantas conversas têm ficha e a nota média, mais as tabelas do relatório', async () => {
  const s = await screen();
  for (let i = 0; i < 3; i++) await s.note(1, { status: 'vendeu', ratings: ['fez', 'fez', 'fez', 'fez', 'fez', 'fez'] });
  for (let i = 0; i < 3; i++) await s.note(2, { status: 'nao_comprou', ratings: ['fez', 'nao_fez', 'parcial', 'fez', 'fez', 'fez'], reason: s.reasons[0]!.id });
  await s.note(45, { ratings: ['nao_fez'] }); // fora do período
  const data = await s.get();
  assert.equal(s.tile(data, 'Conversas com ficha'), '6');
  assert.equal(s.tile(data, 'Nota média'), '88%');
  assert.equal(s.tile(data, 'Nota média de quem comprou'), '100%');
  assert.equal(s.tile(data, 'Nota média de quem não comprou'), '75%');
  const d = data.dados!;
  // The titles of the five tables are in `web/adminReadings.test.ts`.
  assert.equal(d.motivos.find((m) => m.nome.startsWith('Preço'))!.fichas, 3);
  assert.deepEqual(d.criterios.filter((c) => c.pior).map((c) => c.nome), [s.criteria[1]!.name]);
  assert.deepEqual(d.pior, { nome: 'Descoberta', naoFez: 3, avaliadas: 6 });
  assert.equal(d.poucas, null, '6 fichas bastam');
});

test('REL-01: período com De/até e os atalhos, como na tela Atendimento', async () => {
  const s = await screen();
  await s.note(0, { ratings: ['fez'] });
  await s.note(5, { ratings: ['fez'] });
  await s.note(20, { ratings: ['fez'] });
  const count = async (q: string) => s.tile(await s.get(q), 'Conversas com ficha') ?? '0';
  assert.equal(await count(''), '3', 'padrão: 30 dias');
  assert.equal(await count('?atalho=30'), '3');
  assert.equal(await count('?atalho=7'), '2');
  assert.equal(await count(`?de=${addDays(s.today, -25)}&ate=${addDays(s.today, -10)}`), '1');
  const ontem = await s.get('?atalho=ontem');
  assert.equal(ontem.periodo.de, addDays(s.today, -1));
  assert.equal(ontem.dados, null, 'nenhuma ficha salva ontem');
  assert.match((await s.get(`?de=${s.today}&ate=${addDays(s.today, -3)}`)).erro!, /data inicial vem depois da final/);
  assert.equal((await s.get('?de=x&ate=y')).erro, null);
});

test('REL-01: estado vazio sem fichas e aviso com menos de 5', async () => {
  const s = await screen();
  assert.equal((await s.get()).dados, null);
  for (let i = 0; i < 4; i++) await s.note(1, { ratings: ['fez', 'nao_fez'] });
  const few = await s.get();
  assert.match(few.dados!.poucas!, /Poucas fichas neste período \(4, menos de 5\)/);
  assert.equal(s.tile(few, 'Conversas com ficha'), '4');
  await s.note(1, { ratings: ['fez'] });
  assert.equal((await s.get()).dados!.poucas, null);
});
// Who is let in is in `web/adminReadings.test.ts`.
