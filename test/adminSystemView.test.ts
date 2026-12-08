import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clicks, clients, contacts, conversationMessages, exports as exportRows, jobRuns } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { exportsView, generateExport, markImported, saveAnalysisForm, saveGoogleAdsForm, systemConnection, systemView, type SystemConnection } from '../src/services/adminSystemView.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { WhatsAppSessions } from '../src/services/whatsappSessions.js';
import { addLead, MIN } from './alertSeed.js';
import { FakeTimers, fakeFactory, settle, silentLog } from './fakeWhatsApp.js';
import { setup } from './helpers.js';

const TZ = 'America/Sao_Paulo';
const NOW = fromLocal('2026-12-02', TZ, '15:00');
const OFF: SystemConnection = { status: { state: 'desconectado' }, health: [], keyConfigured: false };

async function seeded() {
  const ctx = await setup();
  const reload = async () => (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
  return { ...ctx, reload };
}

async function adContact(s: Awaited<ReturnType<typeof seeded>>, phone: string, at: number, gclid: string | null) {
  const [click] = await s.db.insert(clicks).values({ clientId: s.client.id, ref: `R${phone.slice(-4)}`, gclid, createdAt: at - MIN }).returning();
  await s.db.insert(contacts).values({ clientId: s.client.id, phone, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'anuncio', clickId: click!.id });
}

test('NAR-03 AC1: Exportações traz as caixas, gerar cria o arquivo e a lista vem formatada', async () => {
  const s = await seeded();
  await adContact(s, '+5511990000001', NOW - 60 * MIN, 'g1');
  await adContact(s, '+5511990000002', NOW - 60 * MIN, null);
  const before = await exportsView(s.db, s.config, s.client, NOW);
  assert.deepEqual(before.caixas, [
    { tipo: 'lead', titulo: 'Leads', prontos: 1, texto: 'prontos para enviar como “Lead WhatsApp”' },
    { tipo: 'venda', titulo: 'Vendas', prontos: 0, texto: 'prontos para enviar como “Venda WhatsApp”' },
  ]);
  assert.equal(before.semIdentificador, '1 contato(s) de anúncio chegaram sem identificador de clique (gclid, gbraid ou wbraid). Eles aparecem no relatório, mas não entram no arquivo.');
  assert.deepEqual(before.arquivos, []);

  assert.deepEqual(generateExport(s.db, s.client, 'lead'), { chave: 'arquivo', mensagem: 'Arquivo gerado. Baixe e envie no Google Ads.' });
  const after = await exportsView(s.db, s.config, s.client);
  const [file] = after.arquivos;
  assert.equal(after.caixas[0]!.prontos, 0);
  assert.match(file!.arquivo, /^lead-\d{4}-\d{2}-\d{2}-\d{6}\.csv$/);
  assert.deepEqual([file!.href, file!.tipo, file!.linhas, file!.valor, file!.status, file!.importado], [
    `/admin/c/${s.client.id}/exportacoes/${file!.arquivo}`, 'Lead', 1, '—', 'Aguardando upload', false,
  ]);

  // "Marcar importado"
  assert.equal(await markImported(s.db, s.client, file!.arquivo), 'Arquivo marcado como importado.');
  const [marked] = (await exportsView(s.db, s.config, s.client)).arquivos;
  assert.deepEqual([marked!.status, marked!.importado], ['Importado', true]);
});

test('NAR-03 AC2: sem nada pronto, a mensagem diz isso e nenhum arquivo é criado; tipo desconhecido não é aceito', async () => {
  const s = await seeded();
  assert.deepEqual(generateExport(s.db, s.client, 'venda'), { chave: 'vazio', mensagem: 'Não há nada pronto para exportar.' });
  assert.equal(generateExport(s.db, s.client, 'outro'), null);
  assert.deepEqual(await s.db.select().from(exportRows), []);
});

test('NAR-03 AC8: os segredos salvos do Google Ads saem só como "há um salvo"', async () => {
  const s = await seeded();
  const done = await saveGoogleAdsForm(s.db, s.client, {
    customerId: '111-222-3333', developerToken: 'SEGREDO-DEV', clientSecret: 'SEGREDO-CLIENT', refreshToken: 'SEGREDO-REFRESH', clientId: 'id-publico',
  });
  assert.deepEqual(done, { chave: 'googleAdsSalvo', mensagem: 'Configuração do Google Ads salva.' });
  const view = await systemView(s.db, s.config, await s.reload(), OFF, NOW);
  assert.doesNotMatch(JSON.stringify(view), /SEGREDO/);
  assert.deepEqual(view.googleAds.salvos, { developerToken: true, clientSecret: true, refreshToken: true });
  assert.equal(view.googleAds.dicas.developerToken, 'salvo; deixe em branco para manter');
  assert.deepEqual([view.googleAds.campos.customerId, view.googleAds.campos.clientId], ['1112223333', 'id-publico']);
  assert.equal(view.gasto.podeSincronizar, true);

  assert.equal((await saveGoogleAdsForm(s.db, s.client, { limpar: '1' })).mensagem, 'Configuração própria removida; o cliente volta a usar o padrão do servidor.');
  const cleared = await systemView(s.db, s.config, await s.reload(), OFF, NOW);
  assert.deepEqual(cleared.googleAds.salvos, { developerToken: false, clientSecret: false, refreshToken: false });
});

test('NAR-01 AC19: Sistema sem execução, sem chave e em Cloud API mostra os mesmos textos', async () => {
  const s = await seeded();
  const view = await systemView(s.db, s.config, s.client, OFF, NOW);
  assert.deepEqual(view.whatsapp, { modo: 'cloud', callbackUrl: 'http://localhost/webhook', verifyToken: true, appSecret: true, phoneNumberId: 'PNID-1' });
  assert.equal(view.snippet, `<script src="http://localhost/t.js" data-client="${s.client.publicKey}" async></script>`);
  assert.deepEqual([view.backups, view.gasto.execucoes, view.conversas.retencao], [[], [], []]);
  assert.equal(view.conversas.semChave, 'Sem a chave CONVERSATION_KEY no servidor não dá para guardar texto e áudio. Defina a chave no .env e reinicie.');
  assert.deepEqual(view.conversas.modos.map((m) => [m.valor, m.nome, m.desabilitado]), [['off', 'Desligado', false], ['metrics', 'Só horários', false], ['content', 'Conteúdo', true]]);
  assert.equal(view.conversas.ultimaMensagem, 'nenhuma ainda');
  assert.deepEqual(view.conversas.horario[0], { dia: 1, nome: 'Segunda', inicio: '08:00', fim: '18:00', fechado: false });
  assert.deepEqual(view.conversas.horario[6], { dia: 0, nome: 'Domingo', inicio: '08:00', fim: '18:00', fechado: true });
  assert.ok(view.conversas.semAlerta.includes('Sem alerta de lead sem resposta no modo Cloud API.'));
});

test('Sistema em Baileys traz o estado da conexão, os motivos de saúde e as execuções formatadas', async () => {
  const s = await seeded();
  await s.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, s.client.id));
  await s.db.insert(jobRuns).values({ job: 'backup', clientId: null, status: 'erro', detail: 'disco cheio', startedAt: NOW });
  const client = await s.reload();
  const view = await systemView(s.db, s.config, client, { status: { state: 'conectado', phone: '+5511990000009' }, health: ['motivo'], keyConfigured: true }, NOW);
  assert.deepEqual(view.whatsapp, { modo: 'baileys', estado: 'conectado', rotulo: 'Conectado', tom: 'ok', telefone: '(11) 99000-0009', detalhe: null, podeDesconectar: true, saude: ['motivo'] });
  assert.deepEqual(view.backups, [{ quando: '02/12/2026 15:00', status: 'erro', detalhe: 'disco cheio' }]);
  assert.equal(view.conversas.semChave, null);
  assert.deepEqual(await systemConnection(s.db, client, s.sessions, null), { status: { state: 'desconectado' }, health: [], keyConfigured: false });
});

