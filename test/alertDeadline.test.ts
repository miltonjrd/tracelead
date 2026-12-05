import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deadlineAt, defaultHours, type BusinessHours } from '../src/lib/businessHours.js';
import { fromLocal } from '../src/lib/time.js';

const TZ = 'America/Sao_Paulo';
const at = (date: string, time: string) => fromLocal(date, TZ, time);
// 2026-11-27 is a Friday; the default hours are Monday to Saturday, 08:00 to 18:00.

test('prazo: dentro do expediente vence 30 minutos depois', () => {
  assert.equal(deadlineAt(at('2026-11-27', '10:00'), 30, TZ, defaultHours()), at('2026-11-27', '10:30'));
});

test('prazo: o domingo fechado não conta', () => {
  assert.equal(deadlineAt(at('2026-11-28', '17:50'), 30, TZ, defaultHours()), at('2026-11-30', '08:20'));
});

test('ALRT C58: com os sete dias fechados nenhuma espera estoura', () => {
  const closed: BusinessHours = [null, null, null, null, null, null, null];
  assert.equal(deadlineAt(at('2026-11-27', '10:00'), 5, TZ, closed), null);
});

test('ALRT C59: mensagem fora do horário começa a somar na abertura seguinte', () => {
  assert.equal(deadlineAt(at('2026-11-27', '06:00'), 30, TZ, defaultHours()), at('2026-11-27', '08:30'));
  assert.equal(deadlineAt(at('2026-11-27', '22:00'), 30, TZ, defaultHours()), at('2026-11-28', '08:30'));
});
