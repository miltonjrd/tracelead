import { listStages } from '../src/services/funnel.js';
import { storesView } from '../src/services/adminView.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clicks, clients, contacts, sales, users } from '../src/db/schema.js';
import { parseMoney } from '../src/lib/format.js';
import { addDays, formatDateBr, fromLocal, localDate } from '../src/lib/time.js';
import { hasAnyContact, listPanel, markNotBought, markSold, parsePanelQuery, reopen, setOrigem } from '../src/services/panel.js';
import { setContactStage } from '../src/services/funnel.js';
import { toPanelDto } from '../src/services/panelView.js';
import { handleInboundMessage } from '../src/services/tracking.js';
import { form, login, postWebhook, setup, waPayload } from './helpers.js';

const LEAD_PHONE = '5511988887777';

async function clickAndMessage(ctx: Awaited<ReturnType<typeof setup>>, ref = 'AB2CD') {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/click',
    headers: { 'content-type': 'text/plain;charset=UTF-8', 'user-agent': 'test' },
    payload: JSON.stringify({ k: ctx.client.publicKey, ref, gclid: 'GCLID-1', utm_campaign: 'Campanha X', landing_url: 'https://loja.com/?gclid=GCLID-1' }),
  });
  assert.equal(res.statusCode, 204);
  const hook = await postWebhook(ctx.app, waPayload([{ from: LEAD_PHONE, name: 'Maria', text: `Olá! Gostaria de um orçamento. (ref. ${ref})` }]));
  assert.equal(hook.statusCode, 200);
  return (await ctx.db.query.contacts.findFirst({ where: eq(contacts.phone, `+${LEAD_PHONE}`) }))!;
}

type Ctx = Awaited<ReturnType<typeof setup>>;

/** What the contact list shows for the parameters of its address, as the Next screen reads it. */
async function list(ctx: Ctx, address = '') {
  const now = Date.now();
  const query = parsePanelQuery(Object.fromEntries(new URLSearchParams(address)));
  const data = await listPanel(ctx.db, ctx.client, now, query);
  return toPanelDto(data, ctx.client, now, { hasContacts: await hasAnyContact(ctx.db, ctx.client.id) });
}
const titles = (rows: { titulo: string }[]) => rows.map((r) => r.titulo);
const sell = async (ctx: Ctx, contactId: number, valor: string) => {
  const user = (await ctx.db.query.users.findFirst({ where: eq(users.username, 'loja') }))!;
  await markSold(ctx.db, ctx.client.id, contactId, parseMoney(valor)!, user.id);
};

test('clique + mensagem com ref viram um contato de anúncio', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);
  assert.equal(contact.origem, 'anuncio');
  assert.equal(contact.name, 'Maria');
  assert.equal(contact.campanha, 'Campanha X');
  const click = await ctx.db.query.clicks.findFirst({ where: eq(clicks.id, contact.clickId!) });
  assert.equal(click?.gclid, 'GCLID-1');
  assert.equal(click?.ipHash?.length, 32, 'IP guardado só como hash');

  await postWebhook(ctx.app, waPayload([{ from: '5511977776666', text: 'oi, quanto custa?' }]));
  const semRef = await ctx.db.query.contacts.findFirst({ where: eq(contacts.phone, '+5511977776666') });
  assert.equal(semRef?.origem, 'desconhecida');
  assert.equal(semRef?.clickId, null);
});

test('rastreio rejeita entrada ruim', async () => {
  const { app } = await setup();
  const post = (payload: string) => app.inject({ method: 'POST', url: '/click', headers: { 'content-type': 'text/plain' }, payload });
  assert.equal((await post('{nao-json')).statusCode, 400);
  assert.equal((await post(JSON.stringify({ k: 'x', ref: 'curto' }))).statusCode, 400);
  assert.equal((await post(JSON.stringify({ k: 'chave-que-nao-existe', ref: 'AB2CD' }))).statusCode, 404);
  const script = await app.inject({ method: 'GET', url: '/t.js' });
  assert.equal(script.statusCode, 200);
  assert.equal(script.headers['access-control-allow-origin'], '*');
});

test('webhook exige assinatura da Meta e responde a verificação', async () => {
  const { app, db } = await setup();
  const bad = await postWebhook(app, waPayload([{ from: LEAD_PHONE, text: 'oi' }]), 'segredo-errado');
  assert.equal(bad.statusCode, 401);
  assert.equal((await db.select().from(contacts)).length, 0);

  const ok = await app.inject({ method: 'GET', url: '/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=123' });
  assert.equal(ok.body, '123');
  const no = await app.inject({ method: 'GET', url: '/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=123' });
  assert.equal(no.statusCode, 403);

  const unknown = await postWebhook(app, waPayload([{ from: LEAD_PHONE, text: 'oi' }], 'OUTRO-NUMERO'));
  assert.equal(unknown.statusCode, 200);
  assert.equal((await db.select().from(contacts)).length, 0);
});

