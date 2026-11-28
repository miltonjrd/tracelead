import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, conversationMessages, exports as exportRows, funnelStages, leadWaitDismissals, sales } from '../src/db/schema.js';
import { formatPhone } from '../src/lib/format.js';
import { defaultHours } from '../src/lib/businessHours.js';
import { fromLocal } from '../src/lib/time.js';
import { createClient, createUser } from '../src/services/accounts.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { clearConversation, ignoreContact } from '../src/services/conversations/lifecycle.js';
import { markNotBought, markSold, reopen } from '../src/services/panel.js';
import { overdueLeads } from '../src/services/waits.js';
import type { ContentStore } from '../src/services/conversations/contentStore.js';
import { addLead, addMessage, alertStore, MIN } from './alertSeed.js';
import { form, login, setup } from './helpers.js';
import { newClient, newDb, TZ } from './resultsSeed.js';

const DAY = 24 * 60 * MIN;
const STALE = 'WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.';

async function screen(contentStore: ContentStore | null = null) {
  const ctx = await setup({ contentStore });
  const client = await alertStore(ctx.db, ctx.client);
  let state: 'conectado' | 'desconectado' = 'conectado';
  ctx.sessions.status = () => (state === 'conectado' ? { state, phone: '5511999990000' } : { state }) as never;
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const get = async (url: string, as = cookie) => ctx.app.inject({ method: 'GET', url, headers: { cookie: as } });
  const feed = async (as = cookie) => (await get('/painel/sem-resposta', as)).json() as { connected: boolean; count: number; blockHtml: string; items: { key: string; title: string; body: string }[] };
  const dismiss = (id: number, ate: number, as = cookie) =>
    ctx.app.inject({ method: 'POST', url: `/painel/sem-resposta/${id}/dispensar`, ...form(as, { ate: String(ate) }, { 'hx-request': 'true' }) });
  return { ...ctx, client, cookie, get, feed, dismiss, setState: (s: typeof state) => (state = s) };
}

/** The "Sem resposta" container of the contacts page. */
const block = (page: string) => page.match(/<div id="sem-resposta">([\s\S]*?)<div id="painel-lista">/)?.[1] ?? null;
const badge = (page: string) => page.match(/<span id="alert-count"[^>]*>(\d*)<\/span>/)?.[1] ?? null;

async function store(set: Parameters<typeof alertStore>[2] = {}) {
  const db = newDb();
  return { db, client: await alertStore(db, await newClient(db), set) };
}

test('ALRT C1: o bloco mostra o lead em aberto com espera estourada, com nome ou telefone e o tempo corrido desde o começo da espera', async () => {
  const s = await screen();
  const now = Date.now();
  await addLead(s.db, s.client, [['c', now - 45 * MIN]], { name: 'Marina Souza' });
  const anon = await addLead(s.db, s.client, [['c', now - 125 * MIN]], { name: null });
  const html = block((await s.get('/painel')).body)!;
  assert.match(html, /<strong>Marina Souza<\/strong> <span class="muted">espera há 45 min<\/span>/);
  assert.ok(html.includes(`<strong>${formatPhone(anon.phone)}</strong> <span class="muted">espera há 2 h 05 min</span>`));
  assert.match(html, /Sem resposta <span class="count">2<\/span>/);
});

test('ALRT C2: com menos minutos úteis que o prazo o lead fica fora', async () => {
  const s = await screen();
  await addLead(s.db, s.client, [['c', Date.now() - 25 * MIN]], { name: 'Cedo Demais' });
  const res = await s.get('/painel');
  assert.doesNotMatch(block(res.body)!, /Cedo Demais|Sem resposta/);
  assert.equal((await s.feed()).count, 0);
});

test('ALRT C3: com prazo 30 e fechamento às 18:00, mensagem às 17:50 estoura aos 20 minutos do dia aberto seguinte', async () => {
  const { db, client } = await store({ businessHours: JSON.stringify(defaultHours()) });
  // Friday 17:50; the next open day is Saturday, from 08:00.
  await addLead(db, client, [['c', fromLocal('2026-11-27', TZ, '17:50')]]);
  const count = async (date: string, time: string) => (await overdueLeads(db, client, fromLocal(date, TZ, time))).length;
  assert.equal(await count('2026-11-27', '23:00'), 0);
  assert.equal(await count('2026-11-28', '08:19'), 0);
  assert.equal(await count('2026-11-28', '08:20'), 1);
});

test('ALRT C4: mensagens seguidas do lead mantêm o começo da espera na primeira', async () => {
  const s = await screen();
  const now = Date.now();
  await addLead(s.db, s.client, [['c', now - 70 * MIN], ['c', now - 20 * MIN], ['c', now - 2 * MIN]], { name: 'Insistente' });
  assert.deepEqual((await s.feed()).items.map((i) => i.body), ['Insistente espera há 1 h 10 min']);
});

