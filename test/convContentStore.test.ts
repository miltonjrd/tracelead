import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDb } from '../src/db/client.js';
import { openContentStore, UNREADABLE } from '../src/services/conversations/contentStore.js';

function fresh(key = randomBytes(32)) {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-content-'));
  const opts = { dbPath: join(dir, 'conversations.db'), audioDir: join(dir, 'audio'), key };
  return { dir, opts, store: openContentStore(opts) };
}

const allBytes = (dir: string): Buffer => {
  const walk = (d: string): Buffer[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [readFileSync(join(d, e.name))]));
  return Buffer.concat(walk(dir));
};

test('content store: texto faz ida e volta e o arquivo não tem o texto em claro', () => {
  const { dir, store } = fresh();
  store.putText(1, 10, 'preciso de um orçamento reconhecivel');
  assert.equal(store.getText(10), 'preciso de um orçamento reconhecivel');
  store.putText(1, 10, 'texto editado');
  assert.equal(store.getText(10), 'texto editado', 'regravar troca o texto');
  store.close();
  assert.equal(allBytes(dir).includes(Buffer.from('reconhecivel')), false);
  assert.equal(allBytes(dir).includes(Buffer.from('texto editado')), false);
});

test('content store: áudio vira arquivo cifrado, sem tmp sobrando, e volta igual', () => {
  const { dir, opts, store } = fresh();
  const bytes = Buffer.concat([Buffer.from('OggS-marcador-reconhecivel'), randomBytes(3000)]);
  store.putAudio(7, 21, bytes);
  assert.deepEqual(store.getAudio(7, 21), bytes);
  assert.deepEqual(readdirSync(join(opts.audioDir, '7')), ['21.enc']);
  assert.equal(readFileSync(join(opts.audioDir, '7', '21.enc')).includes(Buffer.from('marcador-reconhecivel')), false);
  store.close();
  assert.equal(allBytes(dir).includes(Buffer.from('marcador-reconhecivel')), false);
});

test('content store: texto e legenda/áudio da mesma mensagem convivem', () => {
  const { store } = fresh();
  store.putText(1, 5, 'legenda');
  store.putAudio(1, 5, Buffer.from('audio'));
  assert.equal(store.getText(5), 'legenda');
  assert.deepEqual(store.getAudio(1, 5), Buffer.from('audio'));
});

test('content store: chave trocada devolve ilegível e o que não existe devolve null', () => {
  const a = fresh();
  a.store.putText(1, 1, 'segredo');
  a.store.putAudio(1, 1, Buffer.from('som'));
  a.store.close();
  const b = openContentStore({ ...a.opts, key: randomBytes(32) });
  assert.equal(b.getText(1), UNREADABLE);
  assert.equal(b.getAudio(1, 1), UNREADABLE);
  assert.equal(b.getText(999), null);
  assert.equal(b.getAudio(1, 999), null);
});

test('content store: apagar por mensagem remove linha e arquivo, e repetir é seguro', () => {
  const { opts, store } = fresh();
  store.putText(1, 1, 'a');
  store.putAudio(1, 2, Buffer.from('b'));
  store.putText(1, 3, 'c');
  assert.deepEqual(store.deleteMessages([1, 2, 99]), { rows: 2, audios: 1 });
  assert.equal(store.getText(1), null);
  assert.equal(store.getAudio(1, 2), null);
  assert.equal(existsSync(join(opts.audioDir, '1', '2.enc')), false);
  assert.equal(store.getText(3), 'c', 'as outras ficam');
  assert.deepEqual(store.deleteMessages([1, 2]), { rows: 0, audios: 0 });
});

test('content store: apagar a loja leva só o conteúdo dela', () => {
  const { opts, store } = fresh();
  store.putText(1, 1, 'loja 1');
  store.putAudio(1, 2, Buffer.from('x'));
  store.putText(2, 3, 'loja 2');
  store.putAudio(2, 4, Buffer.from('y'));
  assert.deepEqual(store.deleteClient(1), { rows: 2, audios: 1 });
  assert.equal(store.getText(1), null);
  assert.equal(existsSync(join(opts.audioDir, '1')), false);
  assert.equal(store.getText(3), 'loja 2');
  assert.deepEqual(store.getAudio(2, 4), Buffer.from('y'));
});

test('content store: varredura apaga só o conteúdo sem mensagem', () => {
  const { store } = fresh();
  store.putText(1, 1, 'fica');
  store.putText(1, 2, 'órfão');
  store.putAudio(1, 3, Buffer.from('órfão'));
  assert.deepEqual(store.sweepOrphans(new Set([1])), { rows: 2, audios: 1 });
  assert.equal(store.getText(1), 'fica');
  assert.equal(store.getText(2), null);
});

test('content store: nada vai para o banco principal e o id inválido é recusado', () => {
  const { store } = fresh();
  store.putText(1, 1, 'x');
  const main = openDb(':memory:');
  const tables = main.$client.prepare(`select name from sqlite_master where name = 'message_contents'`).all();
  assert.deepEqual(tables, []);
  assert.throws(() => store.putText(1, -1, 'x'), /inválido/);
  assert.throws(() => store.putAudio(1, 1.5, Buffer.from('x')), /inválido/);
});