test('cliente marca venda no painel e não acessa o admin', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta' })).headers.location, '/login');

  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/painel/sem-resposta', headers: { cookie } })).statusCode, 200);
  // The panel screens are Next's; a page Fastify still draws for the store keeps the policy.
  const panel = await ctx.app.inject({ method: 'GET', url: '/senha', headers: { cookie } });
  assert.equal(panel.statusCode, 200);
  assert.match(panel.headers['content-security-policy'] as string, /script-src 'self'/);
  assert.deepEqual(titles((await list(ctx)).pendentes), ['Maria']);

  assert.equal(parseMoney('abc'), null);

  await sell(ctx, contact.id, '1.250,90');
  assert.match((await list(ctx)).marcados[0]!.venda!, /^R\$\s1\.250,90$/);
  const [sale] = await ctx.db.select().from(sales);
  assert.equal(sale?.valorCentavos, 125090);

  await assert.rejects(setOrigem(ctx.db, ctx.client.id, contact.id, 'indicacao', { overrideTracked: false }), /veio do rastreio/);

  const admin = await ctx.app.inject({ method: 'GET', url: '/admin/sem-resposta/estado', headers: { cookie } });
  assert.equal(admin.headers.location, '/painel');

  const csrf = await ctx.app.inject({ method: 'POST', url: `/painel/sem-resposta/${contact.id}/dispensar`, ...form(cookie, { ate: '0' }, { origin: 'https://site-malicioso.com' }) });
  assert.equal(csrf.statusCode, 403);

  await reopen(ctx.db, ctx.client.id, contact.id);
  assert.equal((await ctx.db.select().from(sales)).length, 0);
});

