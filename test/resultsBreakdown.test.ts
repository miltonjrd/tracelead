import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { funnelStages } from '../src/db/schema.js';
import { resolveResultsPeriod, resultsReport } from '../src/services/results.js';
import { addClick, addContact, addSale, addSpend, newClient, newDb } from './resultsSeed.js';

const period = resolveResultsPeriod({}, '2026-11-28');

test('quadros: por origem lista só origens com conversas ou vendas, da maior para a menor', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-23', { origem: 'site' });
  const a = await addContact(db, client, '2026-11-24', { origem: 'anuncio', status: 'vendeu' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio' });
  await addContact(db, client, '2026-11-25', { origem: 'anuncio' });
  await addSale(db, client, a, '2026-11-24', 30_000);
  const old = await addContact(db, client, '2026-11-01', { origem: 'indicacao', status: 'vendeu' });
  await addSale(db, client, old, '2026-11-26', 5_000); // só venda, sem conversa no período
  await addContact(db, client, '2026-10-01', { origem: 'maps' }); // fora do período

  const { origens } = await resultsReport(db, client, period);
  assert.deepEqual(
    origens.map((o) => [o.origem, o.conversas, o.vendas, o.valorCentavos]),
    [
      ['anuncio', 3, 1, 30_000],
      ['site', 1, 0, 0],
      ['indicacao', 0, 1, 5_000],
    ],
  );
});

test('quadros: por campanha só considera contatos de anúncio, com o nome do Google Ads ou da UTM', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addSpend(db, client, '2026-11-24', '111', 'Campanha Pesquisa');
  const byId = await addClick(db, client, { campaignId: '111' });
  const byUtm = await addClick(db, client, { utmCampaign: 'campanha pesquisa' }); // casa com o nome, sem diferenciar caixa
  const other = await addClick(db, client, { utmCampaign: 'Black Friday' });
  const a = await addContact(db, client, '2026-11-23', { clickId: byId, status: 'vendeu' });
  await addContact(db, client, '2026-11-24', { clickId: byUtm });
  await addContact(db, client, '2026-11-25', { clickId: other });
  await addContact(db, client, '2026-11-25', { origem: 'site', campanha: 'Black Friday' }); // não é anúncio
  await addSale(db, client, a, '2026-11-26', 18_000);

  const { campanhas } = await resultsReport(db, client, period);
  assert.deepEqual(
    campanhas.map((c) => [c.name, c.conversas, c.vendas, c.valorCentavos]),
    [
      ['Campanha Pesquisa', 2, 1, 18_000],
      ['Black Friday', 1, 0, 0],
    ],
  );
});

test('RES-04 edge: anúncio sem campanha nem UTM vai para Anúncio (campanha não identificada)', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addContact(db, client, '2026-11-24', { origem: 'anuncio' });
  const { campanhas } = await resultsReport(db, client, period);
  assert.deepEqual(campanhas.map((c) => [c.name, c.conversas]), [['Anúncio (campanha não identificada)', 1]]);
});

test('quadros: campanha só com gasto, sem conversa nem venda, não entra', async () => {
  const db = newDb();
  const client = await newClient(db);
  await addSpend(db, client, '2026-11-24', '111', 'Campanha Pesquisa');
  assert.deepEqual((await resultsReport(db, client, period)).campanhas, []);
});

test('quadros: por etapa segue a ordem do funil e acrescenta Sem etapa quando há', async () => {
  const db = newDb();
  const client = await newClient(db);
  const [first, second] = await db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id)).orderBy(funnelStages.position);
  assert.ok(first, 'a loja nova já vem com a etapa Orçamento');
  await addContact(db, client, '2026-11-23', { stageId: first.id });
  await addContact(db, client, '2026-11-24', { stageId: first.id });
  await addContact(db, client, '2026-11-25');
  await addContact(db, client, '2026-10-01', { stageId: first.id }); // fora do período

  const { etapas } = await resultsReport(db, client, period);
  assert.deepEqual(
    etapas.map((e) => [e.name, e.contatos]),
    [
      [first.name, 2],
      ...(second ? [[second.name, 0]] : []),
      ['Sem etapa', 1],
    ],
  );
});

test('quadros: sem Sem etapa quando todos os contatos têm etapa, e vazio sem etapas na loja', async () => {
  const db = newDb();
  const client = await newClient(db);
  const [first] = await db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id));
  await addContact(db, client, '2026-11-23', { stageId: first!.id });
  const withAll = await resultsReport(db, client, period);
  assert.ok(!withAll.etapas.some((e) => e.name === 'Sem etapa'));

  await addContact(db, client, '2026-11-24');
  await db.delete(funnelStages).where(eq(funnelStages.clientId, client.id));
  assert.deepEqual((await resultsReport(db, client, period)).etapas, []);
});
