import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPhone } from '../src/lib/format.js';
import { addDays, localDate } from '../src/lib/time.js';
import { createClient, createUser } from '../src/services/accounts.js';
import { eq } from 'drizzle-orm';
import { contacts } from '../src/db/schema.js';
import { login, setup } from './helpers.js';
import { addClick, addContact, addConversation, addSale, addSpend, setConversationMode } from './resultsSeed.js';

const TZ = 'America/Sao_Paulo';
const today = () => localDate(Date.now(), TZ);
const day = (back: number) => addDays(today(), -back);
const norm = (s: string) => s.replace(/ /g, ' ');

async function screen() {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const get = async (url: string, headers: Record<string, string> = { cookie }) => {
    const res = await ctx.app.inject({ method: 'GET', url, headers });
    return { ...res, text: norm(res.body) };
  };
  return { ...ctx, cookie, get };
}

const tile = (page: string, label: string) => page.match(new RegExp(`<span class="tile-label">${label}</span><span class="tile-value">([^<]*)</span>`))?.[1] ?? null;
const hasFlash = (page: string) => /class="flash/.test(page);

test('RES-01 AC1: /painel/resultados abre nos últimos 7 dias e marca 7 dias', async () => {
  const { get, db, client } = await screen();
  await addContact(db, client, day(6));
  await addContact(db, client, day(7)); // fora
  const res = await get('/painel/resultados');
  assert.equal(res.statusCode, 200);
  assert.match(res.text, /<a class="active" href="\/painel\/resultados\?atalho=7">7 dias<\/a>/);
  assert.match(res.text, new RegExp(`name="de" value="${day(6)}"`));
  assert.match(res.text, new RegExp(`name="ate" value="${today()}"`));
  assert.equal(tile(res.text, 'Conversas'), '1');
});

test('RES-01 AC2: os atalhos 30 e 90 dias mostram 30 e 90 dias até hoje', async () => {
  const { get } = await screen();
  const thirty = await get('/painel/resultados?atalho=30');
  assert.match(thirty.text, /<a class="active" href="\/painel\/resultados\?atalho=30">30 dias<\/a>/);
  assert.match(thirty.text, new RegExp(`name="de" value="${day(29)}"`));
  assert.match(thirty.text, new RegExp(`name="ate" value="${today()}"`));
  const ninety = await get('/painel/resultados?atalho=90');
  assert.match(ninety.text, /<a class="active" href="\/painel\/resultados\?atalho=90">90 dias<\/a>/);
  assert.match(ninety.text, new RegExp(`name="de" value="${day(89)}"`));
});

test('RES-01 AC3: De e Até válidos mostram o período entre as datas, sem atalho marcado', async () => {
  const { get, db, client } = await screen();
  await addContact(db, client, day(20));
  await addContact(db, client, day(15));
  await addContact(db, client, day(5)); // depois do Até
  const res = await get(`/painel/resultados?de=${day(20)}&ate=${day(10)}`);
  assert.equal(res.statusCode, 200);
  assert.match(res.text, new RegExp(`name="de" value="${day(20)}"`));
  assert.match(res.text, new RegExp(`name="ate" value="${day(10)}"`));
  assert.doesNotMatch(res.text, /class="active"/);
  assert.equal(tile(res.text, 'Conversas'), '2');
});

test('RES-01 AC4: De depois de Até mostra 7 dias com o aviso', async () => {
  const { get } = await screen();
  const res = await get(`/painel/resultados?de=${day(1)}&ate=${day(5)}`);
  assert.match(res.text, /A data inicial vem depois da final\. Mostrando os últimos 7 dias\./);
  assert.match(res.text, new RegExp(`name="de" value="${day(6)}"`));
  assert.match(res.text, /<a class="active" href="\/painel\/resultados\?atalho=7">7 dias<\/a>/);
});

test('RES-01 AC5: acima de 366 dias mostra 366 dias até a data Até com o aviso', async () => {
  const { get } = await screen();
  const res = await get(`/painel/resultados?de=${addDays(today(), -800)}&ate=${today()}`);
  const [y, m, d] = today().split('-');
  assert.match(res.text, new RegExp(`O período máximo é de 366 dias\\. Mostrando os 366 dias até ${d}/${m}/${y}\\.`));
  assert.match(res.text, new RegExp(`name="de" value="${addDays(today(), -365)}"`));
});

test('RES-01 edge: atalho desconhecido ou data inválida abrem os 7 dias sem aviso', async () => {
  const { get } = await screen();
  for (const url of ['/painel/resultados?atalho=anteontem', '/painel/resultados?de=abc&ate=2026-13-45', '/painel/resultados?de=2026-01-01', '/painel/resultados?de=a&de=b&ate=c']) {
    const res = await get(url);
    assert.equal(res.statusCode, 200, url);
    assert.match(res.text, new RegExp(`name="de" value="${day(6)}"`), url);
    assert.equal(hasFlash(res.text), false, url);
  }
});

