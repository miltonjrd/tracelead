// Needs Docker. Brings up docker-compose.spike.yml and the production docker-compose.yml from scratch,
// each under a test project of its own, and never connects to WhatsApp. The user's .env is never read.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const BASE = 'https://localhost:18443';
const TOKEN = 'token-apenas-para-o-teste-local';
const compose = (...args: string[]) =>
  execFileSync('docker', ['compose', '--env-file', '/dev/null', '-f', 'docker-compose.spike.yml', ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

interface Reply { status: number; headers: Record<string, string | string[] | undefined>; body: string }

/** Caddy signs `localhost` with its own local authority, so the certificate is not checked here. */
function call(path: string, opts: { method?: string; headers?: Record<string, string>; body?: string } = {}, base = BASE) {
  return new Promise<Reply>((done, fail) => {
    const req = request(`${base}${path}`, { method: opts.method ?? 'GET', headers: opts.headers, rejectUnauthorized: false }, (res) => {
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
  const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) => f.includes('>Conectar com QR code</button>'))!;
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
  for (const path of ['/painel?q=', '/painel?origem=site&pagina=2', '/painel/api/contatos', '/painel/api/contatos/novos', '/painel/resultados?atalho=30', '/painel/api/resultados', '/painel/funil', '/painel/api/funil']) {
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
  const feed = await call('/painel/sem-resposta', { headers: { cookie } });
  assert.equal(feed.status, 200);
  assert.ok(!fromNext(feed));
  // The login screen is Next's; its post is Fastify's, as the sign-in of this file shows.
  const screen = await call('/login');
  assert.equal(screen.status, 200);
  assert.ok(fromNext(screen));
  // The old routes of the WhatsApp screen are no longer anywhere.
  const old = await call('/painel/whatsapp/estado', { headers: { cookie } });
  assert.equal(old.status, 404);
  assert.ok(!fromNext(old));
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

describe('produção: docker-compose.yml', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-prodtest-'));
  const envFile = join(dir, 'env');
  const override = join(dir, 'override.yml');
  const token = 'token-do-teste-de-producao';
  // The test's own variables and ports in place of .env, 80 and 443; everything else is the file's.
  writeFileSync(envFile, `TRACK_DOMAIN=localhost\nBASE_URL=https://localhost:28443\nIP_HASH_SECRET=apenas-teste\nENABLE_JOBS=false\nINTERNAL_API_TOKEN=${token}\n`);
  writeFileSync(override, `services:
  app:
    env_file: !override ["${envFile}"]
  web:
    env_file: !override ["${envFile}"]
  caddy:
    ports: !override ["127.0.0.1:28080:80", "127.0.0.1:28443:443"]
`);
  const args = ['compose', '-p', 'tracelead-prodtest', '--env-file', envFile, '-f', 'docker-compose.yml', '-f', override];
  const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !['INTERNAL_API_TOKEN', 'TRACK_DOMAIN'].includes(k)));
  const prod = (...rest: string[]) => execFileSync('docker', [...args, ...rest], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: clean() }).trim();
  const inWeb = (script: string) => prod('exec', '-T', 'web', 'node', '-e', script);

  before(() => {
    prod('down', '-v');
    prod('up', '-d', '--build', '--wait');
    prod('exec', '-T', 'app', 'node', 'dist/cli.js', 'create-client', '--name', 'Loja Teste');
    prod('exec', '-T', 'app', 'node', 'dist/cli.js', 'create-user', '--username', 'loja', '--password', 'loja-pass-123', '--role', 'client', '--client', '1');
  }, { timeout: 900_000 });
  after(() => {
    prod('down', '-v');
    rmSync(dir, { recursive: true, force: true });
  }, { timeout: 120_000 });

  test('NPC-08 AC3: sobem o worker e o Next, que lê o banco do worker e alcança a API interna', () => {
    assert.deepEqual(prod('ps', '--services', '--status', 'running').split('\n').sort(), ['app', 'caddy', 'web']);
    const out = inWeb(`(async () => {
      const login = await fetch('http://app:3000/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=loja&password=loja-pass-123' });
      const cookie = login.headers.getSetCookie()[0].split(';')[0];
      const page = await fetch('http://127.0.0.1:3000/painel', { redirect: 'manual', headers: { cookie } });
      const html = await page.text();
      const worker = await fetch(process.env.INTERNAL_API_URL + '/internal/whatsapp/1', { headers: { authorization: 'Bearer ' + process.env.INTERNAL_API_TOKEN } });
      console.log(JSON.stringify({ page: page.status, store: html.includes('data-store="1"'), worker: await worker.json() }));
    })()`);
    const seen = JSON.parse(out) as { page: number; store: boolean; worker: { status: { state: string } } };
    assert.equal(seen.page, 200);
    assert.ok(seen.store);
    assert.equal(seen.worker.status.state, 'desconectado');
  });

  test('NPC-08 AC3: a API interna não tem porta publicada, e só o Caddy publica portas', () => {
    const published = prod('ps', '--format', '{{.Service}} {{.Ports}}');
    assert.doesNotMatch(published, /->3001/);
    assert.doesNotMatch(published, /^(app|web) .*->/m);
    assert.match(published, /^caddy .*->443/m);
  });

  test('NPC-08 AC3: recriar o Next não recria nem reinicia o worker', { timeout: 300_000 }, () => {
    const inspect = (service: string) =>
      execFileSync('docker', ['inspect', '-f', '{{.Id}} {{.State.StartedAt}} {{.RestartCount}}', prod('ps', '-q', service)], { encoding: 'utf8' }).trim();
    const app = inspect('app');
    const web = inspect('web');
    prod('up', '-d', '--no-deps', '--build', '--force-recreate', 'web');
    assert.notEqual(inspect('web'), web);
    assert.equal(inspect('app'), app);
  });

  test('NPC-08 AC4: o Caddyfile de produção leva /painel, /painel/api/, /painel/whatsapp e /_next/ ao Next e o resto ao Fastify', async () => {
    const through = (path: string, init?: Parameters<typeof call>[1]) => call(path, init, 'https://localhost:28443');
    const login = await through('/login', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=loja&password=loja-pass-123',
    });
    assert.equal(login.status, 303);
    const headers = { cookie: [login.headers['set-cookie']].flat()[0]!.split(';')[0]! };
    for (const path of ['/painel', '/painel?q=', '/painel/api/contatos', '/painel/resultados', '/painel/funil', '/painel/whatsapp', '/_next/inexistente']) {
      const r = await through(path, { headers });
      assert.equal(r.status, path === '/_next/inexistente' ? 404 : 200, path);
      assert.ok(fromNext(r), path);
    }
    const screen = await through('/login');
    assert.equal(screen.status, 200);
    assert.ok(fromNext(screen));
    for (const path of ['/painel/sem-resposta', '/health', '/t.js']) {
      const r = await through(path, { headers });
      assert.equal(r.status, 200, path);
      assert.ok(!fromNext(r), path);
    }
    for (const path of ['/PAINEL/WHATSAPP', '/PAINEL', '/painel/']) assert.ok(!fromNext(await through(path, { headers })), path);
  });

  test('NPC-08 AC5: sem INTERNAL_API_TOKEN o Compose de produção recusa subir o Next', () => {
    const refused = spawnSync('docker', ['compose', '-p', 'tracelead-prodtest', '--env-file', '/dev/null', '-f', 'docker-compose.yml', '-f', override, 'config', '--quiet', 'web'],
      { encoding: 'utf8', env: { ...clean(), TRACK_DOMAIN: 'localhost', INTERNAL_API_TOKEN: '' } });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /INTERNAL_API_TOKEN/);
  });
});
