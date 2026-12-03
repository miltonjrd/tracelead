// The data of the results screen, by the criteria of `.specs/features/client-results/spec.md`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, funnelStages, type Client } from '../src/db/schema.js';
import { formatPhone } from '../src/lib/format.js';
import { fromLocal } from '../src/lib/time.js';
import { loadResults, type Cartao, type ResultsDto } from '../src/services/resultsDto.js';
import { addClick, addContact, addConversation, addSale, addSpend, newClient, newDb, NOW, setConversationMode, TZ } from './resultsSeed.js';

/** Money comes out with the non-breaking space of `Intl`. */
async function load(db: ReturnType<typeof newDb>, client: Client, query: Record<string, unknown> = {}, now = NOW): Promise<ResultsDto> {
  return JSON.parse(JSON.stringify(await loadResults(db, client, query, now)).replace(/\u00a0/g, ' '));
}

const value = (cards: Cartao[], rotulo: string) => cards.find((c) => c.rotulo === rotulo)?.valor ?? null;
const card = (dto: ResultsDto, rotulo: string) => value(dto.cartoes, rotulo);
const period = (dto: ResultsDto) => [dto.periodo.de, dto.periodo.ate, dto.periodo.atalho, dto.periodo.aviso];

async function store() {
  const db = newDb();
  const client = await newClient(db);
  const a = await addContact(db, client, '2026-11-23', { status: 'vendeu' });
  const b = await addContact(db, client, '2026-11-24', { status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { status: 'nao_comprou' });
  await addContact(db, client, '2026-11-26'); // aberto
  await addSale(db, client, a, '2026-11-23', 20_000);
  await addSale(db, client, b, '2026-11-24', 35_050);
  return { db, client };
}

test('RES-02 AC6-AC8, AC10: os sete cartões trazem rótulo e valor, na ordem da tela', async () => {
  const { db, client } = await store();
  assert.deepEqual((await load(db, client)).cartoes, [
    { rotulo: 'Conversas', valor: '4' },
    { rotulo: 'Vendas', valor: '2' },
    { rotulo: 'Valor vendido', valor: 'R$ 550,50' },
    { rotulo: 'Ticket médio', valor: 'R$ 275,25' },
    { rotulo: 'Maior venda', valor: 'R$ 350,50' },
    { rotulo: 'Taxa de conversão', valor: '50,0%' },
    { rotulo: 'Não comprou', valor: '1' },
  ]);
});

test('RES-02 AC9: sem vendas, Ticket médio e Maior venda mostram traço', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-24');
  const dto = await load(db, client);
  assert.equal(card(dto, 'Vendas'), '0');
  assert.equal(card(dto, 'Ticket médio'), '—');
  assert.equal(card(dto, 'Maior venda'), '—');
});

test('RES-02 AC10: Taxa de conversão tem uma casa decimal', async () => {
  const { db, client } = await store();
  await addContact(db, client, '2026-11-27', { status: 'nao_comprou' }); // 2 de 5
  assert.equal(card(await load(db, client), 'Taxa de conversão'), '40,0%');
  const third = newDb();
  const other = await newClient(third);
  await addContact(third, other, '2026-11-23', { status: 'vendeu' });
  await addContact(third, other, '2026-11-24');
  await addContact(third, other, '2026-11-25');
  assert.equal(card(await load(third, other), 'Taxa de conversão'), '33,3%');
});

test('RES-02 AC11 e edge: loja sem contatos mostra zeros, traço e período vazio', async () => {
  const db = newDb();
  const client = await newClient(db);
  const dto = await load(db, client);
  assert.equal(card(dto, 'Conversas'), '0');
  assert.equal(card(dto, 'Vendas'), '0');
  assert.equal(card(dto, 'Valor vendido'), 'R$ 0,00');
  assert.equal(card(dto, 'Taxa de conversão'), '—');
  assert.equal(dto.vazio, true);
  assert.deepEqual([dto.origens, dto.campanhas], [[], []]);
  assert.equal(dto.pendentes, null);
});

test('RES-02 AC16: contatos do período em aberto geram o aviso de marcação', async () => {
  const { db, client } = await store();
  const open = await load(db, client);
  assert.equal(open.vazio, false);
  assert.equal(open.pendentes, '1 contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa.');
  const done = newDb();
  const other = await newClient(done);
  await addContact(done, other, '2026-11-24', { status: 'vendeu' });
  assert.equal((await load(done, other)).pendentes, null);
});