test('RES-05 AC21: a tela não mostra gasto, custo, cliques de anúncio, impressões nem retorno', async () => {
  const { get, db, client } = await screen();
  await addSpend(db, client, day(1), '111', 'Campanha Pesquisa'); // custo 12,34, 57 cliques, 4321 impressões
  const click = await addClick(db, client, { campaignId: '111' });
  const c = await addContact(db, client, day(1), { clickId: click, status: 'vendeu' });
  await addSale(db, client, c, day(1), 25_000);
  const res = await get('/painel/resultados');
  assert.match(res.text, /Campanha Pesquisa/); // a campanha aparece, só sem números de gasto
  assert.doesNotMatch(res.text, /gasto|custo|cliques|impress|retorno|investimento/i);
  for (const figure of ['12,34', '4321', '4.321', '57']) assert.ok(!res.text.includes(`>${figure}<`) && !res.text.includes(`R$ ${figure}`), figure);
});

test('RES-05 AC22: a tela não mostra nome, telefone nem texto de conversa', async () => {
  const { get, db, client } = await screen();
  await addContact(db, client, day(1), { name: 'Maria Silva Souza' });
  await setConversationMode(db, client, 'content');
  await addConversation(db, client, day(1), [['c', 0], ['l', 2]]);
  const [row] = await db.select().from(contacts).where(eq(contacts.clientId, client.id));
  const res = await get('/painel/resultados');
  assert.equal(res.statusCode, 200);
  assert.ok(!res.text.includes('Maria'));
  assert.ok(!res.text.includes(row!.phone));
  assert.ok(!res.text.includes(formatPhone(row!.phone)));
  assert.ok(!res.text.includes(row!.phone.slice(-8)));
});

test('RES-06 AC1: o menu mostra Resultados entre Contatos e Funil e o marca na própria tela', async () => {
  const { get } = await screen();
  const res = await get('/painel/resultados');
  const labels = [...res.text.matchAll(/<a class="side-link[^"]*"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Contatos', 'Resultados', 'Funil', 'WhatsApp']);
  assert.match(res.text, /<a class="side-link active" href="\/painel\/resultados" aria-current="page">Resultados<\/a>/);
  const contatos = await get('/painel/funil');
  assert.match(contatos.text, /href="\/painel\/resultados">Resultados<\/a>/);
});

test('RES-06 AC2: cada loja só enxerga os próprios números', async () => {
  const { get, db, client, app } = await screen();
  const other = await createClient(db, { name: 'Loja B' });
  await createUser(db, { username: 'lojab', password: 'lojab-pass-123', role: 'client', clientId: other.id });
  for (let i = 0; i < 3; i++) await addContact(db, client, day(1));
  const b1 = await addContact(db, other, day(1), { status: 'vendeu' });
  await addSale(db, other, b1, day(1), 77_700);

  const a = await get('/painel/resultados');
  assert.equal(tile(a.text, 'Conversas'), '3');
  assert.equal(tile(a.text, 'Vendas'), '0');
  const cookieB = await login(app, 'lojab', 'lojab-pass-123');
  const b = await get('/painel/resultados', { cookie: cookieB });
  assert.equal(tile(b.text, 'Conversas'), '1');
  assert.equal(tile(b.text, 'Vendas'), '1');
  assert.equal(tile(b.text, 'Valor vendido'), 'R$ 777,00');
});

test('RES-06 AC3: sem login a tela redireciona para o login', async () => {
  const { app } = await screen();
  const res = await app.inject({ method: 'GET', url: '/painel/resultados' });
  assert.equal(res.statusCode, 303);
  assert.equal(res.headers.location, '/login');
});

test('RES-06 AC4: o administrador é redirecionado para a página inicial dele', async () => {
  const { app } = await screen();
  const admin = await login(app, 'admin', 'admin-pass-123');
  const res = await app.inject({ method: 'GET', url: '/painel/resultados', headers: { cookie: admin } });
  assert.equal(res.statusCode, 303);
  assert.equal(res.headers.location, '/admin');
});

test('RES-07 AC3: loja com análise desligada não vê o bloco Atendimento', async () => {
  const { get, db, client } = await screen();
  await addContact(db, client, day(1));
  await addConversation(db, client, day(1), [['c', 0], ['l', 2]]); // registrada antes de a análise ser desligada
  const res = await get('/painel/resultados');
  assert.equal(res.statusCode, 200);
  assert.doesNotMatch(res.text, /Atendimento/);
});

test('RES-07 AC5: o atendimento conta o mesmo período e fuso dos outros blocos', async () => {
  const { get, db, client } = await screen();
  await setConversationMode(db, client, 'metrics');
  // Os dois a partir das 10:00 do dia -7: 23:59 desse dia fica fora do período (começa no dia -6); 00:30 do dia -6 entra.
  await addConversation(db, client, day(7), [['c', 13 * 60 + 59]]); // sem resposta, fora
  await addConversation(db, client, day(7), [['c', 14 * 60 + 30], ['l', 14 * 60 + 33]]); // respondida, dentro
  const res = await get('/painel/resultados');
  const block = res.text.slice(res.text.indexOf('>Atendimento<'));
  assert.equal(tile(block, 'Conversas atendidas'), '1');
  assert.equal(tile(block, 'Sem resposta'), '0');
});
