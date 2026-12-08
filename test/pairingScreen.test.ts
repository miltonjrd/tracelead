// The WhatsApp screen of the store when it connects by code: what it asks of the worker and what it draws.
import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { test } from 'node:test';
import { screenModel } from '../web/lib/view.js';
import { askWorker } from '../web/lib/worker.js';
import type { SessionStatus } from '../src/services/whatsappSessions.js';
import { statusMarkup } from './statusMarkup.js';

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

const render = (status: SessionStatus, opts?: Parameters<typeof statusMarkup>[2]) => statusMarkup('baileys', status, opts);
/** What a person reads: the markup without its tags. */
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'");
/** The button with this label, as a matcher that does not depend on the order React writes the attributes. */
const submit = (name: string, value: string, label: string) => ({
  test: (html: string) => {
    const tag = html.match(new RegExp(`<button\\b[^>]*>${label}</button>`))?.[0] ?? '';
    return tag.includes('type="submit"') && tag.includes(`name="${name}"`) && tag.includes(`value="${value}"`);
  },
});
const shows = (html: string, button: { test: (html: string) => boolean }, message?: string) => assert.ok(button.test(html), message);

test('nos estados sem sessão a tela oferece o código e o QR', () => {
  const states: [SessionStatus, string][] = [
    [{ state: 'desconectado' }, 'Receber código'],
    [{ state: 'desconectado_logout' }, 'Receber código'],
    [{ state: 'qr_expirado' }, 'Receber código'],
    [{ state: 'substituida' }, 'Receber código'],
    [{ state: 'codigo_expirado' }, 'Receber novo código'],
  ];
  for (const [status, label] of states) {
    const html = render(status);
    assert.match(html, /<label for="telefone">Número do WhatsApp \(com DDD\)<\/label>/, status.state);
    assert.match(html, /<input\b(?=[^>]*\bid="telefone")(?=[^>]*\bname="telefone")(?=[^>]*\btype="tel")[^>]*>/, status.state);
    shows(html, submit('modo', 'codigo', label), status.state);
    shows(html, submit('modo', 'qr', 'Conectar com QR code'), status.state);
  }
  // Connected, connecting and waiting states have no form to start another connection.
  for (const status of [{ state: 'conectado', phone: '+5511912345678' }, { state: 'conectando' }, { state: 'aguardando_codigo', code: 'ABCD1234' }, { state: 'reconectando', attempt: 1 }] as SessionStatus[]) {
    assert.doesNotMatch(render(status), /name="telefone"/, status.state);
  }
});

test('em aguardando_codigo a tela mostra o código em grupos de 4 e as instruções', () => {
  const html = render({ state: 'aguardando_codigo', code: 'ABCD1234' });
  assert.match(html, /<p class="pair-code"[^>]*>ABCD-1234<\/p>/);
  assert.ok(text(html).includes('No celular, abra o WhatsApp, vá em Aparelhos conectados, toque em Conectar um aparelho, depois em Conectar com número de telefone e digite o código.'));
});

test('em aguardando_codigo o QR não aparece', () => {
  const html = render({ state: 'aguardando_codigo', code: 'ABCD1234' }, { qrSvg: '<svg id="qr-fake"></svg>' });
  assert.doesNotMatch(html, /class="qr"|qr-fake|<svg/);
});

test('código expirado mostra a mensagem e Receber novo código', () => {
  const html = render({ state: 'codigo_expirado' });
  assert.ok(text(html).includes('Código expirado.'));
  shows(html, submit('modo', 'codigo', 'Receber novo código'));
  assert.match(html, /name="telefone"/);
});

test('a falha do pedido de código mostra a orientação e o formulário', () => {
  const html = render({ state: 'desconectado', motivo: 'codigo' });
  assert.ok(text(html).includes('Não foi possível gerar o código. Confira o número e tente de novo.'));
  assert.doesNotMatch(text(render({ state: 'desconectado' })), /gerar o código/);
  shows(html, submit('modo', 'codigo', 'Receber código'));
});

test('logout pelo celular oferece o código e o QR', () => {
  const html = render({ state: 'desconectado_logout' });
  assert.ok(text(html).includes('Desconectado'));
  shows(html, submit('modo', 'codigo', 'Receber código'));
  shows(html, submit('modo', 'qr', 'Conectar com QR code'));
});
