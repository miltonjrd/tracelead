import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, conversationMessages, conversations, readingNotes, readingOptions, sales } from '../src/db/schema.js';
import { conversationsView } from '../src/services/conversationScreens.js';
import { form, login, setup } from './helpers.js';

const T = Date.now();

async function screen() {
  const ctx = await setup();
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const loja = await login(ctx.app, 'loja', 'loja-pass-123');
  const base = `/admin/c/${ctx.client.id}/conversas`;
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
  const get = (id: number, cookie = admin) => ctx.app.inject({ method: 'GET', url: `${base}/${id}`, headers: { cookie } });
  const post = (id: number, data: Record<string, string>, cookie = admin) => ctx.app.inject({ method: 'POST', url: `${base}/${id}/ficha`, ...form(cookie, data) });
  return { ...ctx, admin, loja, base, conv, opt, get, post };
}

test('FIC-01 AC01: a ficha aparece ao lado das mensagens com todos os campos', async () => {
  const s = await screen();
  const id = await s.conv({ contact: true });
  const res = await s.get(id);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<section class="card" id="ficha">/);
  assert.ok(res.body.indexOf('class="thread"') < res.body.indexOf('id="ficha"'));
  for (const t of ['Qualidade do lead', 'Motivo de perda', 'Objeções', 'Atendimento da loja', 'Bom exemplo', 'Precisa de treinamento', 'Observação']) assert.match(res.body, new RegExp(t));
  for (const n of ['Abertura', 'Descoberta', 'Oferta', 'Condução', 'Follow-up']) assert.match(res.body, new RegExp(`<span>${n}</span>`));
  for (const r of ['Fez', 'Parcial', 'Não fez', 'Não se aplica']) assert.match(res.body, new RegExp(`> ${r}</label>`));
  assert.match(res.body, /name="obs" rows="5" maxlength="2000"/);
  assert.match(res.body, /Ainda sem ficha/);
  assert.doesNotMatch(res.body, /Nota \d/);
  assert.equal((await s.get(id, s.loja)).statusCode, 303, 'usuário de loja não vê');
});

test('FIC-01 AC02: ler, marcar Preço, dois critérios Fez e um Parcial mostra 5/6 e a conversa sai na lista com essa nota', async () => {
  const s = await screen();
  const id = await s.conv({ contact: true });
  const motivo = await s.opt('motivo', 0);
  const [c1, c2, c3, c4] = [await s.opt('criterio', 0), await s.opt('criterio', 1), await s.opt('criterio', 2), await s.opt('criterio', 3)];
  const res = await s.post(id, { lead: 'bom', motivo: String(motivo.id), [`crit_${c1.id}`]: 'fez', [`crit_${c2.id}`]: 'fez', [`crit_${c3.id}`]: 'parcial', [`crit_${c4.id}`]: 'na', bom: '1', obs: 'preço foi o motivo' });
  assert.equal(res.statusCode, 303);
  assert.equal(res.headers.location, `${s.base}/${id}?ok=fichaSalva#ficha`);
  const page = await s.app.inject({ method: 'GET', url: String(res.headers.location).split('#')[0]!, headers: { cookie: s.admin } });
  assert.match(page.body, /Nota 5\/6/);
  assert.match(page.body, /Ficha salva/);
  assert.match(page.body, new RegExp(`<option value="${motivo.id}" selected>`));
  assert.match(page.body, /value="bom" checked/);
  assert.match(page.body, new RegExp(`name="crit_${c3.id}" value="parcial" checked`));
  assert.match(page.body, /name="bom" value="1" checked/);
  assert.match(page.body, />preço foi o motivo<\/textarea>/);
  assert.match(page.body, /Salva em \d\d\/\d\d\/\d{4}/);
  const list = await conversationsView(s.db, s.client, {});
  assert.deepEqual(list.linhas.find((l) => l.id === id)!.ficha, { titulo: 'Lead bom', nota: '5 de 6' });
});

