import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionMessage } from '../src/services/panelView.js';

const plain = (s: string) => s.replace(/ /g, ' ');

test('NPC-02 AC2: a sale says "Venda de R$ 150,00 registrada." with the value typed', () => {
  assert.equal(plain(actionMessage('venda', { centavos: 15000 })), 'Venda de R$ 150,00 registrada.');
  assert.equal(plain(actionMessage('venda', { centavos: 125090, currency: 'BRL' })), 'Venda de R$ 1.250,90 registrada.');
});

test('NPC-02 AC4: "Não comprou" says the contact was marked as not bought', () => {
  assert.equal(actionMessage('nao-comprou'), 'Contato marcado como não comprou.');
});

test('NPC-02 AC5: undoing says the contact is back in "Contatos"', () => {
  assert.equal(actionMessage('reabrir'), 'Contato voltou para "Contatos".');
});

test('NPC-02 AC8: changing the origin says "Origem atualizada."', () => {
  assert.equal(actionMessage('origem'), 'Origem atualizada.');
});
