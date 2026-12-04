import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients, conversationBlocks, conversationMessages, conversations, readingNotes } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { createClient } from '../src/services/accounts.js';
import { conversationScreen, endConversation } from '../src/services/conversationContent.js';
import { conversationsView, noteForm, saveNoteForm } from '../src/services/conversationScreens.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { ignoreContact } from '../src/services/conversations/lifecycle.js';
import { hideOption, listOptions } from '../src/services/readingNotes.js';
import { addLead, MIN } from './alertSeed.js';
import { setup } from './helpers.js';

const TZ = 'America/Sao_Paulo';
const NOW = fromLocal('2026-12-02', TZ, '15:00');
const dir = mkdtempSync(join(tmpdir(), 'tracelead-conv-'));
const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
after(() => content.close());

async function seeded() {
  const ctx = await setup({ contentStore: content });
  const [client] = await ctx.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, ctx.client.id)).returning();
  const leads = [];
  for (let i = 0; i < 4; i++) leads.push(await addLead(ctx.db, client!, [['c', NOW - (10 - i) * MIN]], { name: `Pessoa ${i}` }));
  return { ...ctx, client: client!, leads };
}

/** A fixed sequence, so that a draw can be repeated. */
const fixed = (value: number) => () => value;

test('NAR-04 AC11: a amostra do endereço volta na mesma ordem, com a coluna Ficha atualizada', async () => {
  const s = await seeded();
  const drawn = await conversationsView(s.db, s.client, { acao: 'sortear', n: '3' }, fixed(0), NOW);
  assert.equal(drawn.titulo, '3 conversas sorteadas sem ficha');
  assert.equal(drawn.amostra, drawn.linhas.map((l) => l.id).join(','));
  assert.equal(drawn.linhas.length, 3);
  const first = drawn.linhas[0]!.id;
  assert.equal((await saveNoteForm(s.db, s.client, first, { lead: 'bom' })).ok, true);

  const again = await conversationsView(s.db, s.client, { n: '3', amostra: drawn.amostra! }, fixed(0.99), NOW);
  assert.equal(again.amostra, drawn.amostra);
  assert.deepEqual(again.linhas[0]!.ficha, { titulo: 'Lead bom', nota: null });
  assert.deepEqual(again.linhas.slice(1).map((l) => l.ficha), [null, null]);
});

test('NAR-04 AC12: sortear de novo usa o filtro atual e ignora a amostra anterior', async () => {
  const s = await seeded();
  const only = await conversationsView(s.db, s.client, { acao: 'sortear', n: '5', q: 'Pessoa 2', amostra: String(s.leads[0]!.conversationId) }, Math.random, NOW);
  assert.deepEqual(only.linhas.map((l) => l.contato), ['Pessoa 2']);
  assert.equal(only.titulo, '1 conversa sorteada sem ficha');
});

test('NAR-04 AC13: a conversa que deixou de existir sai da amostra, e a de outra loja não entra', async () => {
  const s = await seeded();
  const other = await createClient(s.db, { name: 'Outra' });
  const foreign = await addLead(s.db, other, [['c', NOW]]);
  const ids = [s.leads[2]!, s.leads[0]!, s.leads[1]!].map((l) => l.conversationId);
  await ignoreContact({ db: s.db, store: content }, s.client.id, s.leads[0]!.phone);
  const r = await conversationsView(s.db, s.client, { amostra: [...ids, foreign.conversationId].join(',') }, Math.random, NOW);
  assert.deepEqual(r.linhas.map((l) => l.id), [ids[0], ids[2]]);
});

test('NAR-01 AC19: a lista vem pronta, e o filtro vazio e a amostra vazia dizem o seu texto', async () => {
  const s = await seeded();
  const all = await conversationsView(s.db, s.client, {}, Math.random, NOW);
  assert.deepEqual([all.amostra, all.titulo, all.pagina, all.paginas, all.conteudo], [null, '4 conversas, da mais recente para a mais antiga.', 1, 1, true]);
  assert.deepEqual(all.linhas[0], {
    id: s.leads[3]!.conversationId, contato: 'Pessoa 3', telefone: all.linhas[0]!.telefone, origem: 'Anúncio', campanha: null,
    resultado: 'Aberto', ficha: null, primeiro: '02/12/2026 14:53',
 ultima: '02/12/2026 14:53', falouPorUltimo: 'Cliente',
  });
  assert.ok(all.linhas[0]!.telefone);
  const none = await conversationsView(s.db, s.client, { q: 'ninguém' }, Math.random, NOW);
  assert.deepEqual([none.linhas, none.vazio], [[], 'Nenhuma conversa com estes filtros.']);
  const drawn = await conversationsView(s.db, s.client, { q: 'ninguém', acao: 'sortear' }, Math.random, NOW);
  assert.deepEqual([drawn.amostra, drawn.vazio], ['', 'Nenhuma conversa sem ficha neste filtro para sortear.']);
});

