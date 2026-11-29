import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { test } from 'node:test';
import { askWorker, WORKER_TIMEOUT_MS } from '../../web/lib/worker.js';

async function serve(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  return { target: { url: `http://127.0.0.1:${port}`, token: 't' }, close: () => (server.closeAllConnections(), server.close()) };
}

test('cliente da API interna desiste em 3 segundos', async () => {
  const s = await serve(() => {});
  try {
    // Monotonic: the wall clock can jump (WSL2 time sync does).
    const start = performance.now();
    assert.deepEqual(await askWorker(s.target, 1), { kind: 'unavailable' });
    const took = performance.now() - start;
    assert.equal(WORKER_TIMEOUT_MS, 3000);
    assert.ok(took >= 2900 && took < 4000, `${took} ms`);
  } finally {
    s.close();
  }
});

test('cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível', async () => {
  for (const [status, body] of [[500, '{"error":"x"}'], [401, '{"error":"não autorizado"}'], [200, 'não é json'], [200, '{}']] as const) {
    const s = await serve((_req, res) => res.writeHead(status).end(body));
    try {
      assert.deepEqual(await askWorker(s.target, 1), { kind: 'unavailable' }, `${status} ${body}`);
    } finally {
      s.close();
    }
  }
  assert.deepEqual(await askWorker({ url: 'http://127.0.0.1:1', token: 't' }, 1), { kind: 'unavailable' });
});

test('cliente da API interna manda o comando com o token e devolve estado ou limite', async () => {
  const seen: string[] = [];
  const s = await serve((req, res) => {
    seen.push(`${req.method} ${req.url} ${req.headers.authorization}`);
    if (req.url!.endsWith('/conectar')) return res.writeHead(409).end('{"error":"Limite de conexões atingido"}');
    res.end('{"status":{"state":"conectado","phone":"+5511"},"lastEventAt":null}');
  });
  try {
    assert.deepEqual(await askWorker(s.target, 7), { kind: 'ok', status: { state: 'conectado', phone: '+5511' }, lastEventAt: undefined });
    assert.deepEqual(await askWorker(s.target, 7, 'conectar'), { kind: 'limit', message: 'Limite de conexões atingido' });
    assert.deepEqual(seen, ['GET /internal/whatsapp/7 Bearer t', 'POST /internal/whatsapp/7/conectar Bearer t']);
  } finally {
    s.close();
  }
});
