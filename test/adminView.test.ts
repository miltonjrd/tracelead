import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { adSpend, clicks, clients, contacts, sales } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { formatPhone } from '../src/lib/format.js';
import { createClient } from '../src/services/accounts.js';
import { contactsView, findStore, reportView, salesView, storesView, waitingCount, waitingView } from '../src/services/adminView.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { setup } from './helpers.js';

const TZ = 'America/Sao_Paulo';
/** A Wednesday; its week runs from 30/11 to 06/12/2026. */
const NOW = fromLocal('2026-12-02', TZ, '15:00');
const DAY = 86_400_000;

async function seeded() {
  const ctx = await setup();
  const client = ctx.client;
  const contact = async (name: string | null, phone: string, at: number, extra: Partial<typeof contacts.$inferInsert> = {}) =>
    (await ctx.db.insert(contacts).values({ clientId: client.id, phone, name, firstMessageAt: at, lastMessageAt: at, statusAt: at, origem: 'desconhecida', ...extra }).returning())[0]!;
  const sale = async (contactId: number, soldAt: number, valorCentavos: number, exportadaEm: number | null = null) =>
    (await ctx.db.insert(sales).values({ clientId: client.id, contactId, valorCentavos, soldAt, createdAt: soldAt, updatedAt: soldAt, exportadaEm }).returning())[0]!;
  return { ...ctx, client, contact, sale };
}

test('NAD-01 AC19: a lista de lojas vem em ordem de nome, com o estado, e diz quando só existe uma', async () => {
  const s = await seeded();
  assert.deepEqual(await storesView(s.db), { lojas: [{ id: s.client.id, nome: 'Loja Teste', ativa: true }], unica: s.client.id });
  const other = await createClient(s.db, { name: 'Aurora' });
  await s.db.update(clients).set({ active: false }).where(eq(clients.id, other.id));
  assert.deepEqual(await storesView(s.db), {
    lojas: [{ id: other.id, nome: 'Aurora', ativa: false }, { id: s.client.id, nome: 'Loja Teste', ativa: true }],
    unica: null,
  });
  assert.equal((await findStore(s.db, String(other.id)))?.name, 'Aurora');
  for (const id of ['999', 'abc', '1.5']) assert.equal(await findStore(s.db, id), undefined, id);
});

