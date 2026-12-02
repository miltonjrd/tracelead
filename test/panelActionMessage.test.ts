import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionMessage } from '../src/services/panelView.js';
import { form, login, setup } from './helpers.js';
import { addContact } from './resultsSeed.js';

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

test('NPC-02 AC2: the Fastify answers still carry the same messages', async () => {
  const ctx = await setup();
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const id = await addContact(ctx.db, ctx.client, '2026-11-28');
  const post = (path: string, body: Record<string, string> = {}) =>
    ctx.app.inject({ method: 'POST', url: `/painel/contatos/${id}/${path}`, ...form(cookie, body, { 'hx-request': 'true' }) });
  assert.match(plain((await post('venda', { valor: '150' })).body), /Venda de R\$ 150,00 registrada\./);
  assert.match((await post('reabrir')).body, /Contato voltou para &quot;Contatos&quot;\.|Contato voltou para "Contatos"\./);
  assert.match((await post('nao-comprou')).body, /Contato marcado como não comprou\./);
  await post('reabrir');
  assert.match((await post('origem', { origem: 'site' })).body, /Origem atualizada\./);
});
