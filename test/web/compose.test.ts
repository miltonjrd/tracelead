// Needs Docker. Brings up docker-compose.spike.yml from scratch and never connects to WhatsApp.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request } from 'node:https';
import { after, before, test } from 'node:test';

const BASE = 'https://localhost:18443';
const TOKEN = 'token-apenas-para-o-teste-local';
const compose = (...args: string[]) =>
  execFileSync('docker', ['compose', '--env-file', '/dev/null', '-f', 'docker-compose.spike.yml', ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

interface Reply { status: number; headers: Record<string, string | string[] | undefined>; body: string }

/** Caddy signs `localhost` with its own local authority, so the certificate is not checked here. */
function call(path: string, opts: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<Reply>((done, fail) => {
    const req = request(`${BASE}${path}`, { method: opts.method ?? 'GET', headers: opts.headers, rejectUnauthorized: false }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => done({ status: res.statusCode!, headers: res.headers, body }));
    });
    req.on('error', fail).end(opts.body);
  });
}

/** Only the Next app puts a nonce in the policy. */
const fromNext = (r: Reply) => String(r.headers['content-security-policy']).includes("'nonce-");

let cookie: string;

before(async () => {
  compose('down', '-v');
  compose('up', '-d', '--build', '--wait');
  compose('exec', '-T', 'app', 'node', 'dist/cli.js', 'create-client', '--name', 'Loja Teste');
  compose('exec', '-T', 'app', 'node', 'dist/cli.js', 'create-user', '--username', 'loja', '--password', 'loja-pass-123', '--role', 'client', '--client', '1');
  for (let i = 0; ; i++) {
    const ok = await call('/painel/whatsapp').then((r) => r.status === 303, () => false);
    if (ok) break;
    assert.ok(i < 100, 'o Compose não respondeu');
    await new Promise((r) => setTimeout(r, 300));
  }
  const res = await call('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'username=loja&password=loja-pass-123',
  });
  assert.equal(res.status, 303);
  cookie = [res.headers['set-cookie']].flat()[0]!.split(';')[0]!;
}, { timeout: 600_000 });

after(() => void compose('down', '-v'), { timeout: 120_000 });

test('C24: /painel/whatsapp e /_next chegam ao Next pelo Caddy', async () => {
  const screen = await call('/painel/whatsapp', { headers: { cookie } });
  assert.equal(screen.status, 200);
  assert.ok(fromNext(screen));
  assert.match(screen.body, /data-store="1"/);
  const chunk = screen.body.match(/src="(\/_next\/static\/[^"]+\.js)"/)![1]!;
  const file = await call(chunk);
  assert.equal(file.status, 200);
  assert.match(String(file.headers['content-type']), /javascript/);
  const missing = await call('/_next/inexistente');
  assert.equal(missing.status, 404);
  assert.ok(fromNext(missing));
  const anonymous = await call('/painel/whatsapp');
  assert.equal(anonymous.headers.location, '/login', 'o redirecionamento mantém o endereço público');
});