test('ALRT C5: a resposta da loja tira o lead do bloco', async () => {
  const s = await screen();
  const lead = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]], { name: 'Respondido' });
  assert.match((await s.feed()).blockHtml, /Respondido/);
  await addMessage(s.db, s.client, lead.conversationId, ['l', Date.now()]);
  assert.equal((await s.feed()).count, 0);
  assert.doesNotMatch((await s.get('/painel')).body.match(/<div id="sem-resposta">[\s\S]*?<div id="painel-lista">/)![0], /Respondido/);
});

test('ALRT C6: marcar Vendeu ou Não comprou tira o lead do bloco', async () => {
  const s = await screen();
  const a = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  const b = await addLead(s.db, s.client, [['c', Date.now() - 50 * MIN]]);
  assert.equal((await s.feed()).count, 2);
  await markSold(s.db, s.client.id, a.contactId, 1000, 2);
  assert.equal((await s.feed()).count, 1);
  await markNotBought(s.db, s.client.id, b.contactId);
  assert.equal((await s.feed()).count, 0);
});

test('ALRT C7: reabrir um contato com espera estourada sem resposta o traz de volta', async () => {
  const s = await screen();
  const lead = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]], { name: 'Volta' });
  await markNotBought(s.db, s.client.id, lead.contactId);
  assert.equal((await s.feed()).count, 0);
  await reopen(s.db, s.client.id, lead.contactId);
  assert.match((await s.feed()).blockHtml, /Volta/);
});

test('ALRT C8: 7 dias depois da última mensagem do lead ele sai', async () => {
  const { db, client } = await store();
  const first = fromLocal('2026-11-10', TZ, '10:00');
  const last = first + 2 * DAY;
  await addLead(db, client, [['c', first], ['c', last]]);
  assert.equal((await overdueLeads(db, client, last + 7 * DAY - MIN)).length, 1);
  assert.equal((await overdueLeads(db, client, last + 7 * DAY)).length, 0);
});

test('ALRT C9: número limpo ou ignorado fica fora', async () => {
  const s = await screen();
  const cleared = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  const ignored = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  assert.equal((await s.feed()).count, 2);
  await clearConversation({ db: s.db, store: null }, s.client.id, cleared.phone);
  assert.equal((await s.feed()).count, 1);
  await ignoreContact({ db: s.db, store: null }, s.client.id, ignored.phone);
  assert.equal((await s.feed()).count, 0);
});

test('ALRT C10: loja Desligado, Cloud API ou inativa não tem bloco, contador nem controles', async () => {
  for (const off of [{ conversationMode: 'off' as const }, { whatsappMode: 'cloud' as const }]) {
    const s = await screen();
    await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
    await alertStore(s.db, s.client, off);
    const res = await s.get('/painel');
    assert.equal(res.statusCode, 200, JSON.stringify(off));
    for (const mark of ['id="sem-resposta"', 'id="alert-count"', 'data-alert-feed', 'data-alert-controls', STALE]) {
      assert.ok(!res.body.includes(mark), `${JSON.stringify(off)} ${mark}`);
    }
    const feed = await s.feed();
    assert.deepEqual([feed.count, feed.blockHtml, feed.items], [0, '', []]);
  }
  // A deactivated store cannot open the panel at all, and nothing of it counts as waiting.
  const s = await screen();
  await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  const inactive = await alertStore(s.db, s.client, { active: false });
  assert.deepEqual(await overdueLeads(s.db, inactive), []);
  for (const url of ['/painel', '/painel/sem-resposta']) assert.equal((await s.get(url)).statusCode, 303, url);
});

test('ALRT C11: o bloco vai da espera mais antiga para a mais nova', async () => {
  const s = await screen();
  for (const [name, ago] of [['Meio', 90], ['Nova', 40], ['Antiga', 300]] as const) {
    await addLead(s.db, s.client, [['c', Date.now() - ago * MIN]], { name });
  }
  const html = block((await s.get('/painel')).body)!;
  assert.deepEqual([...html.matchAll(/<strong>([^<]*)<\/strong>/g)].map((m) => m[1]), ['Antiga', 'Meio', 'Nova']);
});

test('ALRT C12: sem espera estourada não há bloco nem contador', async () => {
  const s = await screen();
  const body = (await s.get('/painel')).body;
  assert.equal(block(body)!.replace(/\s|<\/div>/g, ''), '');
  assert.match(body, /<span id="alert-count" class="count alert-count" hidden><\/span>/);
  assert.equal((await s.feed()).blockHtml.trim(), '');
});

test('ALRT C13: o item Contatos mostra a quantidade em todas as páginas do painel', async () => {
  const s = await screen();
  await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  for (const url of ['/painel', '/painel/resultados', '/painel/funil', '/painel/whatsapp']) {
    const body = (await s.get(url)).body;
    assert.match(body, /href="\/painel"[^>]*>Contatos<span id="alert-count" class="count alert-count">2<\/span><\/a>/, url);
    assert.match(body, /data-alert-feed="\/painel\/sem-resposta"/, url);
  }
});

