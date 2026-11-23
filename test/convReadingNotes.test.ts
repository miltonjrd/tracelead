import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, readingNotes, sales, type Client } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { addOption, hideOption, listOptions, loadNote, OBSERVATION_MAX, renameOption, saveNote, scoreNote } from '../src/services/readingNotes.js';

const T = Date.UTC(2026, 10, 23, 15, 0, 0);

async function setup() {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) })) as Client;
  let n = 0;
  const conv = async (opts: { contact?: boolean; sale?: boolean } = {}) => {
    n++;
    const phone = `+55119000000${String(n).padStart(2, '0')}`;
    const [row] = await db.insert(conversations).values({ clientId: client.id, phone, startedBy: 'cliente', startedAt: T, firstClientAt: T, lastMessageAt: T, lastSender: 'cliente' }).returning();
    await db.insert(conversationMessages).values({ conversationId: row!.id, clientId: client.id, waId: `${phone}-0`, sender: 'cliente', sentAt: T, kind: 'texto' });
    if (opts.contact || opts.sale) {
      const [c] = await db.insert(contacts).values({ clientId: client.id, phone, firstMessageAt: T, lastMessageAt: T, origem: 'anuncio', status: opts.sale ? 'vendeu' : 'aberto', statusAt: T }).returning();
      if (opts.sale) await db.insert(sales).values({ clientId: client.id, contactId: c!.id, valorCentavos: 1000, soldAt: T, createdAt: T, updatedAt: T });
    }
    return row!.id;
  };
  const criteria = await listOptions(db, 'criterio');
  const reasons = await listOptions(db, 'motivo');
  const objections = await listOptions(db, 'objecao');
  return { db, client, conv, criteria, reasons, objections };
}

test('FIC-01 AC03: a nota soma Fez 2, Parcial 1, Não fez 0 e deixa "Não se aplica" fora do total e do máximo', async () => {
  assert.deepEqual(scoreNote(['fez', 'fez', 'parcial']), { points: 5, max: 6 });
  assert.deepEqual(scoreNote(['fez', 'nao_fez', 'na', 'na', 'parcial', 'fez']), { points: 5, max: 8 });
  assert.deepEqual(scoreNote(['na', 'na', 'na', 'na', 'na', 'na']), { points: 0, max: 0 });
  const s = await setup();
  assert.equal(s.criteria.length, 6);
  assert.deepEqual(s.criteria.map((c) => c.name), ['Abertura', 'Descoberta', 'Oferta', 'Objeções', 'Condução', 'Follow-up']);
  const id = await s.conv();
  const r = await saveNote(s.db, s.client, id, { criteria: { [s.criteria[0]!.id]: 'fez', [s.criteria[1]!.id]: 'fez', [s.criteria[2]!.id]: 'parcial', [s.criteria[3]!.id]: 'na' } }, T);
  assert.deepEqual(r, { ok: true, score: { points: 5, max: 6 } });
  assert.deepEqual((await loadNote(s.db, id))!.score, { points: 5, max: 6 });
});

test('FIC-01 AC04: com venda o motivo de perda é ocultado e não é gravado', async () => {
  const s = await setup();
  const sold = await s.conv({ sale: true });
  const open = await s.conv({ contact: true });
  const reason = s.reasons[0]!.id;
  assert.equal((await saveNote(s.db, s.client, sold, { lossReasonId: reason, leadQuality: 'bom' }, T)).ok, true);
  assert.equal((await loadNote(s.db, sold))!.lossReasonId, null);
  assert.equal((await saveNote(s.db, s.client, open, { lossReasonId: reason }, T)).ok, true);
  assert.equal((await loadNote(s.db, open))!.lossReasonId, reason, 'sem venda o motivo vale');
});