test('NAR-03 AC6: a análise recusada diz o motivo e grava nada; aceita e saindo de Conteúdo, avisa que apagou', async () => {
  const s = await seeded();
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-sys-'));
  const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const week = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`inicio_${i}`, '09:00'], [`fim_${i}`, '17:00']]).flat());
  const admin = { username: 'admin' };
  assert.deepEqual(await saveAnalysisForm(s.db, content, s.client, { ...week, modo: 'content', prazo: '30' }, admin), {
    ok: false, erro: 'Marque que a loja autorizou guardar as conversas para ligar “Conteúdo”.',
  });
  assert.equal((await s.reload()).conversationMode, s.client.conversationMode);
  assert.equal((await s.reload()).businessHours, s.client.businessHours);

  assert.deepEqual(await saveAnalysisForm(s.db, content, s.client, { ...week, modo: 'content', aceite: '1', prazo: '30' }, admin), {
    ok: true, chave: 'conversasSalvas', mensagem: 'Análise de conversas salva. O novo modo vale para as mensagens a partir de agora.',
  });
  const lead = await addLead(s.db, await s.reload(), [['c', NOW]]);
  const [message] = await s.db.select().from(conversationMessages).where(eq(conversationMessages.clientId, lead.clientId ?? s.client.id));
  content.putText(s.client.id, message!.id, 'quero o preço');
  assert.deepEqual(await saveAnalysisForm(s.db, content, await s.reload(), { ...week, modo: 'metrics', apagar: '1', prazo: '30' }, admin), {
    ok: true, chave: 'conversasApagadas', mensagem: 'Análise de conversas salva. O texto e os áudios guardados desta loja foram apagados.',
  });
  assert.equal(content.getText(message!.id), null);
  content.close();
});

