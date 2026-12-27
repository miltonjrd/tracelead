import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { openDb, type Db } from '../src/db/client.js';
import { contacts, exports, sales, type Client } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { exportsView } from '../src/services/adminSystemView.js';
import { createExportFile, exportFileCsv } from '../src/services/exports.js';
import { handleInboundMessage, recordClick } from '../src/services/tracking.js';
import { setup } from './helpers.js';

const HEADER = 'Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID,Event Source';
const NAMES = { lead: 'Lead WhatsApp', venda: 'Venda WhatsApp' };
const SOLD_AT = Date.UTC(2026, 10, 19, 21, 7, 0); // 18:07 in São Paulo
const NOW = SOLD_AT + 60_000;

async function fresh() {
  const db = openDb(':memory:');
  const client = await createClient(db, { name: 'Loja' }, NOW);
  return { db, client };
}

let seq = 0;
const nextRef = () => `AAA${'23456789'[Math.floor(seq / 8)]}${'23456789'[seq++ % 8]}`;

/** A click on the site, as `t.js` sends it. */
async function click(db: Db, client: Client, ids: Record<string, string>, at: number) {
  const ref = nextRef();
  await recordClick(db, { k: client.publicKey, ref, ...ids }, { ip: '10.0.0.1', ipHashSecret: 's' }, at);
  return ref;
}

const message = (db: Db, client: Client, phone: string, ref: string | null, at: number) =>
  handleInboundMessage(db, client, { from: phone, name: null, timestamp: at, ref });

const contactOf = async (db: Db, phone: string) => (await db.select().from(contacts).where(eq(contacts.phone, `+${phone}`)))[0]!;

async function sell(db: Db, client: Client, phone: string, cents: number, soldAt = SOLD_AT) {
  const contact = await contactOf(db, phone);
  const [sale] = await db
    .insert(sales)
    .values({ clientId: client.id, contactId: contact.id, valorCentavos: cents, soldAt, createdAt: soldAt, updatedAt: soldAt })
    .returning();
  return sale!;
}

async function customer(db: Db, client: Client, phone: string, ids: Record<string, string>, cents: number, soldAt = SOLD_AT) {
  const ref = await click(db, client, ids, soldAt - 3_600_000);
  await message(db, client, phone, ref, soldAt - 3_000_000);
  return sell(db, client, phone, cents, soldAt);
}

async function csvLines(db: Db, client: Client, arquivo: string) {
  return (await exportFileCsv(db, client, arquivo, NAMES))!.split('\r\n').filter(Boolean);
}

async function exportSales(db: Db, client: Client, now = NOW) {
  const file = createExportFile(db, client, 'venda', now);
  assert.ok(file, 'arquivo gerado');
  return csvLines(db, client, file.arquivo);
}

test('cabeçalho na primeira linha, data com fuso, valor decimal e identificador como foi capturado', async () => {
  const { db, client } = await fresh();
  const gclid = `Cj0KCQiA_aBc-XyZ_${'q'.repeat(150)}`;
  const sale = await customer(db, client, '5511900000001', { gclid }, 185000);
  assert.deepEqual(await exportSales(db, client), [
    HEADER,
    `${gclid},,,Venda WhatsApp,2026-11-19T18:07:00-03:00,1850.00,BRL,venda-${sale.id},other`,
  ]);
});

test('a hora é convertida para São Paulo, com o deslocamento daquele instante', async () => {
  const { db, client } = await fresh();
  // 01:30 UTC is still the evening before in São Paulo.
  await customer(db, client, '5511900000001', { gclid: 'G-1' }, 100, Date.UTC(2026, 10, 20, 1, 30));
  // In January 2018 São Paulo was on daylight saving time, UTC-2.
  await customer(db, client, '5511900000002', { gclid: 'G-2' }, 100, Date.UTC(2018, 0, 15, 15, 0));
  const times = (await exportSales(db, client, Date.UTC(2018, 0, 20))).slice(1).map((l) => l.split(',')[4]);
  assert.deepEqual(times, ['2018-01-15T13:00:00-02:00', '2026-11-19T22:30:00-03:00']);
});

test('Order ID é o mesmo em duas exportações e não é reaproveitado depois de apagar a venda', async () => {
  const { db, client } = await fresh();
  const sale = await customer(db, client, '5511900000001', { gclid: 'G-1' }, 5000);
  const first = await exportSales(db, client);
  // The same sale put back in the queue and exported again, an hour later.
  await db.update(sales).set({ exportadaEm: null });
  const second = await exportSales(db, client, NOW + 3_600_000);
  assert.equal(first[1]!.split(',')[7], `venda-${sale.id}`);
  assert.equal(second[1]!.split(',')[7], `venda-${sale.id}`);

  await db.delete(sales);
  const other = await sell(db, client, '5511900000001', 5000);
  assert.ok(other.id > sale.id);
});