test('FIC-01: editar depois troca os valores, e dois marcadores e várias objeções funcionam', async () => {
  const s = await screen();
  const id = await s.conv();
  const [o1, o2] = [await s.opt('objecao', 0), await s.opt('objecao', 3)];
  await s.post(id, { lead: 'ruim', obs: 'primeira' });
  const raw = new URLSearchParams([['lead', 'medio'], ['objecao', String(o1.id)], ['objecao', String(o2.id)], ['bom', '1'], ['treino', '1'], ['obs', 'editada']]).toString();
  const res = await s.app.inject({ method: 'POST', url: `${s.base}/${id}/ficha`, headers: { cookie: s.admin, 'content-type': 'application/x-www-form-urlencoded' }, payload: raw });
  assert.equal(res.statusCode, 303);
  const note = (await s.db.select().from(readingNotes))[0]!;
  assert.deepEqual([note.leadQuality, note.goodExample, note.needsTraining, note.observation], ['medio', true, true, 'editada']);
  const body = (await s.get(id)).body;
  assert.match(body, new RegExp(`name="objecao" value="${o1.id}" checked`));
  assert.match(body, new RegExp(`name="objecao" value="${o2.id}" checked`));
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
});

test('FIC-01: com venda o motivo de perda some do formulário e não é gravado', async () => {
  const s = await screen();
  const id = await s.conv({ sale: true });
  const body = (await s.get(id)).body;
  assert.doesNotMatch(body, /name="motivo"/);
  assert.match(body, /não há motivo de perda/);
  const motivo = await s.opt('motivo', 0);
  await s.post(id, { lead: 'bom', motivo: String(motivo.id) });
  assert.equal((await s.db.select().from(readingNotes))[0]!.lossReasonId, null);
});

test('FIC-01: com o conteúdo apagado a ficha continua editável; sem contato também', async () => {
  const s = await screen();
  const id = await s.conv();
  const page = await s.get(id);
  assert.match(page.body, /Conteúdo apagado/);
  assert.match(page.body, /id="ficha"/);
  assert.equal((await s.post(id, { lead: 'bom', obs: 'sem contato e sem conteúdo' })).statusCode, 303);
  assert.equal((await s.db.select().from(readingNotes))[0]!.observation, 'sem contato e sem conteúdo');
});

test('FIC-01: observação grande demais volta com o erro e o que foi digitado; item ocultado só aparece onde já estava', async () => {
  const s = await screen();
  const id = await s.conv();
  const motivo = await s.opt('motivo', 2);
  const long = await s.post(id, { lead: 'ruim', motivo: String(motivo.id), obs: 'x'.repeat(2001) });
  assert.equal(long.statusCode, 400);
  assert.match(long.body, /A observação pode ter até 2000 caracteres/);
  assert.match(long.body, /value="ruim" checked/, 'o que foi marcado volta');
  assert.match(long.body, new RegExp(`<option value="${motivo.id}" selected>`));
  assert.equal((await s.db.select().from(readingNotes)).length, 0);
  // oculto: aparece só na ficha que já o tem
  await s.post(id, { motivo: String(motivo.id) });
  const other = await s.conv();
  await s.db.update(readingOptions).set({ hidden: true }).where(eq(readingOptions.id, motivo.id));
  assert.match((await s.get(id)).body, new RegExp(`<option value="${motivo.id}" selected>[^<]*\\(oculto\\)`));
  assert.doesNotMatch((await s.get(other)).body, new RegExp(`<option value="${motivo.id}"`));
  // valores forjados não gravam
  assert.equal((await s.post(other, { lead: 'otimo' })).statusCode, 400);
  assert.equal((await s.post(other, { motivo: String(motivo.id) })).statusCode, 400, 'oculto não pode ser escolhido de novo');
  assert.equal((await s.post(99999, { lead: 'bom' })).statusCode, 404);
  assert.equal((await s.post(id, { lead: 'bom' }, s.loja)).statusCode, 303);
  assert.equal((await s.db.select().from(readingNotes)).length, 1);
});