test('admin exporta lead e venda no formato do Google Ads', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);
  await sell(ctx, contact.id, '150');

  const cookie = await login(ctx.app, 'admin', 'admin-pass-123');
  // With a single store `/admin` opens its report: the redirect itself is in `web/adminStores.test.ts`.
  assert.equal((await storesView(ctx.db)).unica, ctx.client.id);

  const report = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}`, headers: { cookie } });
  assert.equal(report.statusCode, 200);
  assert.match(report.body, /Campanha X/);

  for (const tipo of ['lead', 'venda']) {
    const r = await ctx.app.inject({ method: 'POST', url: `/admin/c/${ctx.client.id}/exportacoes`, ...form(cookie, { tipo }) });
    assert.match(r.headers.location as string, /ok=arquivo/);
  }
  const again = await ctx.app.inject({ method: 'POST', url: `/admin/c/${ctx.client.id}/exportacoes`, ...form(cookie, { tipo: 'venda' }) });
  assert.match(again.headers.location as string, /ok=vazio/, 'não exporta a mesma venda duas vezes');

  const list = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/exportacoes`, headers: { cookie } });
  const files = [...list.body.matchAll(/exportacoes\/((lead|venda)-[\w-]+\.csv)"/g)].map((m) => m[1]!);
  assert.equal(files.length, 2);

  const venda = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/exportacoes/${files.find((f) => f.startsWith('venda'))}`, headers: { cookie } });
  assert.equal(venda.headers['content-type'], 'text/csv; charset=utf-8');
  const lines = venda.body.trim().split('\r\n');
  assert.equal(lines[0], 'Parameters:TimeZone=America/Sao_Paulo');
  assert.equal(lines[1], 'Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency');
  assert.match(lines[2]!, /^GCLID-1,,,Venda WhatsApp,\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},150\.00,BRL$/);

  const lead = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/exportacoes/${files.find((f) => f.startsWith('lead'))}`, headers: { cookie } });
  assert.match(lead.body, /GCLID-1,,,Lead WhatsApp,[\d: -]+,,\r\n$/);

  await assert.rejects(reopen(ctx.db, ctx.client.id, contact.id), /já foi enviada ao Google Ads/);

  const [sale] = await ctx.db.select().from(sales);
  const today = localDate(Date.now(), ctx.client.timezone);
  const edit = await ctx.app.inject({
    method: 'POST',
    url: `/admin/c/${ctx.client.id}/vendas/${sale!.id}`,
    ...form(cookie, { valor: '180,00', data: today, hora: '10:15', telefone: `+${LEAD_PHONE}` }),
  });
  assert.equal(edit.statusCode, 303);
  const fixed = await ctx.db.query.sales.findFirst({ where: eq(sales.id, sale!.id) });
  assert.equal(fixed?.valorCentavos, 18000);
  assert.equal(fixed?.soldAt, fromLocal(today, ctx.client.timezone, '10:15'));

  const reDownload = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/exportacoes/${files.find((f) => f.startsWith('venda'))}`, headers: { cookie } });
  assert.match(reDownload.body, /150\.00,BRL/, 'arquivo já gerado continua igual ao que foi enviado');

  const wrongPhone = await ctx.app.inject({
    method: 'POST',
    url: `/admin/c/${ctx.client.id}/vendas/${sale!.id}`,
    ...form(cookie, { valor: '180,00', data: today, hora: '10:15', telefone: '+5511000000000' }),
  });
  assert.equal(wrongPhone.statusCode, 422);
  assert.match(wrongPhone.body, /Nenhum contato com o telefone/);
});

test('contato marcado não é mais rastreado: mensagens depois da marcação são ignoradas', async () => {
  const ctx = await setup();
  const tz = ctx.client.timezone;
  const day1 = fromLocal('2026-10-29', tz, '10:00');
  await handleInboundMessage(ctx.db, ctx.client, { from: LEAD_PHONE, name: null, timestamp: day1, ref: null });
  await ctx.db.update(contacts).set({ status: 'vendeu', statusAt: day1 + 60_000 });
  const before = await ctx.db.query.contacts.findFirst();

  await handleInboundMessage(ctx.db, ctx.client, { from: LEAD_PHONE, name: 'Maria', timestamp: day1 + 2 * 60 * 60 * 1000, ref: null });
  await handleInboundMessage(ctx.db, ctx.client, { from: LEAD_PHONE, name: 'Maria', timestamp: fromLocal('2026-10-30', tz, '09:00'), ref: null });
  assert.deepEqual(await ctx.db.query.contacts.findFirst(), before, 'nem no mesmo dia, nem em outro: o contato fica como estava');

  // Chegou atrasada, mas é de antes da marcação: ainda é do lead.
  await handleInboundMessage(ctx.db, ctx.client, { from: LEAD_PHONE, name: 'Maria', timestamp: day1 + 30_000, ref: null });
  assert.equal((await ctx.db.query.contacts.findFirst())?.name, 'Maria');
  assert.equal((await ctx.db.query.contacts.findFirst())?.status, 'vendeu');
});

test('orçamento agora é uma etapa padrão do funil, sem botão próprio', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');

  assert.ok((await list(ctx)).etapas.some((e) => e.nome === 'Orçamento'), 'todo cliente já tem a etapa Orçamento');

  const gone = await ctx.app.inject({ method: 'POST', url: `/painel/contatos/${contact.id}/orcamento`, ...form(cookie, {}, { 'hx-request': 'true' }) });
  assert.equal(gone.statusCode, 404);

  const [stage] = await listStages(ctx.db, ctx.client.id);
  assert.equal(stage?.name, 'Orçamento');
  await setContactStage(ctx.db, ctx.client.id, contact.id, stage!.id);

  // Em etapa Orçamento o contato continua decidível, e a mensagem de outro dia não mexe nele.
  const em = await list(ctx, `etapa=${stage!.id}`);
  assert.deepEqual(em.pendentes.map((r) => [r.id, r.estado]), [[contact.id, 'aberto']]);

  await sell(ctx, contact.id, '150');
  const vendeu = await list(ctx);
  assert.deepEqual([vendeu.tituloMarcados, vendeu.marcados.length], ['Marcados hoje', 1]);
  assert.equal(vendeu.marcados[0]!.etapaId, stage!.id);
  assert.equal(vendeu.totalMarcados?.texto, 'Total do dia · 1 venda');
});

test('filtro de datas mostra contatos de dias anteriores', async () => {
  const ctx = await setup();
  const tz = ctx.client.timezone;
  const now = Date.now();
  const hoje = localDate(now, tz);
  const ontem = addDays(hoje, -1);
  const velho = addDays(hoje, -20);
  await ctx.db.insert(contacts).values([
    { clientId: ctx.client.id, phone: '+5511900001111', name: 'Contato de Hoje', firstMessageAt: now - 60_000, lastMessageAt: now - 60_000, origem: 'desconhecida' as const, status: 'aberto' as const, statusAt: now },
    { clientId: ctx.client.id, phone: '+5511900002222', name: 'Contato de Ontem', firstMessageAt: fromLocal(ontem, tz, '10:00'), lastMessageAt: fromLocal(ontem, tz, '10:00'), origem: 'desconhecida' as const, status: 'aberto' as const, statusAt: fromLocal(ontem, tz, '10:00') },
    { clientId: ctx.client.id, phone: '+5511900003333', name: 'Contato Antigo', firstMessageAt: fromLocal(velho, tz, '10:00'), lastMessageAt: fromLocal(velho, tz, '10:00'), origem: 'desconhecida' as const, status: 'vendeu' as const, statusAt: fromLocal(velho, tz, '18:00') },
  ]);
  // Sem filtro: só a janela de 7 dias, e nada marcado em dia anterior.
  const atual = await list(ctx);
  assert.ok(titles(atual.pendentes).includes('Contato de Hoje'));
  assert.doesNotMatch(JSON.stringify([atual.pendentes, atual.marcados]), /Contato Antigo/);

  const soOntem = await list(ctx, `de=${ontem}&ate=${ontem}`);
  assert.deepEqual(titles(soOntem.pendentes), ['Contato de Ontem']);
  assert.deepEqual([soOntem.periodo, soOntem.periodoRotulo], [true, `de ${formatDateBr(ontem)}`]);
  assert.ok([...soOntem.pendentes, ...soOntem.marcados].every((r) => r.saiDaLista === null), 'fora da janela não ganha aviso de expiração');

  // Um dia marcado há 20 dias volta no caderno, com total do período.
  const antigo = await list(ctx, `de=${velho}&ate=${velho}`);
  assert.deepEqual([antigo.tituloMarcados, antigo.marcados.length], ['Marcados', 1]);
  assert.deepEqual(titles(antigo.marcados), ['Contato Antigo']);

  // Período invertido é lido na ordem certa; data inválida é ignorada.
  const invertido = await list(ctx, `de=${hoje}&ate=${ontem}`);
  assert.deepEqual(titles(invertido.pendentes).sort(), ['Contato de Hoje', 'Contato de Ontem']);
  const junk = await list(ctx, 'de=ontem&ate=');
  assert.doesNotMatch(JSON.stringify([junk.pendentes, junk.marcados]), /Contato Antigo/);

  // O atalho de 30 dias é o período em vigor e a busca continua valendo dentro dele.
  const trinta = await list(ctx, `de=${addDays(hoje, -29)}&ate=${hoje}`);
  const atalho = trinta.atalhos.find((a) => a.de === trinta.filtros.de && a.ate === trinta.filtros.ate);
  assert.equal(atalho?.label, '30 dias');
  const comBusca = await list(ctx, `q=antigo&de=${addDays(hoje, -29)}&ate=${hoje}`);
  assert.deepEqual(titles([...comBusca.pendentes, ...comBusca.marcados]), ['Contato Antigo']);
});

test('health e backup', async () => {
  const ctx = await setup();
  assert.equal((await ctx.app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
  const cookie = await login(ctx.app, 'admin', 'admin-pass-123');
  const r = await ctx.app.inject({ method: 'POST', url: `/admin/c/${ctx.client.id}/sistema/backup`, ...form(cookie, {}) });
  assert.match(r.headers.location as string, /ok=job/);
  const page = await ctx.app.inject({ method: 'GET', url: `/admin/c/${ctx.client.id}/sistema`, headers: { cookie } });
  assert.match(page.body, /tracelead-.+\.db \(\d+ KB\)/);
  assert.match(page.body, new RegExp(`data-client=&quot;${ctx.client.publicKey}&quot;`), 'snippet exibido como texto');
  assert.match(page.body, /aria-current="page"/);
});

test('marcar venda devolve as duas listas e contagens', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);

  await sell(ctx, contact.id, '150');
  const sold = await list(ctx);
  assert.deepEqual([sold.totalPendentes, sold.tituloMarcados, sold.marcados.length], [0, 'Marcados hoje', 1]);
  assert.equal(sold.totalMarcados?.texto, 'Total do dia · 1 venda');

  await reopen(ctx.db, ctx.client.id, contact.id);
  assert.equal((await list(ctx)).totalPendentes, 1);
});

test('origem pode ser alterada no contato sem clique rastreado', async () => {
  const ctx = await setup();
  const contact = await clickAndMessage(ctx);
  await ctx.db.update(clicks).set({ gclid: null }).where(eq(clicks.id, contact.clickId!));
  await ctx.db.update(contacts).set({ clickId: null }).where(eq(contacts.id, contact.id));
  assert.equal((await list(ctx)).pendentes[0]!.origem.editavel, true);
});

test('painel mostra primeira vez, aviso de expiração e total do dia', async () => {
  const ctx = await setup();
  const empty = await list(ctx);
  assert.deepEqual([empty.semContatoAinda, empty.pendentes.length], [true, 0]);

  const contact = await clickAndMessage(ctx);
  const old = Date.now() - 6 * 24 * 60 * 60 * 1000 - 3_600_000;
  await ctx.db.update(contacts).set({ firstMessageAt: old, lastMessageAt: old, statusAt: old }).where(eq(contacts.id, contact.id));
  assert.match((await list(ctx)).pendentes[0]!.saiDaLista!, /Sai da lista em 1 dias|Sai da lista hoje/);

  await sell(ctx, contact.id, '200');
  const done = await list(ctx);
  assert.equal(done.totalMarcados?.texto, 'Total do dia · 1 venda');
  assert.match(done.totalMarcados!.valor, /^R\$\s200,00$/);
  assert.deepEqual([done.semContatoAinda, done.pendentes.length], [false, 0]);
});

test('painel pesquisa por nome ou telefone e pagina a lista de contatos', async () => {
  const ctx = await setup();
  const now = Date.now();
  await ctx.db.insert(contacts).values(
    Array.from({ length: 25 }, (_, i) => ({
      clientId: ctx.client.id,
      phone: `+55119000000${String(i).padStart(2, '0')}`,
      name: i === 3 ? 'Joaquina Silva' : `Cliente ${i}`,
      firstMessageAt: now - i * 60_000,
      lastMessageAt: now - i * 60_000,
      origem: 'desconhecida' as const,
      status: 'aberto' as const,
      statusAt: now,
    })),
  );

  const p1 = await list(ctx);
  assert.deepEqual([p1.totalPendentes, p1.pagina, p1.paginas, p1.pendentes.length], [25, 1, 2, 15]);

  const p2 = await list(ctx, 'pagina=2');
  assert.deepEqual([p2.pagina, p2.paginas, p2.pendentes.length], [2, 2, 10]);

  const big = await list(ctx, 'por=30');
  assert.deepEqual([big.pagina, big.paginas, big.pendentes.length], [1, 1, 25]);

  const byName = await list(ctx, 'q=joaquina');
  assert.deepEqual([byName.pendentes.length, byName.totalPendentes, byName.paginas], [1, 1, 1]);

  const byPhone = await list(ctx, 'q=' + encodeURIComponent('(11) 9000-00024'));
  assert.equal(byPhone.pendentes.length, 1);

  const sem = await list(ctx, 'origem=maps');
  assert.deepEqual([sem.filtros.origem, sem.pendentes.length, sem.marcados.length], ['maps', 0, 0]);
  assert.equal((await list(ctx, 'origem=desconhecida')).totalPendentes, 25);
  assert.equal((await list(ctx, 'origem=xyz')).totalPendentes, 25);

  assert.equal((await list(ctx, 'q=zzz')).pendentes.length, 0);
});

test('pesquisa alcança também os marcados hoje', async () => {
  const ctx = await setup();
  const now = Date.now();
  await ctx.db.insert(contacts).values([
    { clientId: ctx.client.id, phone: '+5511900001111', name: 'Joaquina Silva', firstMessageAt: now - 120_000, lastMessageAt: now - 120_000, origem: 'desconhecida' as const, status: 'aberto' as const, statusAt: now },
    { clientId: ctx.client.id, phone: '+5511900002222', name: 'Outro Cliente', firstMessageAt: now - 60_000, lastMessageAt: now - 60_000, origem: 'desconhecida' as const, status: 'aberto' as const, statusAt: now },
  ]);
  const joaquina = (await ctx.db.select().from(contacts).where(eq(contacts.phone, '+5511900001111')))[0]!;

  await markNotBought(ctx.db, ctx.client.id, joaquina.id);

  const achada = await list(ctx, 'q=joaquina');
  assert.deepEqual([achada.tituloMarcados, achada.marcados.length], ['Marcados hoje', 1]);
  assert.deepEqual([titles(achada.marcados), achada.pendentes.length, achada.filtros.q], [['Joaquina Silva'], 0, 'joaquina']);

  // A marca de outra pessoa não vaza na pesquisa.
  const outra = await list(ctx, 'q=outro');
  assert.deepEqual([outra.marcados.length, outra.pendentes.length], [0, 1]);

  const porOrigem = await list(ctx, 'origem=maps');
  assert.doesNotMatch(JSON.stringify([porOrigem.pendentes, porOrigem.marcados]), /Joaquina Silva/);
});