test('NAD-01 AC19: o relatório vem formatado, com a semana atual por padrão e a semana futura trazida para ela', async () => {
  const s = await seeded();
  await s.db.insert(adSpend).values({ clientId: s.client.id, date: '2026-12-01', campaignId: '7', campaignName: 'Pesquisa', costMicros: 100_000_000, clicks: 40, impressions: 900, updatedAt: NOW });
  const [click] = await s.db.insert(clicks).values({ clientId: s.client.id, ref: 'ABC23', campaignId: '7', gclid: 'g', createdAt: fromLocal('2026-12-01', TZ, '09:00') }).returning();
  const ana = await s.contact('Ana', '+5511990000001', fromLocal('2026-12-01', TZ, '10:00'), { origem: 'anuncio', clickId: click!.id });
  await s.sale(ana.id, fromLocal('2026-12-01', TZ, '11:00'), 450_000);

  const r = await reportView(s.db, s.client, undefined, NOW);
  assert.deepEqual([r.loja, r.semana, r.titulo, r.anterior, r.proxima], [
    { id: s.client.id, nome: 'Loja Teste' },
    '2026-11-30',
    'Semana de 30/11/2026 a 06/12/2026',
    '2026-11-23',
    null,
  ]);
  assert.equal(r.gastoSincronizado, 'Gasto sincronizado até 01/12/2026.');
  const flat = (list: { rotulo: string; valor: string }[]) => list.map((b) => [b.rotulo, b.valor.replace(/ /g, ' ')]);
  assert.deepEqual(flat(r.blocos), [
    ['Gasto', 'R$ 100,00'],
    ['Conversas', '1'],
    ['Vendas', '1'],
    ['Valor vendido', 'R$ 4.500,00'],
    ['Retorno dos anúncios', '45,0×'],
    ['Custo por conversa', 'R$ 100,00'],
  ]);
  assert.deepEqual(r.campanhas.map((c) => ({ ...c, gasto: c.gasto.replace(/ /g, ' '), valor: c.valor.replace(/ /g, ' ') })), [
    { chave: '7', nome: 'Pesquisa', gasto: 'R$ 100,00', cliques: 40, conversas: 1, vendas: 1, valor: 'R$ 4.500,00', retorno: '45,0×' },
  ]);
  assert.deepEqual(r.origens.map((o) => [o.nome, o.conversas, o.vendas, o.valor.replace(/ /g, ' ')]), [['Anúncio', 1, 1, 'R$ 4.500,00']]);
  assert.deepEqual(flat(r.saude), [
    ['Cliques no botão do WhatsApp', '1'],
    ['Conversas ligadas a um clique', '1 (100% das conversas)'],
    ['Cliques que viraram conversa', '100%'],
    ['Contatos de dias anteriores ainda sem marcação', '1'],
  ]);

  for (const semana of ['2027-03-10', 'lixo']) {
    const again = await reportView(s.db, s.client, semana, NOW);
    assert.deepEqual([again.semana, again.proxima], ['2026-11-30', null], semana);
  }
  // Any day of an earlier week opens that week, which has a "Próxima".
  const past = await reportView(s.db, s.client, '2026-11-26', NOW);
  assert.deepEqual([past.semana, past.anterior, past.proxima, past.campanhas, past.origens], ['2026-11-23', '2026-11-16', '2026-11-30', [], []]);
  assert.equal(past.blocos[5]!.valor, '—');
});

test('NAD-01 AC19: o relatório sem gasto sincronizado diz para ver Sistema', async () => {
  const s = await seeded();
  assert.equal((await reportView(s.db, s.client, null, NOW)).gastoSincronizado, 'Gasto ainda não sincronizado com o Google Ads (veja Sistema).');
});

test('NAD-01 AC19: contatos filtram por sem origem ou todos, só dos últimos 60 dias e desta loja', async () => {
  const s = await seeded();
  const [click] = await s.db.insert(clicks).values({ clientId: s.client.id, ref: 'ABC23', createdAt: NOW }).returning();
  const semNome = await s.contact(null, '+5511990000001', fromLocal('2026-12-01', TZ, '10:30'));
  const ana = await s.contact('Ana', '+5511990000002', fromLocal('2026-11-30', TZ, '09:00'), { origem: 'anuncio', clickId: click!.id, status: 'vendeu' });
  await s.contact('Antigo', '+5511990000003', NOW - 61 * DAY);
  const other = await createClient(s.db, { name: 'Outra' });
  await s.db.insert(contacts).values({ clientId: other.id, phone: '+5511990000004', firstMessageAt: NOW, lastMessageAt: NOW, statusAt: NOW, origem: 'desconhecida' });

  const open = await contactsView(s.db, s.client, undefined, NOW);
  assert.equal(open.filtro, 'desconhecida');
  assert.deepEqual(open.linhas, [
    { id: semNome.id, nome: '', telefone: '(11) 99000-0001', chegou: '01/12/2026 10:30', rastreio: '—', status: 'Aberto', origem: 'desconhecida' },
  ]);
  const all = await contactsView(s.db, s.client, 'todos', NOW);
  assert.equal(all.filtro, 'todos');
  assert.deepEqual(all.linhas.map((l) => l.id), [semNome.id, ana.id]);
  assert.deepEqual(all.linhas[1], { id: ana.id, nome: 'Ana', telefone: '(11) 99000-0002', chegou: '30/11/2026 09:00', rastreio: 'clique sem gclid', status: 'Vendeu', origem: 'anuncio' });
  assert.deepEqual(all.origens.map((o) => o.rotulo), ['Anúncio', 'Site', 'Google Maps', 'Indicação', 'Passou na frente', 'Desconhecido']);
  assert.equal(open.vazio, 'Nenhum contato sem origem nos últimos 60 dias.');
  assert.equal(all.vazio, 'Nenhum contato nos últimos 60 dias.');
});

