import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, contacts, conversationMessages, conversations, readingNotes, readingOptions, sales } from '../src/db/schema.js';
import { conversationScreen } from '../src/services/conversationContent.js';
import { conversationsView, findConversation, noteForm, saveNoteForm } from '../src/services/conversationScreens.js';
import { setup } from './helpers.js';

const T = Date.now();

async function screen() {
  const ctx = await setup();
  const conv = async (opts: { contact?: boolean; sale?: boolean } = {}) => {
    const phone = `+55119${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    const [row] = await ctx.db.insert(conversations).values({ clientId: ctx.client.id, phone, startedBy: 'cliente', startedAt: T, firstClientAt: T, lastMessageAt: T, lastSender: 'cliente' }).returning();
    await ctx.db.insert(conversationMessages).values({ conversationId: row!.id, clientId: ctx.client.id, waId: `${phone}-0`, sender: 'cliente', sentAt: T, kind: 'texto', content: 'apagado' });
    if (opts.contact || opts.sale) {
      const [c] = await ctx.db.insert(contacts).values({ clientId: ctx.client.id, phone, firstMessageAt: T, lastMessageAt: T, origem: 'anuncio', status: opts.sale ? 'vendeu' : 'aberto', statusAt: T }).returning();
      if (opts.sale) await ctx.db.insert(sales).values({ clientId: ctx.client.id, contactId: c!.id, valorCentavos: 5000, soldAt: T, createdAt: T, updatedAt: T });
    }
    return row!.id;
  };
  const opt = (kind: 'motivo' | 'objecao' | 'criterio', i: number) => ctx.db.select().from(readingOptions).where(eq(readingOptions.kind, kind)).orderBy(readingOptions.position).then((r) => r[i]!);
  const client = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  /** The conversation and its note as the screen of Next reads them. */
  const view = async (id: number) => (await conversationScreen(ctx.db, null, await client(), id))!;
  const ficha = async (id: number) => noteForm(ctx.db, await client(), id);
  /** "Salvar ficha", as the api of Next does it; null when the conversation is not this store's. */
  const post = async (id: number, data: Record<string, unknown>) => ((await findConversation(ctx.db, await client(), id)) ? saveNoteForm(ctx.db, await client(), id, data) : null);
  return { ...ctx, conv, opt, view, ficha, post, client };
}

// The markup, the gestures and who may open the screen are Next's: `web/adminConversation.test.ts`.
test('FIC-01 AC01: a ficha aparece ao lado das mensagens com todos os campos', async () => {
  const s = await screen();
  const id = await s.conv({ contact: true });
  const { ficha } = await s.view(id);
  assert.deepEqual(ficha.leads.map((l) => l.rotulo), ['Não avaliado', 'Bom', 'Médio', 'Ruim']);
  assert.ok(ficha.motivos.length > 0 && ficha.objecoes.length > 0);
  assert.equal(ficha.temVenda, false);
  assert.deepEqual(ficha.criterios.map((c) => c.nome).filter((n) => ['Abertura', 'Descoberta', 'Oferta', 'Condução', 'Follow-up'].includes(n)).length, 5);
  assert.deepEqual(ficha.avaliacoes.map((r) => r.rotulo), ['Fez', 'Parcial', 'Não fez', 'Não se aplica']);
  assert.deepEqual([ficha.obsMax, ficha.salvaEm, ficha.nota], [2000, null, null]);
});

test('FIC-01 AC02: ler, marcar Preço, dois critérios Fez e um Parcial mostra 5/6 e a conversa sai na lista com essa nota', async () => {
  const s = await screen();
  const id = await s.conv({ contact: true });
  const motivo = await s.opt('motivo', 0);
  const [c1, c2, c3, c4] = [await s.opt('criterio', 0), await s.opt('criterio', 1), await s.opt('criterio', 2), await s.opt('criterio', 3)];
  const res = await s.post(id, { lead: 'bom', motivo: String(motivo.id), [`crit_${c1.id}`]: 'fez', [`crit_${c2.id}`]: 'fez', [`crit_${c3.id}`]: 'parcial', [`crit_${c4.id}`]: 'na', bom: '1', obs: 'preço foi o motivo' });
  assert.deepEqual(res, { ok: true, mensagem: 'Ficha salva.' });
  const page = await s.ficha(id);
  assert.deepEqual([page.nota, page.motivo, page.lead, page.bom, page.obs], ['Nota 5/6', motivo.id, 'bom', true, 'preço foi o motivo']);
  assert.equal(page.criterios.find((c) => c.id === c3.id)!.valor, 'parcial');
  assert.match(page.salvaEm!, /^\d\d\/\d\d\/\d{4}/);
  const list = await conversationsView(s.db, await s.client(), {});
  assert.deepEqual(list.linhas.find((l) => l.id === id)!.ficha, { titulo: 'Lead bom', nota: '5 de 6' });
});

test('FIC-01: editar depois troca os valores, e dois marcadores e várias objeções funcionam', async () => {
  const s = await screen();
  const id = await s.conv();
  const [o1, o2] = [await s.opt('objecao', 0), await s.opt('objecao', 3)];
  await s.post(id, { lead: 'ruim', obs: 'primeira' });
  const res = await s.post(id, { lead: 'medio', objecao: [String(o1.id), String(o2.id)], bom: '1', treino: '1', obs: 'editada' });
  assert.equal(res!.ok, true);
  const note = (await s.db.select().from(readingNotes))[0]!;
  assert.deepEqual([note.leadQuality, note.goodExample, note.needsTraining, note.observation], ['medio', true, true, 'editada']);
  assert.deepEqual((await s.ficha(id)).objecoes.filter((o) => o.marcada).map((o) => o.id), [o1.id, o2.id]);
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
});

test('FIC-01: com venda o motivo de perda some do formulário e não é gravado', async () => {
  const s = await screen();
  const id = await s.conv({ sale: true });
  assert.equal((await s.ficha(id)).temVenda, true);
  const motivo = await s.opt('motivo', 0);
  await s.post(id, { lead: 'bom', motivo: String(motivo.id) });
  assert.equal((await s.db.select().from(readingNotes))[0]!.lossReasonId, null);
});

test('FIC-01: com o conteúdo apagado a ficha continua editável; sem contato também', async () => {
  const s = await screen();
  const id = await s.conv();
  const page = await s.view(id);
  assert.equal(page.apagado, true);
  assert.equal(page.contato, null);
  assert.ok(page.ficha);
  assert.equal((await s.post(id, { lead: 'bom', obs: 'sem contato e sem conteúdo' }))!.ok, true);
  assert.equal((await s.db.select().from(readingNotes))[0]!.observation, 'sem contato e sem conteúdo');
});

test('FIC-01: observação grande demais é recusada com o motivo; item ocultado só aparece onde já estava', async () => {
  const s = await screen();
  const id = await s.conv();
  const motivo = await s.opt('motivo', 2);
  const long = await s.post(id, { lead: 'ruim', motivo: String(motivo.id), obs: 'x'.repeat(2001) });
  assert.equal(long!.ok, false);
  assert.match((long as { erro: string }).erro, /A observação pode ter até 2000 caracteres/);
  assert.equal((await s.db.select().from(readingNotes)).length, 0);
  // oculto: aparece só na ficha que já o tem
  await s.post(id, { motivo: String(motivo.id) });
  const other = await s.conv();
  await s.db.update(readingOptions).set({ hidden: true }).where(eq(readingOptions.id, motivo.id));
  const kept = await s.ficha(id);
  assert.equal(kept.motivo, motivo.id);
  assert.match(kept.motivos.find((o) => o.id === motivo.id)!.nome, /\(oculto\)$/);
  assert.equal((await s.ficha(other)).motivos.some((o) => o.id === motivo.id), false);
  // valores forjados não gravam
  assert.equal((await s.post(other, { lead: 'otimo' }))!.ok, false);
  assert.equal((await s.post(other, { motivo: String(motivo.id) }))!.ok, false, 'oculto não pode ser escolhido de novo');
  assert.equal(await s.post(99999, { lead: 'bom' }), null);
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
});
