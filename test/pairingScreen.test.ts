// The WhatsApp screen of the store when it connects by code: what it asks of the worker and what it draws.
import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { test } from 'node:test';
import { askWorker } from '../web/lib/worker.js';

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