test('RES-01 AC1-AC3: sem parâmetros são 7 dias; atalhos e De/Até dão o período pedido', async () => {
  const { db, client } = await store();
  const edge = newDb();
  const bounds = await newClient(edge);
  await addContact(edge, bounds, '2026-11-22');
  await addContact(edge, bounds, '2026-11-21'); // fora dos 7 dias
  assert.equal(card(await load(edge, bounds), 'Conversas'), '1');
  assert.equal(card(await load(edge, bounds, { de: '2026-11-01', ate: '2026-11-21' }), 'Conversas'), '1'); // depois do Até fica fora
  const seven = await load(db, client);
  assert.deepEqual(period(seven), ['2026-11-22', '2026-11-28', '7', null]);
  assert.equal(seven.periodo.rotulo, 'De 22/11/2026 a 28/11/2026.');
  assert.equal(seven.aviso, null);
  assert.deepEqual(period(await load(db, client, { atalho: 'hoje' })), ['2026-11-28', '2026-11-28', 'hoje', null]);
  assert.deepEqual(period(await load(db, client, { atalho: 'ontem' })), ['2026-11-27', '2026-11-27', 'ontem', null]);
  assert.deepEqual(period(await load(db, client, { atalho: '30' })), ['2026-10-30', '2026-11-28', '30', null]);
  assert.deepEqual(period(await load(db, client, { atalho: '90' })), ['2026-08-31', '2026-11-28', '90', null]);
  const custom = await load(db, client, { de: '2026-11-23', ate: '2026-11-24' });
  assert.deepEqual(period(custom), ['2026-11-23', '2026-11-24', null, null]);
  assert.equal(card(custom, 'Conversas'), '2');
});

test('RES-01 AC4, AC5: data invertida e período acima de 366 dias levam o aviso', async () => {
  const { db, client } = await store();
  const inverted = await load(db, client, { de: '2026-11-10', ate: '2026-11-01' });
  assert.equal(inverted.aviso, 'A data inicial vem depois da final. Mostrando os últimos 7 dias.');
  assert.deepEqual(period(inverted), ['2026-11-22', '2026-11-28', '7', 'invertido']);
  const long = await load(db, client, { de: '2025-01-01', ate: '2026-11-28' });
  assert.equal(long.aviso, 'O período máximo é de 366 dias. Mostrando os 366 dias até 28/11/2026.');
  assert.deepEqual(period(long), ['2025-11-28', '2026-11-28', null, 'limite']);
});

test('RES-01 edge: atalho desconhecido, data inválida ou parâmetro repetido dão 7 dias sem aviso', async () => {
  const { db, client } = await store();
  for (const query of [{ atalho: 'anteontem' }, { atalho: ['30'] }, { de: 'abc', ate: '2026-13-45' }, { de: '2026-01-01' }, { de: ['a', 'b'], ate: 'c' }]) {
    const dto = await load(db, client, query);
    assert.deepEqual(period(dto), ['2026-11-22', '2026-11-28', '7', null], JSON.stringify(query));
    assert.equal(dto.aviso, null);
  }
});

test('RES-01: o dia de hoje é o do fuso da loja', async () => {
  const db = newDb();
  const base = await newClient(db);
  const client = { ...base, timezone: 'Pacific/Kiritimati' }; // UTC+14
  const dto = await load(db, client, { atalho: 'hoje' }, fromLocal('2026-11-28', TZ, '12:00'));
  assert.equal(dto.periodo.de, '2026-11-29');
});

const titles = (dto: ResultsDto) => dto.grafico.barras.map((b) => b.texto);
const bars = (dto: ResultsDto, tipo: string) => dto.grafico.barras.filter((b) => b.tipo === tipo).length;

test('RES-03 AC12: até 31 dias há uma barra de conversas e uma de vendas por dia', async () => {
  const { db, client } = await store();
  const dto = await load(db, client);
  assert.equal(bars(dto, 'conversas'), 7);
  assert.equal(bars(dto, 'vendas'), 7);
  assert.equal(dto.tabela.titulo, 'Por dia');
  assert.equal(dto.tabela.coluna, 'Dia');
  assert.equal(dto.grafico.rotulo, 'Conversas e vendas por dia');
  assert.deepEqual(dto.tabela.linhas[1], { rotulo: '23/11', conversas: 1, vendas: 1 });
});

