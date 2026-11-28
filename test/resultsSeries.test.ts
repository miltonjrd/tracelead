import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveResultsPeriod, resultsReport } from '../src/services/results.js';
import { addContact, addSale, newClient, newDb } from './resultsSeed.js';

test('série: até 31 dias traz um ponto por dia, com os dias zerados', async () => {
  const db = newDb();
  const client = await newClient(db);
  const a = await addContact(db, client, '2026-11-23', { status: 'vendeu' });
  await addContact(db, client, '2026-11-23');
  await addContact(db, client, '2026-11-26');
  await addSale(db, client, a, '2026-11-25', 10_000);

  const { series } = await resultsReport(db, client, resolveResultsPeriod({}, '2026-11-28'));
  assert.equal(series.granularity, 'dia');
  assert.deepEqual(
    series.points.map((p) => [p.de, p.ate, p.conversas, p.vendas]),
    [
      ['2026-11-22', '2026-11-22', 0, 0],
      ['2026-11-23', '2026-11-23', 2, 0],
      ['2026-11-24', '2026-11-24', 0, 0],
      ['2026-11-25', '2026-11-25', 0, 1],
      ['2026-11-26', '2026-11-26', 1, 0],
      ['2026-11-27', '2026-11-27', 0, 0],
      ['2026-11-28', '2026-11-28', 0, 0],
    ],
  );
});

test('série: 31 dias ainda são diários e 32 viram semanais', async () => {
  const db = newDb();
  const client = await newClient(db);
  const days31 = await resultsReport(db, client, { de: '2026-10-29', ate: '2026-11-28', atalho: null, notice: null });
  assert.equal(days31.series.granularity, 'dia');
  assert.equal(days31.series.points.length, 31);
  const days32 = await resultsReport(db, client, { de: '2026-10-28', ate: '2026-11-28', atalho: null, notice: null });
  assert.equal(days32.series.granularity, 'semana');
});

test('série: acima de 31 dias traz um ponto por semana, de segunda a domingo, cortado nas pontas', async () => {
  const db = newDb();
  const client = await newClient(db);
  // 2026-10-01 é quinta; 2026-11-28 é sábado.
  const a = await addContact(db, client, '2026-10-04', { status: 'vendeu' }); // domingo da 1ª semana
  await addContact(db, client, '2026-10-05'); // segunda da 2ª semana
  await addContact(db, client, '2026-11-28'); // sábado da última semana
  await addSale(db, client, a, '2026-11-24', 5_000); // terça da última semana

  const { series } = await resultsReport(db, client, { de: '2026-10-01', ate: '2026-11-28', atalho: null, notice: null });
  assert.equal(series.granularity, 'semana');
  assert.equal(series.points.length, 9);
  assert.deepEqual([series.points[0]!.de, series.points[0]!.ate], ['2026-10-01', '2026-10-04']);
  assert.deepEqual([series.points[1]!.de, series.points[1]!.ate], ['2026-10-05', '2026-10-11']);
  assert.deepEqual([series.points[8]!.de, series.points[8]!.ate], ['2026-11-23', '2026-11-28']);
  assert.deepEqual([series.points[0]!.conversas, series.points[0]!.vendas], [1, 0]);
  assert.deepEqual([series.points[1]!.conversas, series.points[1]!.vendas], [1, 0]);
  assert.deepEqual([series.points[8]!.conversas, series.points[8]!.vendas], [1, 1]);
});