test('venda sem identificador de clique não é exportada', async () => {
  const { db, client } = await fresh();
  await customer(db, client, '5511900000001', {}, 5000);
  assert.equal(createExportFile(db, client, 'venda', NOW), null);
});

test('venda de R$ 0,01 fica fora, a tela diz por quê e ela entra depois de corrigida', async () => {
  const ctx = await setup();
  const { db, client, config } = ctx;
  const at = Date.now() - 60_000;
  const placeholder = await customer(db, client, '5511900000001', { gclid: 'G-ZERO' }, 1, at);
  await customer(db, client, '5511900000002', { gclid: 'G-OK' }, 2, at);

  const before = await exportsView(db, config, client);
  assert.equal(before.caixas[1]!.prontos, 1);
  assert.match(before.semPreco!, /^1 venda\(s\) com valor de R\$ 0,01 ficaram fora do arquivo: .*teste ou uma venda sem preço/);

  const lines = await exportSales(db, client, Date.now());
  assert.equal(lines.length, 2);
  assert.match(lines[1]!, /^G-OK,.*,0\.02,BRL,/);
  assert.ok((await exportsView(db, config, client)).semPreco, 'o aviso continua enquanto a venda estiver sem preço');

  await db.update(sales).set({ valorCentavos: 9900 }).where(eq(sales.id, placeholder.id));
  assert.equal((await exportsView(db, config, client)).semPreco, null);
  assert.match((await exportSales(db, client, Date.now()))[1]!, /^G-ZERO,.*,99\.00,BRL,/);
});

test('arquivo gerado antes não traz a linha de R$ 0,01 ao ser baixado de novo', async () => {
  const { db, client } = await fresh();
  const row = { clientId: client.id, tipo: 'venda' as const, arquivo: 'antigo.csv', conversaoEm: SOLD_AT, exportadoEm: NOW };
  await db.insert(exports).values([
    { ...row, referenciaId: 1, gclid: 'G-ZERO', valorCentavos: 1 },
    { ...row, referenciaId: 2, gclid: 'G-OK', valorCentavos: 5000 },
  ]);
  const lines = await csvLines(db, client, 'antigo.csv');
  assert.equal(lines.length, 2);
  assert.match(lines[1]!, /^G-OK,/);
});

test('dois clientes com cliques próprios saem cada um com o seu GCLID', async () => {
  const { db, client } = await fresh();
  await customer(db, client, '5511900000001', { gclid: 'G-ANA' }, 1000);
  await customer(db, client, '5511900000002', { gclid: 'G-BIA' }, 2000, SOLD_AT + 1000);
  assert.deepEqual((await exportSales(db, client)).slice(1).map((l) => l.split(',')[0]), ['G-ANA', 'G-BIA']);
});

test('o mesmo ref vindo de outro telefone não leva o GCLID do primeiro', async () => {
  const { db, client } = await fresh();
  const ref = await click(db, client, { gclid: 'G-ANA' }, SOLD_AT - 3_600_000);
  await message(db, client, '5511900000001', ref, SOLD_AT - 3_000_000);
  // Forwarded message or copied link.
  await message(db, client, '5511900000002', ref, SOLD_AT - 2_000_000);
  const second = await contactOf(db, '5511900000002');
  assert.equal(second.clickId, null);
  assert.equal(second.origem, 'desconhecida');

  // Not even later, as a contact that already exists.
  await message(db, client, '5511900000002', ref, SOLD_AT - 1_000_000);
  assert.equal((await contactOf(db, '5511900000002')).clickId, null);

  await sell(db, client, '5511900000001', 1000);
  await sell(db, client, '5511900000002', 2000);
  const lines = await exportSales(db, client);
  assert.equal(lines.length, 2);
  assert.match(lines[1]!, /^G-ANA,,,Venda WhatsApp,.*,10\.00,BRL,/);
});

test('mensagens simultâneas com o mesmo ref: só um telefone fica com o clique', async () => {
  const { db, client } = await fresh();
  const ref = await click(db, client, { gclid: 'G-ANA' }, SOLD_AT - 3_600_000);
  await Promise.all(['5511900000001', '5511900000002'].map((p) => message(db, client, p, ref, SOLD_AT)));
  assert.equal((await db.select().from(contacts)).filter((c) => c.clickId !== null).length, 1);
});
