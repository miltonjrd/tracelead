import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairingPhone } from '../src/lib/brPhone.js';

test('o número aceita formatação, + e 55 à frente e vira 55 + DDD + número', () => {
  assert.equal(pairingPhone('11912345678'), '5511912345678');
  assert.equal(pairingPhone('(11) 91234-5678'), '5511912345678');
  assert.equal(pairingPhone('+55 11 91234-5678'), '5511912345678');
  assert.equal(pairingPhone('5511912345678'), '5511912345678');
  assert.equal(pairingPhone('  11 1234-5678 '), '551112345678');
  // DDD 55 (RS) não é o código do país: 11 dígitos ficam como estão.
  assert.equal(pairingPhone('55 99123-4567'), '5555991234567');
});

test('número inválido não vira número de pareamento', () => {
  for (const bad of ['', '   ', '123', '119123456', '119123456789', '5511912345678901', 'abc', '11 91234-56x8', '01912345678', '11812345678', null, undefined, 11912345678]) {
    assert.equal(pairingPhone(bad), null, String(bad));
  }
});