test('FIC-01 AC05: guarda todos os campos e a data, e permite editar depois', async () => {
  const s = await setup();
  const id = await s.conv({ contact: true });
  const first = await saveNote(s.db, s.client, id, {
    leadQuality: 'medio',
    lossReasonId: s.reasons[1]!.id,
    objectionIds: [s.objections[0]!.id, s.objections[2]!.id, s.objections[0]!.id],
    criteria: { [s.criteria[0]!.id]: 'fez', [s.criteria[4]!.id]: 'nao_fez' },
    goodExample: true,
    needsTraining: false,
    observation: '  gostei da abertura  ',
  }, T);
  assert.equal(first.ok, true);
  const a = (await loadNote(s.db, id))!;
  assert.deepEqual([a.leadQuality, a.lossReasonId, a.goodExample, a.needsTraining, a.observation, a.updatedAt], ['medio', s.reasons[1]!.id, true, false, 'gostei da abertura', T]);
  assert.deepEqual([...a.objectionIds].sort(), [s.objections[0]!.id, s.objections[2]!.id].sort(), 'sem duplicar');
  assert.deepEqual(a.criteria, { [s.criteria[0]!.id]: 'fez', [s.criteria[4]!.id]: 'nao_fez' });
  // editar troca tudo e atualiza a data
  const second = await saveNote(s.db, s.client, id, { leadQuality: 'bom', objectionIds: [s.objections[1]!.id], criteria: { [s.criteria[0]!.id]: 'parcial' }, needsTraining: true }, T + 5000);
  assert.equal(second.ok, true);
  const b = (await loadNote(s.db, id))!;
  assert.deepEqual([b.leadQuality, b.lossReasonId, b.objectionIds, b.criteria, b.goodExample, b.needsTraining, b.observation, b.updatedAt], ['bom', null, [s.objections[1]!.id], { [s.criteria[0]!.id]: 'parcial' }, false, true, '', T + 5000]);
  assert.equal((await s.db.select().from(readingNotes)).length, 1, 'continua uma ficha só');
});

test('FIC-01: a observação aceita 2000 caracteres e recusa mais, sem salvar nada; entradas inválidas são recusadas', async () => {
  const s = await setup();
  const id = await s.conv();
  assert.equal((await saveNote(s.db, s.client, id, { observation: 'x'.repeat(OBSERVATION_MAX) }, T)).ok, true);
  const refused = await saveNote(s.db, s.client, id, { leadQuality: 'ruim', observation: 'x'.repeat(OBSERVATION_MAX + 1) }, T);
  assert.equal(refused.ok, false);
  assert.match(refused.ok ? '' : refused.error, /2000 caracteres/);
  assert.equal((await loadNote(s.db, id))!.leadQuality, null, 'nada mudou');
  const bad = (input: Parameters<typeof saveNote>[3]) => saveNote(s.db, s.client, id, input, T).then((r) => r.ok);
  assert.equal(await bad({ leadQuality: 'otimo' as never }), false);
  assert.equal(await bad({ lossReasonId: s.objections[0]!.id }), false, 'objeção não é motivo');
  assert.equal(await bad({ objectionIds: [s.reasons[0]!.id] }), false);
  assert.equal(await bad({ criteria: { [s.reasons[0]!.id]: 'fez' } }), false, 'motivo não é critério');
  assert.equal(await bad({ criteria: { [s.criteria[0]!.id]: 'talvez' as never } }), false);
  assert.equal(await bad({ objectionIds: [99999] }), false);
  const other = await createClient(s.db, { name: 'Outra' });
  const otherClient = (await s.db.query.clients.findFirst({ where: eq(clients.id, other.id) })) as Client;
  assert.equal((await saveNote(s.db, otherClient, id, {}, T)).ok, false, 'conversa de outra loja');
  assert.equal((await saveNote(s.db, s.client, 99999, {}, T)).ok, false);
});

test('FIC-01 AC06: com o conteúdo apagado a ficha continua e pode ser editada', async () => {
  const s = await setup();
  const id = await s.conv();
  await saveNote(s.db, s.client, id, { leadQuality: 'bom', observation: 'ficha feita' }, T);
  await s.db.update(conversationMessages).set({ content: 'apagado' });
  assert.equal((await loadNote(s.db, id))!.observation, 'ficha feita');
  assert.equal((await saveNote(s.db, s.client, id, { leadQuality: 'ruim', observation: 'ficha editada depois' }, T + 1)).ok, true);
  assert.equal((await loadNote(s.db, id))!.observation, 'ficha editada depois');
});

