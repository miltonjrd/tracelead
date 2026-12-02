// What the browser remembers of the results period.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveResultsPeriod, type Atalho } from '../src/services/results.js';
import { decodePeriod, encodePeriod, periodCookieName } from '../web/lib/period.js';

const TODAY = '2026-11-28';
const encode = (query: Record<string, string>) => {
  const p = resolveResultsPeriod(query, TODAY);
  return encodePeriod({ atalho: p.atalho, de: p.de, ate: p.ate, aviso: p.notice });
};

test('NPS-02 AC1: um atalho é guardado como atalho e o "Ver" como datas, num cookie por loja', () => {
  for (const atalho of ['hoje', 'ontem', '7', '30', '90'] satisfies Atalho[]) {
    assert.equal(encode({ atalho }), `atalho=${atalho}`);
    assert.deepEqual(decodePeriod(encode({ atalho })), { atalho });
  }
  assert.equal(encode({ de: '2026-11-01', ate: '2026-11-10' }), 'de=2026-11-01&ate=2026-11-10');
  assert.deepEqual(decodePeriod('de=2026-11-01&ate=2026-11-10'), { de: '2026-11-01', ate: '2026-11-10' });
  // Dates that happen to be the last 7 days stay dates: "Ver" was used.
  assert.equal(encode({ de: '2026-11-22', ate: TODAY }), 'de=2026-11-22&ate=2026-11-28');
  assert.notEqual(periodCookieName(1), periodCookieName(2));
  assert.equal(periodCookieName(7), 'tl-periodo-7');
});

test('NPS-02 AC1: o período com aviso de data invertida ou de limite não é guardado', () => {
  assert.equal(encode({ de: '2026-11-10', ate: '2026-11-01' }), '');
  assert.equal(encode({ de: '2025-01-01', ate: TODAY }), '');
});

test('NPS-02 AC5: um valor guardado inválido é ignorado', () => {
  for (const value of [
    undefined, '', 'lixo', 'atalho=', 'atalho=14', 'atalho=toString', 'de=2026-11-01', 'ate=2026-11-01',
    'de=abc&ate=def', 'de=2026-13-45&ate=2026-13-46', 'de=2026-11-10&ate=2026-11-01', 'de=2025-01-01&ate=2026-11-28', '%E0%A4%A',
  ]) {
    assert.deepEqual(decodePeriod(value), {}, String(value));
  }
  // Only the period goes out, whatever else the value carries.
  assert.deepEqual(decodePeriod('atalho=30&de=2026-11-01&x=1'), { atalho: '30' });
});