/** Every source file of the Next app. */
const nextSources = (dir = 'web'): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === 'node_modules' || e.name === '.next' ? [] : e.isDirectory() ? nextSources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );

test('NAR-01 AC22: o código do Next não importa as regras que os serviços aplicam nem abre o arquivo de conversas', () => {
  const rules = /\b(openContentStore|createExportFile|markFileImported|exportStats|saveConversationSettings|saveGoogleAdsSettings|clearGoogleAdsSettings|attendanceReport|readingReport|listConversations|drawConversations|saveNote|addOption|renameOption|hideOption|ignoreContact|clearConversation|runBackup|syncAdSpend|endConversation|conversationScreen|conversationDetail)\b/;
  for (const file of nextSources()) assert.doesNotMatch(readFileSync(file, 'utf8'), rules, file);
});

/** The server side of the admin in Next: where a rule would be rewritten. */
const ADMIN_SERVER = ['web/lib/admin.ts', 'web/lib/adminAnalysis.ts', 'web/lib/adminSystem.ts', 'web/app/admin/api/[...rota]/route.ts', 'web/app/admin/[[...tela]]/page.tsx'];

/** What each of them takes from `src/services`: a rule written again would drop or add a name here. */
const SERVICES: Record<string, string[]> = {
  'web/lib/admin.ts': ['contactsView', 'findStore', 'reportView', 'salesView', 'storesView', 'waitingView'],
  'web/lib/adminAnalysis.ts': ['NOTE_MESSAGES', 'attendanceView', 'changeOption', 'conversationsView', 'findConversation', 'noteForm', 'optionsView', 'readingsView', 'saveNoteForm'],
  'web/lib/adminSystem.ts': ['SYSTEM_MESSAGES', 'exportsView', 'findStore', 'formFields', 'generateExport', 'markImported', 'saveGoogleAdsForm', 'systemView'],
  'web/app/admin/api/[...rota]/route.ts': [
    'ADMIN_MESSAGES', 'PanelError', 'contactsView', 'createStore', 'deleteSale', 'findStore', 'isOrigem', 'reportView', 'salesView', 'saveSale', 'setClientActive', 'setOrigem', 'siteSnippet', 'storesView', 'waitingView',
  ],
  'web/app/admin/[[...tela]]/page.tsx': ['waitingCount'],
};

/** The names a source takes from `src/` as values, by whether they come from the services. */
function imported(source: string) {
  const services: string[] = [];
  const others: string[] = [];
  for (const [, type, names, from] of source.matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+'([^']+)'/gm)) {
    const path = /(?:^|\/)src\/(.+)$/.exec(from!)?.[1];
    if (type || !path) continue;
    const values = names!.replace(/[{}]/g, '').split(',').map((n) => n.trim()).filter((n) => n && !n.startsWith('type '));
    (path.startsWith('services/') ? services : others).push(...values);
  }
  return { services: services.sort(), others };
}

