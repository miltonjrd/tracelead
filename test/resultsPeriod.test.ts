import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveResultsPeriod } from '../src/services/results.js';

const TODAY = '2026-11-28';

test('período: sem parâmetros são os 7 dias até hoje, sem aviso', () => {
  assert.deepEqual(resolveResultsPeriod({}, TODAY), { de: '2026-11-22', ate: '2026-11-28', atalho: '7', notice: null });
});

test('período: atalho desconhecido ou data inválida voltam aos 7 dias sem aviso', () => {
  const seven = { de: '2026-11-22', ate: '2026-11-28', atalho: '7', notice: null };
  assert.deepEqual(resolveResultsPeriod({ atalho: 'anteontem' }, TODAY), seven);
  assert.deepEqual(resolveResultsPeriod({ de: '2026-13-40', ate: '2026-11-10' }, TODAY), seven);
  assert.deepEqual(resolveResultsPeriod({ de: '2026-11-01' }, TODAY), seven);
});

test('período: os atalhos 30 e 90 terminam hoje', () => {
  assert.deepEqual(resolveResultsPeriod({ atalho: '30' }, TODAY), { de: '2026-10-30', ate: TODAY, atalho: '30', notice: null });
  assert.deepEqual(resolveResultsPeriod({ atalho: '90' }, TODAY), { de: '2026-08-31', ate: TODAY, atalho: '90', notice: null });
});

test('período: De e Até válidos viram o período, sem atalho', () => {
  assert.deepEqual(resolveResultsPeriod({ de: '2026-11-01', ate: '2026-11-10' }, TODAY), { de: '2026-11-01', ate: '2026-11-10', atalho: null, notice: null });
  assert.deepEqual(resolveResultsPeriod({ de: '2026-11-10', ate: '2026-11-10' }, TODAY), { de: '2026-11-10', ate: '2026-11-10', atalho: null, notice: null });
});

test('período: um atalho vale mais que as datas', () => {
  assert.equal(resolveResultsPeriod({ atalho: '30', de: '2026-11-01', ate: '2026-11-10' }, TODAY).de, '2026-10-30');
});

test('período: De depois de Até volta aos 7 dias com o aviso invertido', () => {
  assert.deepEqual(resolveResultsPeriod({ de: '2026-11-10', ate: '2026-11-01' }, TODAY), { de: '2026-11-22', ate: TODAY, atalho: '7', notice: 'invertido' });
});

test('período: 366 dias passam; 367 viram 366 até a data Até com o aviso limite', () => {
  assert.deepEqual(resolveResultsPeriod({ de: '2025-11-28', ate: '2026-11-28' }, TODAY), { de: '2025-11-28', ate: '2026-11-28', atalho: null, notice: null });
  // 2025-11-27 a 2026-11-28 são 367 dias.
  assert.deepEqual(resolveResultsPeriod({ de: '2025-11-27', ate: '2026-11-28' }, TODAY), { de: '2025-11-28', ate: '2026-11-28', atalho: null, notice: 'limite' });
});
