import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clients, contacts, sales, users } from '../src/db/schema.js';
import { fromLocal } from '../src/lib/time.js';
import { createStore, saveSale, siteSnippet } from '../src/services/adminActions.js';
import { authenticate } from '../src/services/auth.js';
import { PanelError } from '../src/services/panel.js';
import { setup } from './helpers.js';

test('NAD-02 AC15: criar cliente limpa os campos e, com usuário, devolve a senha provisória que entra', async () => {
  const s = await setup();
  const result = await createStore(s.db, { name: '  Padaria  ', timezone: 'America/Recife', adsCustomerId: '111-222-3333', whatsappMode: 'cloud', username: ' Padaria ' });
  assert.ok(result.ok);
  assert.deepEqual(
    [result.client.name, result.client.timezone, result.client.googleAdsCustomerId, result.client.whatsappMode],
    ['Padaria', 'America/Recife', '1112223333', 'cloud'],
  );
  assert.equal(result.login!.username, 'padaria');
  const user = await authenticate(s.db, 'padaria', result.login!.password);
  assert.deepEqual([user?.role, user?.clientId, user?.mustChangePassword], ['client', result.client.id, true]);
  assert.equal(siteSnippet('http://x', result.client.publicKey), `<script src="http://x/t.js" data-client="${result.client.publicKey}" async></script>`);

  const bare = await createStore(s.db, { name: 'Sem acesso' });
  assert.ok(bare.ok);
  assert.equal(bare.login, null);
  assert.deepEqual([bare.client.timezone, bare.client.whatsappMode], ['America/Sao_Paulo', 'baileys']);
});

test('NAD-02 AC16: nome vazio, usuário repetido, fuso e modo recusados dão a mensagem de hoje, devolvem o digitado e criam nada', async () => {
  const s = await setup();
  const rows = async () => [(await s.db.select().from(clients)).length, (await s.db.select().from(users)).length];
  const before = await rows();
  for (const [input, erro] of [
    [{ name: '   ' }, 'Informe o nome do cliente.'],
    [{ name: 7 }, 'Informe o nome do cliente.'],
    [{ name: 'X', username: 'LOJA' }, 'Esse usuário já existe.'],
    [{ name: 'X', timezone: 'Marte/Olimpo', username: 'novo' }, 'Fuso horário inválido: Marte/Olimpo'],
    [{ name: 'X', whatsappMode: 'fax' }, 'Modo de WhatsApp inválido: fax'],
  ] as const) {
    const result = await createStore(s.db, input);
    assert.ok(!result.ok, erro);
    assert.equal(result.erro, erro);
  }
  const kept = await createStore(s.db, { name: ' X ', timezone: 'Marte/Olimpo', adsCustomerId: '12', whatsappMode: 'cloud', username: 'Novo' });
  assert.deepEqual(!kept.ok && kept.values, { name: 'X', timezone: 'Marte/Olimpo', adsCustomerId: '12', whatsappMode: 'cloud', username: 'novo' });
  assert.deepEqual(await rows(), before);
});

async function withSale() {
  const s = await setup();
  const at = fromLocal('2026-12-01', s.client.timezone, '10:00');
  const [contact] = await s.db
    .insert(contacts)
    .values({ clientId: s.client.id, phone: '+5511990000001', origem: 'site', firstMessageAt: at, lastMessageAt: at, statusAt: at, status: 'vendeu' })
    .returning();
  const [sale] = await s.db.insert(sales).values({ clientId: s.client.id, contactId: contact!.id, valorCentavos: 100, soldAt: at, createdAt: at, updatedAt: at }).returning();
  const stored = async () => (await s.db.select().from(sales))[0]!;
  return { ...s, sale: sale!, stored };
}
const VALID = { valor: '1.250,90', data: '2026-11-30', hora: '14:30', telefone: '(55) 11 99000-0001' };

test('NAD-02 AC10: salvar uma venda válida grava valor, data e hora no fuso da loja', async () => {
  const s = await withSale();
  await saveSale(s.db, s.client, s.sale.id, VALID);
  const row = await s.stored();
  assert.deepEqual([row.valorCentavos, row.soldAt, row.contactId], [125_090, fromLocal('2026-11-30', s.client.timezone, '14:30'), s.sale.contactId]);
});

test('NAD-02 AC11: valor, data, hora e regra da venda inválidos dão a mensagem de hoje e não gravam', async () => {
  const s = await withSale();
  const before = await s.stored();
  for (const [change, erro, id] of [
    [{ valor: 'abc' }, 'Valor inválido.'],
    [{ valor: undefined }, 'Valor inválido.'],
    [{ data: '30/11/2026' }, 'Data ou hora inválida.'],
    [{ hora: '14h' }, 'Data ou hora inválida.'],
    [{ hora: undefined }, 'Data ou hora inválida.'],
    [{ hora: '25:99' }, 'Data ou hora inválida.'],
    [{ hora: '24:00' }, 'Data ou hora inválida.'],
    [{ hora: '23:60' }, 'Data ou hora inválida.'],
    [{ data: '2026-02-30' }, 'Data ou hora inválida.'],
    [{ telefone: '12' }, 'Telefone inválido'],
    [{ telefone: '5511911112222' }, 'Nenhum contato com o telefone +5511911112222'],
    [{}, 'Venda não encontrada', 999],
  ] as [Record<string, unknown>, string, number?][]) {
    await assert.rejects(saveSale(s.db, s.client, id ?? s.sale.id, { ...VALID, ...change }), (err: Error) => err instanceof PanelError && err.message === erro, erro);
  }
  assert.deepEqual(await s.stored(), before);
});