test('FIC-01 AC08: ocultar um motivo ou objeção em uso o tira das novas fichas e mantém as antigas', async () => {
  const s = await setup();
  const a = await s.conv();
  const b = await s.conv();
  const reason = s.reasons[0]!;
  const objection = s.objections[0]!;
  await saveNote(s.db, s.client, a, { lossReasonId: reason.id, objectionIds: [objection.id] }, T);
  const hidden = await hideOption(s.db, reason.id);
  assert.deepEqual(hidden, { ok: true, inUse: 1 });
  await hideOption(s.db, objection.id);
  assert.ok(!(await listOptions(s.db, 'motivo')).some((o) => o.id === reason.id), 'some da lista de novas fichas');
  assert.ok((await listOptions(s.db, 'motivo', { includeHidden: true })).some((o) => o.id === reason.id));
  // a ficha antiga continua com ele e pode ser editada sem perdê-lo
  assert.equal((await loadNote(s.db, a))!.lossReasonId, reason.id);
  assert.equal((await saveNote(s.db, s.client, a, { lossReasonId: reason.id, objectionIds: [objection.id], leadQuality: 'bom' }, T + 1)).ok, true);
  assert.equal((await loadNote(s.db, a))!.lossReasonId, reason.id);
  // uma ficha nova não pode escolhê-lo
  const refused = await saveNote(s.db, s.client, b, { lossReasonId: reason.id }, T);
  assert.equal(refused.ok, false);
  assert.match(refused.ok ? '' : refused.error, /ocultado/);
  assert.equal((await saveNote(s.db, s.client, b, { objectionIds: [objection.id] }, T)).ok, false);
  // mostrar de novo
  assert.equal((await hideOption(s.db, reason.id, false)).ok, true);
  assert.equal((await saveNote(s.db, s.client, b, { lossReasonId: reason.id }, T)).ok, true);
  // critérios são fixos
  assert.equal((await hideOption(s.db, s.criteria[0]!.id)).ok, false);
  assert.equal((await hideOption(s.db, 99999)).ok, false);
});

test('FIC-01 AC09: conversa sem contato aceita a ficha do mesmo jeito', async () => {
  const s = await setup();
  const id = await s.conv();
  assert.equal((await s.db.select().from(contacts)).length, 0);
  const r = await saveNote(s.db, s.client, id, { leadQuality: 'ruim', lossReasonId: s.reasons[0]!.id, criteria: { [s.criteria[0]!.id]: 'fez' } }, T);
  assert.deepEqual(r, { ok: true, score: { points: 2, max: 2 } });
  assert.equal((await loadNote(s.db, id))!.lossReasonId, s.reasons[0]!.id, 'sem contato não há venda: o motivo vale');
});

test('FIC-01: adicionar e renomear opções, com nome livre, sem repetir e os critérios fixos', async () => {
  const s = await setup();
  const added = await addOption(s.db, 'motivo', '  Achou   longe  ');
  assert.equal(added.ok, true);
  const list = await listOptions(s.db, 'motivo');
  assert.equal(list[list.length - 1]!.name, 'Achou longe');
  assert.equal(list[list.length - 1]!.position, Math.max(...list.map((o) => o.position)));
  assert.equal((await addOption(s.db, 'motivo', 'achou LONGE')).ok, false, 'sem nome repetido');
  assert.equal((await addOption(s.db, 'motivo', '   ')).ok, false);
  assert.equal((await addOption(s.db, 'objecao', 'x'.repeat(81))).ok, false);
  assert.equal((await addOption(s.db, 'criterio', 'Sétimo')).ok, false, 'os seis critérios são fixos');
  if (added.ok) {
    assert.equal((await renameOption(s.db, added.id, 'Achou muito longe')).ok, true);
    assert.equal((await renameOption(s.db, added.id, s.reasons[0]!.name)).ok, false, 'nome de outro item');
    assert.equal((await renameOption(s.db, added.id, 'Achou muito longe')).ok, true, 'o próprio nome não conta como repetido');
  }
  assert.equal((await renameOption(s.db, s.criteria[0]!.id, 'Primeiro contato')).ok, true, 'critério pode ser renomeado');
  assert.equal((await listOptions(s.db, 'criterio'))[0]!.name, 'Primeiro contato');
  assert.equal((await renameOption(s.db, 99999, 'x')).ok, false);
});