test('RES-03 AC13: acima de 31 dias há uma barra por semana, cortada nas pontas', async () => {
  const { db, client } = await store();
  const dto = await load(db, client, { atalho: '90' });
  assert.equal(bars(dto, 'conversas'), 13);
  assert.equal(bars(dto, 'vendas'), 13);
  assert.equal(dto.tabela.titulo, 'Por semana');
  assert.equal(dto.tabela.coluna, 'Semana');
  assert.equal(dto.grafico.rotulo, 'Conversas e vendas por semana');
  for (const t of ['31/08 a 06/09: 0 conversas', '23/11 a 28/11: 4 conversas', '23/11 a 28/11: 2 vendas']) assert.ok(titles(dto).includes(t), t);
});

test('RES-03 AC14: cada barra tem texto com a data e a quantidade, e a altura segue a quantidade', async () => {
  const { db, client } = await store();
  const dto = await load(db, client);
  const t = titles(dto);
  assert.equal(t.length, 14);
  for (const text of ['22/11: 0 conversas', '23/11: 1 conversa', '23/11: 1 venda', '27/11: 0 vendas']) assert.ok(t.includes(text), text);
  const empty = dto.grafico.barras.find((b) => b.texto === '22/11: 0 conversas')!;
  assert.match(empty.d, /h[\d.]+z$/);
  const full = dto.grafico.barras.find((b) => b.texto === '23/11: 1 conversa')!;
  assert.match(full.d, /Z$/);
  assert.deepEqual(dto.grafico.linhas.map((l) => l.texto), ['0', '1']);
  assert.deepEqual(dto.grafico.eixo.map((e) => e.texto), ['22/11', '23/11', '24/11', '25/11', '26/11', '27/11', '28/11']);
  assert.deepEqual([dto.grafico.largura, dto.grafico.altura], [420, 200]);
});

test('RES-04 AC17: Por origem lista as origens com conversas ou vendas, da maior para a menor', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-23', { origem: 'site' });
  const a = await addContact(db, client, '2026-11-24', { origem: 'anuncio', status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio' });
  await addSale(db, client, a, '2026-11-24', 30_000);
  assert.deepEqual((await load(db, client)).origens, [
    { nome: 'Anúncio', conversas: 2, vendas: 1, valor: 'R$ 300,00' },
    { nome: 'Site', conversas: 1, vendas: 0, valor: 'R$ 0,00' },
  ]);
});

test('RES-04 AC18: Por campanha só considera contatos de anúncio e ordena por conversas', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-23', { origem: 'site', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-24', { origem: 'anuncio', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio', campanha: 'Black Friday' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio', campanha: 'Natal' });
  assert.deepEqual((await load(db, client)).campanhas, [
    { nome: 'Black Friday', conversas: 2, vendas: 0, valor: 'R$ 0,00' },
    { nome: 'Natal', conversas: 1, vendas: 0, valor: 'R$ 0,00' },
  ]);
});

test('RES-04 AC19, AC20: etapas na ordem do funil com Sem etapa, e nenhuma para a loja sem etapas', async () => {
  const db = newDb();
  const client = await newClient(db);
  const [stage] = await db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id));
  await addContact(db, client, '2026-11-23', { stageId: stage!.id });
  await addContact(db, client, '2026-11-24', { stageId: stage!.id });
  await addContact(db, client, '2026-11-25');
  assert.deepEqual((await load(db, client)).etapas, [{ nome: stage!.name, contatos: 2 }, { nome: 'Sem etapa', contatos: 1 }]);
  await db.update(contacts).set({ stageId: null });
  await db.delete(funnelStages);
  const dto = await load(db, client);
  assert.deepEqual(dto.etapas, []);
  assert.equal(dto.origens.length, 1);
});

test('RES-05 AC21, AC22: os dados não trazem gasto, nome, telefone nem texto de conversa', async () => {
  const db = newDb();
  const client = await setConversationMode(db, await newClient(db), 'content');
  await addSpend(db, client, '2026-11-27', '111', 'Campanha Pesquisa'); // custo 12,34, 57 cliques, 4321 impressões
  const click = await addClick(db, client, { campaignId: '111' });
  const c = await addContact(db, client, '2026-11-27', { clickId: click, status: 'vendeu', name: 'Maria Silva Souza' });
  await addSale(db, client, c, '2026-11-27', 25_000);
  await addConversation(db, client, '2026-11-27', [['c', 0], ['l', 2]]);
  const [row] = await db.select().from(contacts).where(eq(contacts.clientId, client.id));
  const dto = await load(db, client);
  assert.deepEqual(dto.campanhas.map((x) => x.nome), ['Campanha Pesquisa']); // a campanha aparece, só sem números de gasto
  const all = JSON.stringify(dto);
  assert.doesNotMatch(all, /gasto|custo|cliques|impress|retorno|investimento/i);
  for (const secret of ['12,34', '4321', '4.321', 'Maria', row!.phone, formatPhone(row!.phone), row!.phone.slice(-8)]) assert.ok(!all.includes(secret), secret);
});