test('NAR-01 AC21: a ficha de uma conversa que não existe ou é de outra loja não vem', async () => {
  const s = await seeded();
  const other = await createClient(s.db, { name: 'Outra' });
  const foreign = await addLead(s.db, other, [['c', NOW]]);
  for (const id of [foreign.conversationId, 9999, 'abc', `0${s.leads[0]!.conversationId}`]) {
    assert.equal(await conversationScreen(s.db, content, s.client, id), null, String(id));
    assert.equal(await endConversation(s.db, content, s.client, id, 'ignorar'), null, String(id));
  }
  assert.equal((await s.db.select().from(conversations)).length, 5);
});

test('NAR-01 AC22: a ficha vem pronta do serviço, com o texto aberto, o contato e as opções', async () => {
  const s = await seeded();
  const lead = s.leads[0]!;
  const [message] = await s.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  await s.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, message!.id));
  content.putText(s.client.id, message!.id, 'quero o preço');
  const [hidden] = await listOptions(s.db, 'objecao');
  await hideOption(s.db, hidden!.id);

  const d = (await conversationScreen(s.db, content, s.client, String(lead.conversationId)))!;
  assert.deepEqual([d.titulo, d.pagina, d.paginas, d.total], ['Pessoa 0', 1, 1, '1 mensagen registrada. Página 1 de 1.']);
  assert.deepEqual(d.mensagens.map((m) => [m.quem, m.quando, m.corpo]), [['Cliente', '02/12/2026 14:50', { tipo: 'texto', texto: 'quero o preço' }]]);
  assert.deepEqual(d.contato, { origem: 'Anúncio', campanha: '—', etapa: '—', status: 'Aberto', venda: '—' });
  assert.deepEqual([d.ficha.salvaEm, d.ficha.nota, d.ficha.temVenda, d.ficha.lead], [null, null, false, '']);
  assert.ok(!d.ficha.objecoes.some((o) => o.id === hidden!.id), 'item oculto não é oferecido');
});

test('NAR-04 AC1: salvar a ficha grava o preenchido e a ficha passa a mostrar nota e data', async () => {
  const s = await seeded();
  const id = s.leads[0]!.conversationId;
  const [criterio] = await listOptions(s.db, 'criterio');
  const [objecao] = await listOptions(s.db, 'objecao');
  const r = await saveNoteForm(s.db, s.client, id, { lead: 'medio', objecao: [String(objecao!.id)], [`crit_${criterio!.id}`]: 'fez', bom: '1', obs: 'ligar' });
  assert.deepEqual(r, { ok: true, mensagem: 'Ficha salva.' });
  const form = await noteForm(s.db, s.client, id);
  assert.match(form.salvaEm!, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.deepEqual([form.nota, form.lead, form.bom, form.treino, form.obs], ['Nota 2/2', 'medio', true, false, 'ligar']);
  assert.deepEqual(form.objecoes.filter((o) => o.marcada).map((o) => o.id), [objecao!.id]);
  assert.equal(form.criterios[0]!.valor, 'fez');
});

test('NAR-04 AC2: a ficha recusada diz a mensagem de hoje e grava nada', async () => {
  const s = await seeded();
  const r = await saveNoteForm(s.db, s.client, s.leads[0]!.conversationId, { obs: 'x'.repeat(2001) });
  assert.deepEqual(r, { ok: false, erro: 'A observação pode ter até 2000 caracteres (tem 2001).' });
  assert.deepEqual(await s.db.select().from(readingNotes), []);
});

test('NAR-04 AC8: limpar apaga o texto e bloqueia o número; ignorar apaga a conversa', async () => {
  const s = await seeded();
  const [lead, gone] = s.leads;
  const [message] = await s.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead!.conversationId));
  content.putText(s.client.id, message!.id, 'quero o preço');
  assert.deepEqual(await endConversation(s.db, content, s.client, lead!.conversationId, 'limpar'), {
    chave: 'limpa', mensagem: 'Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.',
  });
  assert.equal(content.getText(message!.id), null);
  assert.deepEqual(await endConversation(s.db, content, s.client, gone!.conversationId, 'ignorar'), {
    chave: 'ignorada', mensagem: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.',
  });
  assert.equal((await s.db.select().from(conversations).where(eq(conversations.id, gone!.conversationId))).length, 0);
  assert.deepEqual((await s.db.select().from(conversationBlocks)).map((b) => b.kind).sort(), ['ignorada', 'limpa']);
});
