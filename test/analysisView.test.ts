import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, readingOptions } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { attendanceView, changeOption, optionsView, readingsView } from '../src/services/analysisView.js';
import { listOptions, saveNote } from '../src/services/readingNotes.js';
import { addLead, MIN } from './alertSeed.js';
import { setup } from './helpers.js';

const TZ = 'America/Sao_Paulo';
const NOW = fromLocal('2026-12-02', TZ, '15:00');
const PERIOD_ERROR = 'A data inicial vem depois da final. Mostrando os últimos 30 dias.';

async function seeded(mode: 'off' | 'metrics' | 'content' = 'content') {
  const ctx = await setup();
  const [client] = await ctx.db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, ctx.client.id)).returning();
  return { ...ctx, client: client! };
}

test('NAR-02 AC3: data inicial depois da final volta aos últimos 30 dias com o aviso, em Atendimento e Leituras', async () => {
  const s = await seeded();
  for (const view of [attendanceView, readingsView]) {
    const r = await view(s.db, s.client, { de: '2026-12-02', ate: '2026-12-01' }, NOW);
    assert.equal(r.erro, PERIOD_ERROR);
    assert.deepEqual(r.periodo, { de: '2026-11-03', ate: '2026-12-02', atalho: '30' });
    const ok = await view(s.db, s.client, { de: '2026-12-01', ate: '2026-12-02' }, NOW);
    assert.deepEqual([ok.erro, ok.periodo], [null, { de: '2026-12-01', ate: '2026-12-02', atalho: null }]);
    assert.deepEqual((await view(s.db, s.client, { atalho: 'ontem' }, NOW)).periodo, { de: '2026-12-01', ate: '2026-12-01', atalho: 'ontem' });
  }
});

test('NAR-01 AC19: Atendimento desligado ou sem conversa e Leituras sem ficha dizem o estado', async () => {
  const off = await seeded('off');
  const a = await attendanceView(off.db, off.client, {}, NOW);
  assert.deepEqual([a.estado, a.desde, a.dados], ['desligado', null, null]);
  const on = await seeded('metrics');
  const b = await attendanceView(on.db, on.client, {}, NOW);
  assert.deepEqual([b.estado, b.desde, b.dados], ['vazio', 'Ainda não há mensagens registradas.', null]);
  assert.equal((await readingsView(on.db, on.client, {}, NOW)).dados, null);
});

test('NAR-01 AC22: o serviço de Atendimento e Leituras entrega os números e textos prontos', async () => {
  const s = await seeded();
  const at = fromLocal('2026-12-01', TZ, '10:00');
  const lead = await addLead(s.db, s.client, [['c', at], ['l', at + 3 * MIN]], { status: 'vendeu' });
  const [c1] = await listOptions(s.db, 'criterio');
  assert.equal((await saveNote(s.db, s.client, lead.conversationId, { leadQuality: 'bom', criteria: { [c1!.id]: 'nao_fez' } }, NOW)).ok, true);

  const a = await attendanceView(s.db, s.client, {}, NOW);
  assert.equal(a.estado, 'dados');
  assert.equal(a.desde, 'Há mensagens registradas desde 01/12/2026.');
  assert.deepEqual(a.dados!.blocos.map((b) => b.valor), ['1', '3 min', '0', '0']);
  assert.deepEqual(a.dados!.faixas[0], { rotulo: 'Até 5 min', conversas: 1, parte: '100%' });
  assert.equal(a.dados!.noHorario.titulo, 'Começaram no horário comercial (1)');
  assert.deepEqual(a.dados!.resultado, [{ rotulo: 'Até 5 min', vendeu: 1, naoComprou: 0, aberto: 0 }]);
  assert.deepEqual(a.dados!.porOrigem, [{ nome: 'Anúncio', contagens: [1, 0, 0, 0, 0] }]);

  const r = (await readingsView(s.db, s.client, {}, NOW + MIN)).dados!;
  assert.equal(r.poucas, 'Poucas fichas neste período (1, menos de 5): os números abaixo são pistas, não conclusões.');
  assert.deepEqual(r.blocos.map((b) => b.valor), ['1', '0%', '0%', '—']);
  assert.deepEqual(r.criterios[0], { id: c1!.id, nome: c1!.name, pior: true, fez: '0%', parcial: '0%', naoFez: '100%', avaliadas: 1 });
  assert.deepEqual(r.pior, { nome: c1!.name, naoFez: 1, avaliadas: 1 });
  assert.deepEqual(r.qualidade[0], { rotulo: 'Lead bom', vendeu: 1, naoComprou: 0, aberto: 0 });
});

test('NAR-05 AC2: o item em uso traz a confirmação de hoje e o sem uso não traz', async () => {
  const s = await seeded();
  const lead = await addLead(s.db, s.client, [['c', NOW]]);
  const [used, unused] = await listOptions(s.db, 'objecao');
  await saveNote(s.db, s.client, lead.conversationId, { objectionIds: [used!.id] });
  const list = (await optionsView(s.db, s.client)).listas.find((l) => l.tipo === 'objecao')!;
  assert.deepEqual(list.itens.find((i) => i.id === used!.id), {
    id: used!.id, nome: used!.name, oculto: false, uso: 'Em 1 ficha',
    confirmar: 'Este item está em 1 ficha. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele.',
  });
  assert.deepEqual([list.itens.find((i) => i.id === unused!.id)!.uso, list.itens.find((i) => i.id === unused!.id)!.confirmar], ['Sem uso', null]);
  assert.deepEqual((await optionsView(s.db, s.client)).listas.map((l) => [l.tipo, l.titulo, l.fixa]), [
    ['motivo', 'Motivos de perda', false], ['objecao', 'Objeções', false], ['criterio', 'Critérios de atendimento', true],
  ]);
});

test('NAR-05 AC4: ação recusada numa opção diz o motivo e grava nada; as aceitas têm a sua mensagem', async () => {
  const s = await seeded();
  const all = () => s.db.select().from(readingOptions);
  const before = await all();
  const [criterio] = await listOptions(s.db, 'criterio');
  const [motivo] = await listOptions(s.db, 'motivo');
  for (const [action, erro] of [
    [{ tipo: 'novo', kind: 'x', name: 'a' }, 'Lista inválida.'],
    [{ tipo: 'novo', kind: 'motivo', name: '  ' }, 'Escreva um nome.'],
    [{ tipo: 'novo', kind: 'motivo', name: motivo!.name }, 'Já existe um item com esse nome.'],
    [{ tipo: 'renomear', id: 9999, name: 'a' }, 'Item não encontrado.'],
    [{ tipo: 'ocultar', id: criterio!.id }, 'Os seis critérios não podem ser ocultados.'],
  ] as const) {
    assert.deepEqual(await changeOption(s.db, action), { ok: false, erro });
  }
  assert.deepEqual(await all(), before);

  const message = async (action: Parameters<typeof changeOption>[1]) => {
    const r = await changeOption(s.db, action);
    assert.ok(r.ok);
    return r.mensagem;
  };
  assert.equal(await message({ tipo: 'novo', kind: 'motivo', name: 'Frete' }), 'Item adicionado.');
  assert.equal(await message({ tipo: 'renomear', id: motivo!.id, name: 'Outro nome' }), 'Item renomeado.');
  assert.equal(await message({ tipo: 'ocultar', id: motivo!.id }), 'Item oculto. As fichas já feitas continuam com ele.');
  assert.equal(await message({ tipo: 'mostrar', id: motivo!.id }), 'Item de volta nas novas fichas.');
});