test('ALRT C17: WhatsApp não conectado mostra o aviso de lista desatualizada', async () => {
  const s = await screen();
  assert.ok(!(await s.get('/painel')).body.includes(STALE));
  s.setState('desconectado');
  assert.ok(block((await s.get('/painel')).body)!.includes(STALE));
  const feed = await s.feed();
  assert.equal(feed.connected, false);
  assert.ok(feed.blockHtml.includes(STALE));
});

async function secondStore(s: Awaited<ReturnType<typeof screen>>) {
  const other = await alertStore(s.db, await createClient(s.db, { name: 'Loja B' }));
  await createUser(s.db, { username: 'loja-b', password: 'loja-b-pass-123', role: 'client', clientId: other.id });
  return { other, cookie: await login(s.app, 'loja-b', 'loja-b-pass-123') };
}

test('ALRT C18: cada loja vê só as próprias esperas', async () => {
  const s = await screen();
  const b = await secondStore(s);
  await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]], { name: 'Da Loja A' });
  await addLead(s.db, b.other, [['c', Date.now() - 60 * MIN]], { name: 'Da Loja B' });
  const a = await s.feed();
  const fromB = await s.feed(b.cookie);
  assert.deepEqual(a.items.map((i) => i.body), ['Da Loja A espera há 1 h 00 min']);
  assert.deepEqual(fromB.items.map((i) => i.body), ['Da Loja B espera há 1 h 00 min']);
  assert.doesNotMatch((await s.get('/painel', b.cookie)).body, /Da Loja A/);
});

test('ALRT C19: bloco e consulta não trazem texto nem áudio de conversa', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-alert-'));
  const contentStore = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const s = await screen(contentStore);
  await alertStore(s.db, s.client, { conversationMode: 'content' });
  const lead = await addLead(s.db, s.client, [['c', Date.now() - 60 * MIN]]);
  const [msg] = await s.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  contentStore.putText(s.client.id, msg!.id, 'SEGREDO-DA-CONVERSA');
  await s.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, msg!.id));
  const raw = (await s.get('/painel/sem-resposta')).body;
  assert.doesNotMatch(raw + (await s.get('/painel')).body, /SEGREDO-DA-CONVERSA|<audio/);
  assert.deepEqual(Object.keys((await s.feed()).items[0]!).sort(), ['body', 'key', 'title']);
});

test('ALRT C33: Não precisa responder tira o lead e atualiza o contador sem mudar status, funil, vendas nem exportações', async () => {
  const s = await screen();
  const [stage] = await s.db.insert(funnelStages).values({ clientId: s.client.id, name: 'Orçamento', position: 1, createdAt: 1 }).returning();
  const at = Date.now() - 60 * MIN;
  const lead = await addLead(s.db, s.client, [['c', at - 30 * MIN], ['c', at]], { name: 'Dispensada' });
  await addLead(s.db, s.client, [['c', at]], { name: 'Continua' });
  await s.db.update(contacts).set({ stageId: stage!.id }).where(eq(contacts.id, lead.contactId));
  const snapshot = async () => [await s.db.select().from(contacts), await s.db.select().from(sales), await s.db.select().from(exportRows)];
  const before = await snapshot();
  assert.match((await s.get('/painel')).body, new RegExp(`action="/painel/sem-resposta/${lead.contactId}/dispensar"[^>]*>\\s*<input type="hidden" name="ate" value="${at}">\\s*<button[^>]*>Não precisa responder</button>`));
  const shown = (await s.get('/painel')).body.match(new RegExp(`action="/painel/sem-resposta/${lead.contactId}/dispensar"[^>]*>\\s*<input type="hidden" name="ate" value="(\\d+)"`))![1]!;
  const res = await s.dismiss(lead.contactId, Number(shown));
  assert.equal(res.statusCode, 200);
  assert.doesNotMatch(res.body, /Dispensada/);
  assert.match(res.body, /Continua/);
  assert.equal(badge(res.body), '1');
  assert.match(res.body, /id="alert-count"[^>]*hx-swap-oob="true"/);
  assert.equal((await s.feed()).count, 1);
  assert.deepEqual(await snapshot(), before);
});

test('ALRT C37: contato de outra loja ou inexistente responde 404 sem gravar', async () => {
  const s = await screen();
  const b = await secondStore(s);
  const at = Date.now() - 60 * MIN;
  const theirs = await addLead(s.db, b.other, [['c', at]]);
  for (const id of [theirs.contactId, 999999]) assert.equal((await s.dismiss(id, at)).statusCode, 404);
  assert.deepEqual(await s.db.select().from(leadWaitDismissals), []);
  assert.equal((await s.feed(b.cookie)).count, 1);
});
