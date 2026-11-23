import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { decryptBytes, decryptText, encryptBytes, encryptText } from '../src/lib/crypto.js';

const key = randomBytes(32);

test('crypto: texto e bytes fazem ida e volta', () => {
  assert.equal(decryptText(key, encryptText(key, 'Oi, tem em estoque? ção 😀')), 'Oi, tem em estoque? ção 😀');
  const bytes = randomBytes(5000);
  assert.deepEqual(decryptBytes(key, encryptBytes(key, bytes)), bytes);
  assert.equal(decryptText(key, encryptText(key, '')), '');
});

test('crypto: o mesmo texto cifrado duas vezes dá blobs diferentes', () => {
  assert.notDeepEqual(encryptText(key, 'igual'), encryptText(key, 'igual'));
});

test('crypto: chave errada, blob adulterado ou estranho devolvem null sem lançar', () => {
  const blob = encryptText(key, 'segredo');
  assert.equal(decryptText(randomBytes(32), blob), null, 'chave errada');
  const flipped = Buffer.from(blob);
  flipped[flipped.length - 1]! ^= 1;
  assert.equal(decryptText(key, flipped), null, 'último byte alterado');
  const wrongVersion = Buffer.from(blob);
  wrongVersion[0] = 9;
  assert.equal(decryptText(key, wrongVersion), null, 'versão desconhecida');
  assert.equal(decryptText(key, Buffer.from('curto')), null, 'blob curto');
  assert.equal(decryptText(key, Buffer.alloc(0)), null, 'blob vazio');
});

test('crypto: o blob não contém o texto em claro', () => {
  const blob = encryptText(key, 'texto muito reconhecivel 12345');
  assert.equal(blob.includes(Buffer.from('reconhecivel')), false);
});
