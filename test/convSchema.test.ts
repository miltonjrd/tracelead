import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { openDb } from '../src/db/client.js';
import { createClient } from '../src/services/accounts.js';

function migrationSql(name: string): string[] {
  return readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8')
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);
}

test('schema: a migração 0010 mantém clientes e contatos e deixa as lojas em off', () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const names = readdirSync(new URL('../drizzle', import.meta.url)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).map((f) => f.replace('.sql', '')).sort();
  const before = names.filter((n) => n < '0010');
  for (const n of before) for (const stmt of migrationSql(n)) sqlite.exec(stmt);
  sqlite.exec(`insert into clients (name, public_key, timezone, currency, created_at) values ('Loja Antiga', 'k1', 'America/Sao_Paulo', 'BRL', 1)`);
  sqlite.exec(
    `insert into contacts (client_id, phone, first_message_at, last_message_at, origem, status, status_at) values (1, '+5511999990000', 5, 6, 'anuncio', 'aberto', 5)`,
  );
  for (const stmt of migrationSql('0010_conversation_analysis')) sqlite.exec(stmt);
  const client = sqlite.prepare('select name, conversation_mode as mode, business_hours as hours, conversation_consent_at as consent from clients').get();
  assert.deepEqual(client, { name: 'Loja Antiga', mode: 'off', hours: null, consent: null });
  assert.deepEqual(sqlite.prepare('select phone from contacts').all(), [{ phone: '+5511999990000' }]);
});

test('schema: loja nova nasce em off com horário comercial nulo', async () => {
  const db = openDb(':memory:');
  const client = await createClient(db, { name: 'Loja Nova' });
  assert.equal(client.conversationMode, 'off');
  assert.equal(client.businessHours, null);
});

test('schema: chaves únicas de conversa, mensagem e bloqueio', async () => {
  const db = openDb(':memory:');
  const client = await createClient(db, { name: 'Loja' });
  const sql = db.$client;
  const conv = () => sql.prepare(`insert into conversations (client_id, phone, started_by, started_at, last_message_at, last_sender) values (?, '+5511999990000', 'cliente', 1, 1, 'cliente')`).run(client.id);
  conv();
  assert.throws(conv, /UNIQUE/, 'mesma conversa duas vezes');
  const msg = (waId: string) =>
    sql.prepare(`insert into conversation_messages (conversation_id, client_id, wa_id, sender, sent_at, kind) values (1, ?, ?, 'cliente', 1, 'texto')`).run(client.id, waId);
  msg('A1');
  assert.throws(() => msg('A1'), /UNIQUE/, 'mesma mensagem duas vezes');
  msg('A2');
  const block = () => sql.prepare(`insert into conversation_blocks (client_id, phone, kind, created_at) values (?, '+5511999990000', 'limpa', 1)`).run(client.id);
  block();
  assert.throws(block, /UNIQUE|PRIMARY/, 'mesmo bloqueio duas vezes');
});

test('schema: a semente traz 6 critérios, 9 motivos e 7 objeções com os nomes aprovados', () => {
  const db = openDb(':memory:');
  const names = (kind: string) =>
    (db.$client.prepare('select name from reading_options where kind = ? order by position').all(kind) as { name: string }[]).map((r) => r.name);
  assert.deepEqual(names('criterio'), ['Abertura', 'Descoberta', 'Oferta', 'Objeções', 'Condução', 'Follow-up']);
  assert.deepEqual(names('motivo'), [
    'Preço',
    'Prazo ou entrega',
    'Sem estoque ou sem o produto',
    'Comprou do concorrente',
    'Sem urgência, só pesquisando',
    'Lead sumiu',
    'A loja não respondeu ou demorou demais',
    'Fora da região',
    'Outro',
  ]);
  assert.deepEqual(names('objecao'), [
    'Preço alto ou pediu desconto',
    'Frete ou prazo',
    'Desconfiança ou garantia',
    'Comparando com concorrente',
    'Precisa consultar outra pessoa',
    'Forma de pagamento',
    'Dúvida técnica sem resposta',
  ]);
  assert.equal((db.$client.prepare('select count(*) as n from reading_options where hidden = 1').get() as { n: number }).n, 0);
});
