// Runs the standalone server of `npm run web:build` from a copy outside the repository, laid out as in
// the production image, so nothing can be found in the repository's own node_modules or src.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { assetUrl } from '../../src/routes/static.js';
import { login } from '../helpers.js';
import { seed } from './harness.js';

const root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'tracelead-standalone-'));

let ctx: Awaited<ReturnType<typeof seed>>;
let server: ChildProcess;
let url: string;
let output = '';

before(async () => {
  ctx = await seed();
  cpSync(join(root, 'web/.next/standalone'), dir, { recursive: true, verbatimSymlinks: true });
  cpSync(join(root, 'web/.next/static'), join(dir, 'web/.next/static'), { recursive: true });
  cpSync(join(root, 'public/app.css'), join(dir, 'public/app.css'));
  const port = await new Promise<number>((done) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(dir, 'web/server.js')], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), HOSTNAME: '127.0.0.1', DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost', IP_HASH_SECRET: 'segredo-de-teste' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (d) => (output += d));
  server.stderr!.on('data', (d) => (output += d));
  for (let i = 0; ; i++) {
    if (server.exitCode !== null || i > 300) throw new Error(`o servidor standalone não subiu:\n${output}`);
    try {
      await fetch(`${url}/_next/inexistente`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
});

after(async () => {
  server?.kill('SIGTERM');
  await ctx.app.close();
  ctx.db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

test('NPC-08 AC2: o servidor standalone, fora do repositório, serve as telas e a API com os serviços de src/', async () => {
  const headers = { cookie: await login(ctx.app, 'loja', 'loja-pass-123') };
  const page = await fetch(`${url}/painel`, { headers, redirect: 'manual' });
  const html = await page.text();
  assert.equal(page.status, 200, output);
  assert.match(html, new RegExp(`data-store="${ctx.client.id}"`));
  assert.ok(html.includes(assetUrl('app.css')), 'o estilo é o do Fastify, com o mesmo hash');
  const chunk = html.match(/src="(\/_next\/static\/[^"]+\.js)"/)![1]!;
  assert.equal((await fetch(`${url}${chunk}`)).status, 200);
  const list = await fetch(`${url}/painel/api/contatos`, { headers });
  assert.equal(list.status, 200, output);
  assert.deepEqual(((await list.json()) as { pendentes: unknown[] }).pendentes, []);
  assert.equal((await fetch(`${url}/painel/whatsapp`, { headers })).status, 200, output);
});

test('NPC-08 AC2: o que o build leva para o servidor não tem playwright nem typescript', () => {
  for (const name of ['playwright', 'playwright-core', 'typescript', 'tsx']) {
    assert.ok(!existsSync(join(dir, 'node_modules', name)) && !existsSync(join(dir, 'web/node_modules', name)), name);
  }
});

test('NPC-08 AC2: o servidor leva só o que roda, sem os fontes nem os arquivos soltos do repositório', () => {
  for (const path of ['web/app', 'web/lib', 'web/proxy.ts', 'web/next.config.ts', 'src', 'test', 'data', '.env']) {
    assert.ok(!existsSync(join(root, 'web/.next/standalone', path)), path);
  }
});