test('RES-06 AC2: cada loja só enxerga os próprios números', async () => {
  const db = newDb();
  const client = await newClient(db);
  const other = await newClient(db, 'Loja B');
  for (let i = 0; i < 3; i++) await addContact(db, client, '2026-11-27');
  const b = await addContact(db, other, '2026-11-27', { status: 'vendeu' });
  await addSale(db, other, b, '2026-11-27', 77_700);
  const a = await load(db, client);
  assert.deepEqual([card(a, 'Conversas'), card(a, 'Vendas')], ['3', '0']);
  const dto = await load(db, other);
  assert.deepEqual([card(dto, 'Conversas'), card(dto, 'Vendas'), card(dto, 'Valor vendido')], ['1', '1', 'R$ 777,00']);
});

async function attendanceStore() {
  const db = newDb();
  const client = await setConversationMode(db, await newClient(db), 'metrics');
  await addConversation(db, client, '2026-11-24', [['c', 0], ['l', 3]]); // até 5 min
  await addConversation(db, client, '2026-11-25', [['c', 0], ['l', 60]]); // 30 min a 2 h
  await addConversation(db, client, '2026-11-25', [['c', 5]]); // sem resposta
  return { db, client };
}

test('RES-07 AC1, AC2, RES-08 AC6: atendimento com os cartões e as cinco faixas', async () => {
  const { db, client } = await attendanceStore();
  const block = (await load(db, client)).atendimento!;
  assert.equal(block.vazio, false);
  assert.equal(value(block.cartoes, 'Conversas atendidas'), '2');
  assert.equal(value(block.cartoes, 'Mediana da primeira resposta'), '32 min');
  assert.equal(value(block.cartoes, 'Sem resposta'), '1');
  assert.equal(value(block.cartoes, 'Conversas com follow-up'), '0');
  assert.deepEqual(block.faixas.map((f) => [f.rotulo, f.conversas, f.parte]), [
    ['Até 5 min', 1, '33%'],
    ['5 a 30 min', 0, '0%'],
    ['30 min a 2 h', 1, '33%'],
    ['Mais de 2 h', 0, '0%'],
    ['Sem resposta', 1, '33%'],
  ]);
  const only = newDb();
  const other = await setConversationMode(only, await newClient(only), 'metrics');
  await addConversation(only, other, '2026-11-25', [['c', 0]]);
  assert.equal(value((await load(only, other)).atendimento!.cartoes, 'Conversas atendidas'), '0');
});

test('RES-07 AC3, AC4: análise desligada não tem atendimento; sem conversa registrada ele vem vazio', async () => {
  const { db, client } = await attendanceStore();
  assert.equal((await load(db, await setConversationMode(db, client, 'off'))).atendimento, null);
  const none = newDb();
  const other = await setConversationMode(none, await newClient(none), 'metrics');
  await addContact(none, other, '2026-11-24');
  assert.equal((await load(none, other)).atendimento!.vazio, true);
});

test('RES-07 AC5: o atendimento conta o mesmo período e fuso dos outros blocos', async () => {
  const db = newDb();
  const client = await setConversationMode(db, await newClient(db), 'metrics');
  await addConversation(db, client, '2026-11-21', [['c', 13 * 60 + 59]]); // 23:59 do dia 21: fora
  await addConversation(db, client, '2026-11-21', [['c', 14 * 60 + 30], ['l', 14 * 60 + 33]]); // 00:30 do dia 22: dentro
  const block = (await load(db, client)).atendimento!;
  assert.equal(value(block.cartoes, 'Conversas atendidas'), '1');
  assert.equal(value(block.cartoes, 'Sem resposta'), '0');
});

test('RES-07 AC4: conversa ainda dentro das 24 h, sem resposta, é contada no aviso e fora das faixas', async () => {
  const db = newDb();
  const client = await setConversationMode(db, await newClient(db), 'metrics');
  await addConversation(db, client, '2026-11-28', [['c', 0]]); // 2 h antes de NOW
  const { atendimento } = await load(db, client);
  assert.equal(atendimento!.vazio, false);
  assert.equal(atendimento!.aguardando, '1 conversa(s) ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas.');
  assert.deepEqual(atendimento!.faixas.map((f) => f.conversas), [0, 0, 0, 0, 0]);
});