test('NAR-01 AC22: o código do Next toma as regras dos serviços, sem consultar o banco nem refazer contas de período, filtro ou amostra', () => {
  for (const file of ADMIN_SERVER) {
    const source = readFileSync(file, 'utf8');
    assert.deepEqual(imported(source), { services: [...SERVICES[file]!].sort(), others: [] }, file);
    assert.doesNotMatch(source, /drizzle-orm|import\(|\brequire\(/, file);
  }
  // No file of the admin screens, on either side, does by itself what a rule needs: dates, bounds,
  // ordering or cutting a list, and none of them reads `src/` other than the services and the labels.
  const screens = [...new Set([...ADMIN_SERVER, ...nextSources(join('web', 'app', 'admin')), join('web', 'lib', 'worker.ts')])];
  for (const file of screens) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /\bnew Date\b|\bDate\.(now|parse|UTC)\b|\bIntl\.|\btoLocale\w*\(|\bMath\.|\.sort\(|\.toSorted\(|\.splice\(|\bparseInt\(|\bparseFloat\(/, file);
    assert.doesNotMatch(source, /\.slice\(\d*,/, file);
    for (const [, type, from] of source.matchAll(/^import\s+(type\s+)?[^;]*?\s+from\s+'(?:\.\.\/)+src\/([^']+)'/gm)) {
      if (!type && !ADMIN_SERVER.includes(file)) assert.match(from!, /^(services\/|views\/labels\.js$)/, file);
    }
  }
});

async function viewOf(s: Awaited<ReturnType<typeof seeded>>, status: SystemConnection['status']) {
  const view = await systemView(s.db, s.config, await s.reload(), { status, health: [], keyConfigured: true }, NOW);
  assert.equal(view.whatsapp.modo, 'baileys');
  return view.whatsapp as Extract<typeof view.whatsapp, { modo: 'baileys' }>;
}

test('sistema rotula aguardando_codigo com tom de aviso', async () => {
  const s = await seeded();
  await s.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, s.client.id));
  const w = await viewOf(s, { state: 'aguardando_codigo', code: 'ABCD1234' });
  assert.deepEqual([w.estado, w.rotulo, w.tom, w.podeDesconectar], ['aguardando_codigo', 'Aguardando o código ser digitado', 'warn', true]);
});

test('sistema rotula codigo_expirado com tom de erro', async () => {
  const s = await seeded();
  await s.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, s.client.id));
  const w = await viewOf(s, { state: 'codigo_expirado' });
  assert.deepEqual([w.estado, w.rotulo, w.tom], ['codigo_expirado', 'Código expirado', 'error']);
});

async function pairingSessions(s: Awaited<ReturnType<typeof seeded>>) {
  await s.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, s.client.id));
  const fake = fakeFactory();
  const log = silentLog();
  const sessions = new WhatsAppSessions(s.db, { maxSessions: 5, socketFactory: fake.factory, log, schedule: new FakeTimers().schedule });
  await sessions.connect(s.client.id, { pairPhone: '5511912345678' });
  fake.last().qr('QR-1');
  await settle();
  return { fake, log, sessions };
}

test('desconectar em aguardando_codigo encerra a sessão', async () => {
  const s = await seeded();
  const p = await pairingSessions(s);
  assert.equal(p.sessions.status(s.client.id).state, 'aguardando_codigo');
  await p.sessions.disconnect(s.client.id);
  assert.deepEqual(p.sessions.status(s.client.id), { state: 'desconectado' });
  assert.equal(p.fake.last().ended, true);
});

test('log e visão do admin não guardam número nem código', async () => {
  const s = await seeded();
  const p = await pairingSessions(s);
  const connection = await systemConnection(s.db, await s.reload(), p.sessions, null);
  assert.equal(connection.status.state, 'aguardando_codigo');
  const view = await systemView(s.db, s.config, await s.reload(), connection, NOW);
  await p.sessions.disconnect(s.client.id);
  assert.doesNotMatch(JSON.stringify([view, p.log.errors, p.log.warns, p.log.infos]), /ABCD1234|5511912345678|11912345678/);
});
