// Runs the production build of the Next app (`npm run web:build` first) against a temporary database.
import { spawn } from 'node:child_process';
import { createServer as createHttpServer, request as httpRequest, type IncomingMessage } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { openDb } from '../../src/db/client.js';
import type { ContentStore } from '../../src/services/conversations/contentStore.js';
import { createClient, createUser } from '../../src/services/accounts.js';
import { WhatsAppSessions } from '../../src/services/whatsappSessions.js';
import { FakeTimers, fakeFactory, silentLog } from '../fakeWhatsApp.js';

export async function seed(opts: { maxSessions?: number; contentStore?: ContentStore; env?: Record<string, string> } = {}) {
  const path = tempDbPath();
  const db = openDb(path);
  const config = loadConfig({ BASE_URL: 'http://localhost', BACKUP_DIR: join(path, '..', 'backups'), ...opts.env });
  const timers = new FakeTimers();
  const fake = fakeFactory();
  const log = silentLog();
  const sessions = new WhatsAppSessions(db, { maxSessions: opts.maxSessions ?? 5, socketFactory: fake.factory, log, schedule: timers.schedule });
  const app = await buildApp({ config, db, sessions, contentStore: opts.contentStore });
  const client = await createClient(db, { name: 'Loja Teste' });
  await createUser(db, { username: 'admin', password: 'admin-pass-123', role: 'admin' });
  const user = await createUser(db, { username: 'loja', password: 'loja-pass-123', role: 'client', clientId: client.id });
  return { path, db, config, app, sessions, fake, timers, log, client, user };
}

const root = resolve(import.meta.dirname, '../..');

export const tempDbPath = () => join(mkdtempSync(join(tmpdir(), 'tracelead-web-')), 'tracker.db');

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const s = createServer().once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });
}

export async function startNext(env: Record<string, string>) {
  const port = await freePort();
  const child = spawn(process.execPath, [join(root, 'web/node_modules/next/dist/bin/next'), 'start', 'web', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', IP_HASH_SECRET: 'segredo-de-teste', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || i > 300) throw new Error(`next start não subiu:\n${output}`);
    try {
      await fetch(`${url}/_next/inexistente`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return {
    url,
    logs: () => output,
    stop: () =>
      new Promise<void>((done) => {
        if (child.exitCode !== null) return done();
        child.once('exit', () => done());
        child.kill('SIGTERM');
      }),
  };
}

/**
 * Which server gets a path, as in the Caddyfile: the screens already in Next, and Next's own files.
 * The match is case-sensitive, because Fastify's routes are and Caddy's `path` is not.
 */
export const NEXT_PATHS = /^\/(painel$|painel\/api\/|painel\/resultados$|painel\/funil$|painel\/whatsapp$|admin$|admin\/api\/|admin\/novo$|admin\/sem-resposta$|admin\/c\/[^/]+$|admin\/c\/[^/]+\/contatos$|admin\/c\/[^/]+\/sem-resposta$|admin\/c\/[^/]+\/vendas$|admin\/c\/[^/]+\/exportacoes$|admin\/c\/[^/]+\/sistema$|admin\/c\/[^/]+\/atendimento$|admin\/c\/[^/]+\/leituras$|admin\/c\/[^/]+\/leituras\/opcoes$|admin\/c\/[^/]+\/conversas$|admin\/c\/[^/]+\/conversas\/[^/]+$|_next\/)/;

/** The screens Next serves whose posts stay on Fastify: the `@auth` matcher of the Caddyfiles. */
export const NEXT_AUTH = /^\/(login|senha)$/;

/** Starts Fastify's listener on a free port, for a proxy to reach; the app's `close` stops it. */
export async function listen(app: Awaited<ReturnType<typeof seed>>['app']): Promise<string> {
  return app.listen({ port: 0, host: '127.0.0.1' }).then(() => {
    const { port } = app.server.address() as { port: number };
    return `http://127.0.0.1:${port}`;
  });
}

/**
 * Stands in for the Caddy of production: one address in front of Next and Fastify, splitting by path
 * with `NEXT_PATHS`. Like Caddy it keeps the `Host` of the browser and adds the `X-Forwarded-*` headers.
 */
export async function startProxy(upstreams: { next: string; fastify: string }) {
  const server = createHttpServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]!;
    const screen = (req.method === 'GET' || req.method === 'HEAD') && NEXT_AUTH.test(path);
    const target = new URL(screen || NEXT_PATHS.test(path) ? upstreams.next : upstreams.fastify);
    const upstream = httpRequest(
      {
        host: target.hostname,
        port: target.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-proto': 'http' },
      },
      (reply: IncomingMessage) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502).end();
    });
    req.pipe(upstream);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