test('uma ação da tela passa pela conferência de origem atrás do Caddy', async () => {
  const html = (await call('/painel/whatsapp', { headers: { cookie } })).body;
  const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) => f.includes('>Conectar WhatsApp</button>'))!;
  // In cloud mode the action never reaches the worker, so nothing here talks to WhatsApp.
  compose('exec', '-T', 'app', 'node', 'dist/cli.js', 'update-client', '--id', '1', '--whatsapp-mode', 'cloud');
  try {
    const send = (origin: string) => {
      const boundary = 'limite-do-teste';
      const body = [...form.matchAll(/<input\b[^>]*>/g)]
        .map(([input]) => {
          const name = input.match(/name="([^"]*)"/)![1]!;
          const value = (input.match(/value="([^"]*)"/)?.[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
          return `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
        })
        .join('') + `--${boundary}--\r\n`;
      return call('/painel/whatsapp', {
        method: 'POST', body,
        headers: { cookie, origin, 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(Buffer.byteLength(body)) },
      });
    };
    const ours = await send(BASE);
    assert.equal(ours.status, 200);
    assert.match(ours.body, /Não há nada para conectar aqui/);
    assert.ok((await send('https://outro.exemplo')).status >= 400);
  } finally {
    compose('exec', '-T', 'app', 'node', 'dist/cli.js', 'update-client', '--id', '1', '--whatsapp-mode', 'baileys');
  }
});

test('NPC-07 AC7: /painel, com ou sem parâmetros, e /painel/api/ chegam ao Next pelo Caddy, e uma gravação passa pela conferência de origem', async () => {
  for (const path of ['/painel?q=', '/painel?origem=site&pagina=2', '/painel/api/contatos', '/painel/api/contatos/novos']) {
    const r = await call(path, { headers: { cookie } });
    assert.equal(r.status, 200, path);
    assert.ok(fromNext(r), path);
  }
  const list = await call('/painel', { headers: { cookie } });
  assert.equal(list.status, 200);
  assert.ok(fromNext(list));
  assert.match(list.body, /<main class="panel-col" data-store="1"/);
  // A contact that does not exist: the write gets past the origin check and is refused by the service.
  const write = (origin: string) =>
    call('/painel/api/contatos/999/reabrir', { method: 'POST', body: '{}', headers: { cookie, origin, 'content-type': 'application/json', 'content-length': '2' } });
  assert.equal((await write(BASE)).status, 422);
  assert.equal((await write('https://outro.exemplo')).status, 403);
});

test('C25 e NPC-07 AC7: os outros caminhos, inclusive os demais de /painel/, chegam ao Fastify', async () => {
  for (const path of ['/painel/sem-resposta', '/painel/funil', '/painel/whatsapp/estado', '/painel/resultados', '/login']) {
    const r = await call(path, { headers: path === '/login' ? {} : { cookie } });
    assert.equal(r.status, 200, path);
    assert.ok(!fromNext(r), path);
  }
  const health = await call('/health');
  assert.equal(health.status, 200);
  assert.match(String(health.headers['content-type']), /json/);
  const tracker = await call('/t.js');
  assert.equal(tracker.status, 200);
  assert.equal(tracker.headers['access-control-allow-origin'], '*');
  for (const path of ['/PAINEL/WHATSAPP', '/_NEXT/x', '/painel/Whatsapp', '/PAINEL', '/Painel/api/contatos', '/painel/', '/painel/apix']) {
    assert.ok(!fromNext(await call(path, { headers: { cookie } })), path);
  }
  const webhook = await call('/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1');
  assert.equal(webhook.status, 403);
});

test('C26: nada da API interna responde de fora', async () => {
  const headers = { authorization: `Bearer ${TOKEN}` };
  for (const path of ['/internal/whatsapp/1', '/painel/whatsapp/../../internal/whatsapp/1', '/_next/../internal/whatsapp/1']) {
    const r = await call(path, { headers });
    assert.notEqual(r.status, 200, path);
    assert.doesNotMatch(r.body, /lastEventAt|"status"/, path);
  }
  const published = compose('ps', '--format', '{{.Service}} {{.Ports}}');
  assert.doesNotMatch(published, /->3001/);
  assert.doesNotMatch(published, /^(app|web) .*->/m);
  // The same request works inside the Docker network, so the checks above are not vacuous.
  const inside = compose('exec', '-T', 'web', 'node', '-e',
    `fetch('http://app:3001/internal/whatsapp/1',{headers:{authorization:'Bearer ${TOKEN}'}}).then(r=>r.text()).then(console.log)`);
  assert.match(inside, /"status":\{"state":"desconectado"\}/);
});

test('C27: recriar o Next não recria nem reinicia o worker', { timeout: 180_000 }, async () => {
  const inspect = (service: string) =>
    execFileSync('docker', ['inspect', '-f', '{{.Id}} {{.State.StartedAt}} {{.RestartCount}}', compose('ps', '-q', service)], { encoding: 'utf8' }).trim();
  const app = inspect('app');
  const web = inspect('web');
  compose('up', '-d', '--no-deps', '--force-recreate', 'web');
  assert.notEqual(inspect('web'), web);
  assert.equal(inspect('app'), app);
});
