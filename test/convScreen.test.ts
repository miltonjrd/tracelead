import { attendanceView } from '../src/services/analysisView.js';
import { conversationsView } from '../src/services/conversationScreens.js';
import { exportsView, systemConnection, systemView } from '../src/services/adminSystemView.js';
import { contactsView, reportView, salesView } from '../src/services/adminView.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { clients, contacts, exports as exportsTable, sales } from '../src/db/schema.js';
import { conversationScreen } from '../src/services/conversationContent.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { login, setup } from './helpers.js';
import { listPanel } from '../src/services/panel.js';
import { listStageDtos } from '../src/services/funnel.js';
import { toPanelDto } from '../src/services/panelView.js';

const PHONE = '5511988887777';
const SECRET_TEXT = 'SEGREDO-do-texto-123';
const SECRET_AUDIO = 'SEGREDO-do-audio-456';

async function screen() {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-scr-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const ctx = await setup({ contentStore: store });
  await ctx.db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, ctx.client.id));
  const client = (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  const logs: unknown[] = [];
  const log = { info: (o: object, m: string) => logs.push([o, m]), warn: (o: object, m: string) => logs.push([o, m]), error: (o: object, m: string) => logs.push([o, m]) };
  const admin = await login(ctx.app, 'admin', 'admin-pass-123');
  const lojaCookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const now = Date.now();
  const wa = (id: string, message: object, fromMe: boolean, at: number): WAMessage =>
    ({ key: { remoteJid: `${PHONE}@s.whatsapp.net`, id, fromMe }, pushName: 'Maria', messageTimestamp: Math.floor(at / 1000), message }) as WAMessage;
  // a full chat through the real entry point: a ref message, the store's text, and a voice note with the secret bytes
  await processUpsert(
    ctx.db,
    client,
    {
      type: 'notify',
      messages: [
        wa('T1', { conversation: `${SECRET_TEXT} (ref. AB2CD)` }, false, now - 3000),
        wa('T2', { conversation: `resposta ${SECRET_TEXT}` }, true, now - 2000),
        wa('A1', { audioMessage: { ptt: true, seconds: 4 } }, false, now - 1000),
        wa('A2', { audioMessage: { seconds: 2 } }, true, now - 500),
      ],
    },
    async () => null,
    log,
    now,
    async () => 'nova',
    { store, downloadAudio: async (m) => { if (m.key.id === 'A2') throw new Error(`falhou ${SECRET_AUDIO}`); return Buffer.from(SECRET_AUDIO); } },
  );
  const conv = (await ctx.db.query.conversations.findFirst())!;
  const msgs = await ctx.db.query.conversationMessages.findMany({ orderBy: (m, { asc }) => asc(m.sentAt) });
  const page = `/admin/c/${ctx.client.id}/conversas/${conv.id}`;
  const get = (url: string, cookie = admin, headers: Record<string, string> = {}) => ctx.app.inject({ method: 'GET', url, headers: { cookie, ...headers } });
  /** The conversation as the screen of Next draws it, read by the worker's service. */
  const view = async (id: string | number = conv.id, p?: string) => conversationScreen(ctx.db, store, (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!, id, p);
  return { ...ctx, store, logs, admin, lojaCookie, conv, msgs, page, get, client, view };
}

// The markup of the screen and who may open it are Next's: `web/adminConversation.test.ts`.
test('LER-01 AC05: a conversa abre com texto, player de áudio e o contexto do contato', async () => {
  const s = await screen();
  const view = (await s.view())!;
  const bodies = JSON.stringify(view.mensagens.map((m) => m.corpo));
  assert.match(bodies, new RegExp(SECRET_TEXT));
  assert.match(bodies, /resposta SEGREDO/);
  const audio = s.msgs.find((m) => m.waId === 'A1')!;
  const players = view.mensagens.flatMap((m) => (m.corpo.tipo === 'audio' ? [m.corpo.src] : []));
  assert.deepEqual(players, [`${s.page}/audio/${audio.id}`], 'o áudio que não baixou não tem player');
  assert.match(bodies, /Conteúdo indisponível|\[Áudio/);
  assert.deepEqual([...new Set(view.mensagens.map((m) => m.quem))].sort(), ['Cliente', 'Loja']);
  // The ref of the first message resolves to no click here, so the contact's origin is unknown.
  assert.equal(view.contato!.origem, 'Desconhecido');
  assert.ok(bodies.indexOf('(ref. AB2CD)') < bodies.indexOf('resposta SEGREDO'), 'em ordem de horário');
  assert.equal((await s.view(s.conv.id, 'abc'))!.pagina, 1);
  assert.equal(await s.view(99999), null);
  assert.equal(await s.view('abc'), null);
});

test('LER-01 AC08: o player toca o áudio decifrado, sem cache, e aceita pedir um pedaço', async () => {
  const s = await screen();
  const audio = s.msgs.find((m) => m.waId === 'A1')!;
  const res = await s.get(`${s.page}/audio/${audio.id}`);
  assert.equal(res.statusCode, 200);
  assert.equal(res.rawPayload.toString(), SECRET_AUDIO);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['content-type'], 'audio/ogg');
  const part = await s.get(`${s.page}/audio/${audio.id}`, s.admin, { range: 'bytes=0-5' });
  assert.equal(part.statusCode, 206);
  assert.equal(part.rawPayload.toString(), SECRET_AUDIO.slice(0, 6));
  assert.equal(part.headers['content-range'], `bytes 0-5/${SECRET_AUDIO.length}`);
  assert.equal(part.headers['cache-control'], 'no-store');
  const tail = await s.get(`${s.page}/audio/${audio.id}`, s.admin, { range: 'bytes=-4' });
  assert.equal(tail.rawPayload.toString(), SECRET_AUDIO.slice(-4));
  assert.equal((await s.get(`${s.page}/audio/${audio.id}`, s.admin, { range: 'bytes=999-' })).statusCode, 416);
  const failed = s.msgs.find((m) => m.waId === 'A2')!;
  assert.equal((await s.get(`${s.page}/audio/${failed.id}`)).statusCode, 404, 'áudio que não foi guardado');
  assert.equal((await s.get(`${s.page}/audio/${s.msgs[0]!.id}`)).statusCode, 404, 'texto não é áudio');
});

test('LER-01 AC09: quem não é admin recebe acesso negado no áudio', async () => {
  const s = await screen();
  const audio = s.msgs.find((m) => m.waId === 'A1')!;
  for (const url of [`${s.page}/audio/${audio.id}`]) {
    const loja = await s.get(url, s.lojaCookie);
    assert.equal(loja.statusCode, 303);
    assert.equal(loja.headers.location, '/painel');
    assert.doesNotMatch(loja.body, new RegExp(SECRET_TEXT));
    assert.ok(!loja.rawPayload.includes(SECRET_AUDIO));
    const anon = await s.app.inject({ method: 'GET', url });
    assert.equal(anon.statusCode, 303);
    assert.equal(anon.headers.location, '/login');
  }
});

test('ARQ-01 AC10: texto e áudio não aparecem no painel, nos CSVs, nos relatórios nem nos logs', async () => {
  const s = await screen();
  assert.equal(JSON.stringify(await s.view()).includes(SECRET_TEXT), true, 'só a tela da conversa mostra');
  const [contact] = await s.db.select().from(contacts);
  await s.db.insert(exportsTable).values({ clientId: s.client.id, tipo: 'lead', referenciaId: contact!.id, arquivo: 'lead-x.csv', gclid: 'G1', conversaoEm: Date.now(), exportadoEm: Date.now() });
  const urls = [
    `/admin/c/${s.client.id}/exportacoes/lead-x.csv`,
  ];
  for (const url of urls) {
    const res = await s.get(url, s.admin);
    assert.ok(res.statusCode < 400, `${url} deu ${res.statusCode}`);
    assert.ok(!res.rawPayload.includes(SECRET_TEXT) && !res.rawPayload.includes(SECRET_AUDIO), `${url} mostrou o conteúdo`);
  }
  // And the admin's list of conversations, a screen of Next.
  const clientL = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  const conversas = JSON.stringify(await conversationsView(s.db, clientL, {}));
  assert.ok(conversas.includes(`"id":${s.conv.id},`), 'a conversa está na lista');
  assert.ok(!conversas.includes(SECRET_TEXT) && !conversas.includes(SECRET_AUDIO), 'a lista de conversas mostrou o conteúdo');
  // And the admin's exports, a screen of Next.
  const clientE = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  const arquivos = JSON.stringify(await exportsView(s.db, s.config, clientE));
  assert.ok(arquivos.includes('lead-x.csv'), 'o arquivo está na lista das exportações');
  assert.ok(!arquivos.includes(SECRET_TEXT) && !arquivos.includes(SECRET_AUDIO), 'as exportações mostraram o conteúdo');
  const sistema = JSON.stringify(await systemView(s.db, s.config, clientE, await systemConnection(s.db, clientE, s.sessions, null)));
  assert.ok(!sistema.includes(SECRET_TEXT) && !sistema.includes(SECRET_AUDIO), 'o Sistema mostrou o conteúdo');
  const atendimento = JSON.stringify(await attendanceView(s.db, clientE, {}));
  assert.ok(!atendimento.includes(SECRET_TEXT) && !atendimento.includes(SECRET_AUDIO), 'o Atendimento mostrou o conteúdo');
  // And the admin's sales.
  const clientS = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  await s.db.insert(sales).values({ clientId: clientS.id, contactId: contact!.id, valorCentavos: 100, soldAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now() });
  const vendas = JSON.stringify(await salesView(s.db, clientS));
  assert.ok(vendas.includes(`"telefone":"${contact!.phone}"`), 'a venda está na lista do admin');
  assert.ok(!vendas.includes(SECRET_TEXT) && !vendas.includes(SECRET_AUDIO), 'as vendas mostraram o conteúdo');
  // And the admin's contacts.
  const clientC = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  const contatos = JSON.stringify(await contactsView(s.db, clientC, 'todos'));
  assert.ok(contatos.includes(`"id":${contact!.id},`), 'o contato está na lista do admin');
  assert.ok(!contatos.includes(SECRET_TEXT) && !contatos.includes(SECRET_AUDIO), 'os contatos mostraram o conteúdo');
  // So is the admin report.
  const client0 = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  const relatorio = JSON.stringify(await reportView(s.db, client0));
  assert.ok(relatorio.includes('"rotulo":"Conversas"'), 'o relatório tem os números');
  assert.ok(!relatorio.includes(SECRET_TEXT) && !relatorio.includes(SECRET_AUDIO), 'o relatório mostrou o conteúdo');
  // The contact list is Next's screen: everything it draws comes from this data.
  const client = (await s.db.query.clients.findFirst({ where: eq(clients.id, contact!.clientId) }))!;
  const lista = JSON.stringify(toPanelDto(await listPanel(s.db, client, Date.now(), {}), client, Date.now()));
  assert.ok(lista.includes(`"id":${contact!.id},`), 'o contato está na lista');
  assert.ok(!lista.includes(SECRET_TEXT) && !lista.includes(SECRET_AUDIO), 'a lista mostrou o conteúdo');
  // The store's screens are Next's; the four of them are read in `web/menu.test.ts`.
  // So is the funnel screen.
  const funil = JSON.stringify(await listStageDtos(s.db, client.id));
  assert.ok(funil.includes('"nome":'), 'o funil tem etapas');
  assert.ok(!funil.includes(SECRET_TEXT) && !funil.includes(SECRET_AUDIO), 'o funil mostrou o conteúdo');
  assert.ok(s.logs.length > 0, 'houve registro de log (a falha do áudio)');
  assert.doesNotMatch(JSON.stringify(s.logs), /SEGREDO/, 'nem o texto nem o áudio vão para o log');
});

test('Conversa: loja fora de Conteúdo mostra horários e o aviso', async () => {
  const s = await screen();
  await s.db.update(clients).set({ conversationMode: 'metrics' }).where(eq(clients.id, s.client.id));
  const view = (await s.view())!;
  assert.equal(view.conteudo, false);
  assert.ok(view.mensagens.every((m) => m.quando));
});

test('Conversa: apagada pela limpeza mostra "Conteúdo apagado" e horários', async () => {
  const s = await screen();
  const { clearConversation } = await import('../src/services/conversations/lifecycle.js');
  await clearConversation({ db: s.db, store: s.store }, s.client.id, `+${PHONE}`);
  const view = (await s.view())!;
  assert.equal(view.apagado, true);
  assert.doesNotMatch(JSON.stringify(view), new RegExp(SECRET_TEXT));
  assert.equal((await s.get(`${s.page}/audio/${s.msgs.find((m) => m.waId === 'A1')!.id}`)).statusCode, 404);
});
