// The WhatsApp screen of the store when it connects by code: what it asks of the worker and what it draws.
import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { test } from 'node:test';
import { screenModel } from '../web/lib/view.js';
import { askWorker } from '../web/lib/worker.js';
import type { SessionStatus } from '../src/services/whatsappSessions.js';

const modelOf = (status: SessionStatus) => screenModel('baileys', { kind: 'ok', status, lastEventAt: undefined });

async function serve(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  return { target: { url: `http://127.0.0.1:${port}`, token: 't' }, close: () => (server.closeAllConnections(), server.close()) };
}

test('o número vai só no corpo do POST ao worker', async () => {
  const seen: { method?: string; url?: string; headers: string; body: string }[] = [];
  const s = await serve((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: JSON.stringify(req.headers), body });
      res.end('{"status":{"state":"conectando"},"lastEventAt":null}');
    });
  });
  try {
    await askWorker(s.target, 7, 'conectar', '5511912345678');
    await askWorker(s.target, 7, 'conectar');
    const [withPhone, without] = seen;
    assert.deepEqual([withPhone!.method, withPhone!.url, withPhone!.body], ['POST', '/internal/whatsapp/7/conectar', '{"telefone":"5511912345678"}']);
    assert.doesNotMatch(`${withPhone!.url}${withPhone!.headers}`, /5511912345678|11912345678/);
    assert.deepEqual([without!.method, without!.url, without!.body], ['POST', '/internal/whatsapp/7/conectar', '']);
  } finally {
    s.close();
  }
});

test('aguardando_codigo faz a tela consultar de novo e leva o código', () => {
  const m = modelOf({ state: 'aguardando_codigo', code: 'ABCD1234' });
  assert.equal(m.kind, 'status');
  if (m.kind !== 'status') return;
  assert.deepEqual([m.poll, m.code, m.connectLabel, m.codeFailed], [true, 'ABCD1234', null, false]);
  // The code is drawn only while it is waited for.
  for (const status of [{ state: 'desconectado' }, { state: 'codigo_expirado' }, { state: 'conectado', phone: '+5511912345678' }] as SessionStatus[]) {
    const other = modelOf(status);
    assert.equal(other.kind === 'status' ? other.code : 'x', '');
  }
});

test('codigo_expirado não consulta de novo e oferece um novo código', () => {
  const m = modelOf({ state: 'codigo_expirado' });
  assert.deepEqual(m.kind === 'status' ? [m.poll, m.connectLabel, m.code] : [], [false, 'Receber novo código', '']);
});

test('a recusa do código vem no modelo só com o motivo código', () => {
  const failed = modelOf({ state: 'desconectado', motivo: 'codigo' });
  const plain = modelOf({ state: 'desconectado' });
  assert.deepEqual([failed.kind === 'status' && failed.codeFailed, plain.kind === 'status' && plain.codeFailed], [true, false]);
});