test('NAD-01 AC19: vendas dos últimos 60 dias vêm com os valores dos campos e o aviso de enviada ao Ads', async () => {
  const s = await seeded();
  const ana = await s.contact('Ana', '+5511990000002', NOW - DAY);
  const semNome = await s.contact(null, '+5511990000001', NOW - DAY);
  const recente = await s.sale(ana.id, fromLocal('2026-12-01', TZ, '14:05'), 282_200);
  const exportada = await s.sale(semNome.id, fromLocal('2026-11-30', TZ, '08:00'), 1_290_000, fromLocal('2026-12-01', TZ, '07:00'));
  await s.sale(ana.id, NOW - 61 * DAY, 100);
  assert.deepEqual((await salesView(s.db, s.client, NOW)).vendas, [
    { id: recente.id, titulo: 'Ana', enviada: null, valor: '2822,00', data: '2026-12-01', hora: '14:05', telefone: '+5511990000002' },
    { id: exportada.id, titulo: '(11) 99000-0001', enviada: 'Enviada ao Ads em 01/12/2026 07:00', valor: '12900,00', data: '2026-11-30', hora: '08:00', telefone: '+5511990000001' },
  ]);
});

test('NAD-01 AC19: sem resposta agrupa por loja pelas regras das esperas, com o aviso de desconexão e as lojas sem alerta', async () => {
  const s = await seeded();
  const store = await alertStore(s.db, s.client);
  const off = await createClient(s.db, { name: 'Loja Vazia' });
  const now = Date.now();
  const lead = await addLead(s.db, store, [['c', now - 90 * MIN]], { name: 'Carla' });
  await addLead(s.db, store, [['c', now - 5 * MIN]], { name: 'Dentro do prazo' });

  const view = await waitingView(s.db, () => false, now);
  assert.deepEqual(view, {
    total: 1,
    lojas: [{ id: store.id, nome: 'Loja Teste', total: 1, aviso: 'WhatsApp desconectado: a lista pode estar desatualizada.', leads: [{ contactId: lead.contactId, quem: 'Carla', telefone: formatPhone(lead.phone), whatsapp: `https://web.whatsapp.com/send?phone=${lead.phone.slice(1)}`, espera: 'espera há 1 h 30 min' }] }],
    vazio: 'Nenhum lead sem resposta acima do prazo.',
    semAlerta: [{ id: off.id, nome: 'Loja Vazia', motivo: 'análise de conversas em “Desligado”' }],
  });
  assert.equal((await waitingView(s.db, async () => true, now)).lojas[0]!.aviso, null);
  assert.equal(await waitingCount(s.db, now), 1);
});

test('NAD-01 AC19: o código do admin no Next não consulta o banco por conta própria', () => {
  const root = new URL('../web/app/admin/', import.meta.url);
  const screens = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  assert.ok(screens.length > 0);
  // `web/lib/admin.ts` is where the first paint reads the screens.
  const files = [...screens.map((f) => new URL(f, root)), new URL('../web/lib/admin.ts', import.meta.url)];
  // Only types may come from the schema or the helpers: with a value of theirs a rule could be rebuilt here.
  const valueImport = /^(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s+)?['"][^'"]*src\/(?:db|lib)\/|\bawait\s+import\(\s*['"][^'"]*src\/(?:db|lib)\//m;
  for (const file of files) {
    const code = readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /drizzle-orm|\.select\(|\.insert\(|\.update\(|\.delete\(|db\(\)\.query/, file.pathname);
    assert.doesNotMatch(code, valueImport, file.pathname);
  }
});
