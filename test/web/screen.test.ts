import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { after, before, beforeEach, mock, test } from 'node:test';
import { eq } from 'drizzle-orm';
import QRCode from 'qrcode';
import { clicks, clients } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import { createClient } from '../../src/services/accounts.js';
import { login } from '../helpers.js';
import { settle } from '../fakeWhatsApp.js';
import { seed, startNext } from './harness.js';

const TOKEN = 'token-interno-9f2c71';
const UNAVAILABLE = 'Não foi possível consultar o WhatsApp. Tente de novo em instantes.';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let api: NonNullable<Awaited<ReturnType<typeof startInternalApi>>>;
let apiPort: number;
let apiLog = '';
let cookie: string;

const startApi = async (port: number) =>
  (await startInternalApi({
    token: TOKEN, port, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions,
    logger: { level: 'trace', stream: { write: (line: string) => void (apiLog += line) } },
  }))!;

before(async () => {
  ctx = await seed({ maxSessions: 1 });
  api = await startApi(0);
  apiPort = (api.server.address() as { port: number }).port;
  next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${apiPort}` });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
});
beforeEach(async () => {
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
});
after(async () => {
  await next.stop();
  await api.close();
  await ctx.app.close();
  ctx.db.$client.close();
});

/** The markup a person sees, without the scripts that carry the data to the browser. */
const visible = (html: string) => html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '');

async function page(query = '') {
  const res = await fetch(`${next.url}/painel/whatsapp${query}`, { headers: { cookie } });
  assert.equal(res.status, 200);
  return visible(await res.text());
}

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

/** Submits the form that holds the button, as a browser without JavaScript would. */
async function press(html: string, label: string, opts: { origin?: string; extra?: Record<string, string>; query?: string } = {}) {
  const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) => f.includes(`>${label}</button>`));
  assert.ok(form, `sem botão "${label}"`);
  const data = new FormData();
  for (const [input] of form.matchAll(/<input\b[^>]*>/g)) {
    const name = input.match(/name="([^"]*)"/)?.[1];
    if (name) data.append(name, unescape(input.match(/value="([^"]*)"/)?.[1] ?? ''));
  }
  for (const [k, v] of Object.entries(opts.extra ?? {})) data.append(k, v);
  const res = await fetch(`${next.url}/painel/whatsapp${opts.query ?? ''}`, {
    method: 'POST', body: data, redirect: 'manual', headers: { cookie, origin: opts.origin ?? next.url },
  });
  return { status: res.status, html: visible(await res.text()) };
}

const state = () => ctx.sessions.status(ctx.client.id).state;
const qrOf = (code: string) => QRCode.toString(code, { type: 'svg', margin: 0, width: 264 });
const path = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('|');

test('C1: a tela mostra o aviso de conexão do connectionHealth para a loja da sessão', async () => {
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  assert.doesNotMatch(await page(), /Confira a conexão/);
  for (let i = 0; i < 5; i++) await ctx.db.insert(clicks).values({ clientId: ctx.client.id, ref: `REF${i}`, createdAt: Date.now() });
  try {
    const body = await page();
    assert.match(body, /Confira a conexão/);
    assert.match(body, /5 cliques no WhatsApp nas últimas 24 h e nenhuma mensagem recebida\./);
  } finally {
    await ctx.db.delete(clicks);
  }
  // The other reason depends on when WhatsApp last spoke, which only the worker knows.
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  const realNow = Date.now.bind(Date);
  const clock = mock.method(Date, 'now', () => realNow() - 13 * 60 * 60 * 1000);
  try {
    ctx.fake.last().open();
  } finally {
    clock.mock.restore();
  }
  await ctx.db.insert(clicks).values({ clientId: ctx.client.id, ref: 'MUDO1', createdAt: Date.now() });
  try {
    assert.match(await page(), /Nenhuma mensagem chegou há 13 h, mas houve 1 clique no WhatsApp nesse período\./);
    await ctx.db.insert(clicks).values({ clientId: ctx.client.id, ref: 'MUDO2', createdAt: Date.now() });
    assert.match(await page(), /há 13 h, mas houve 2 cliques no WhatsApp/);
  } finally {
    await ctx.db.delete(clicks);
  }
  const sources = readdirSync('web', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('.next'))
    .map((f) => readFileSync(`web/${f}`, 'utf8'))
    .join('\n');
  assert.match(sources, /from '(\.\.\/)+src\/services\/connectionHealth\.js'/);
  assert.doesNotMatch(sources, /from\(clicks\)|CLICKS_WITHOUT_MESSAGES_MIN|SILENCE_LIMIT_MS|function (connectionHealth|resolveSession)\b/);
});

test('C12: cada um dos oito estados aparece com um texto distinto', async () => {
  const seen: Record<string, string> = {};
  const see = async (expected: string, text: RegExp) => {
    assert.equal(state(), expected);
    const body = await page();
    assert.match(body, text, expected);
    seen[expected] = body.match(/<div id="wa-status">[\s\S]*<\/div>/)![0];
  };
  await see('desconectado', /O WhatsApp ainda não está conectado/);
  await ctx.sessions.connect(ctx.client.id);
  await see('conectando', /Conectando…/);
  ctx.fake.last().qr('QR-8');
  await see('aguardando_qr', /Aparelhos conectados/);
  await ctx.timers.advance(2 * 60 * 1000);
  await see('qr_expirado', /QR expirado\./);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open('5511999990000:3@s.whatsapp.net');
  await see('conectado', /Conectado<\/strong> \(11\) 99999-0000/);
  ctx.fake.last().close(500);
  await settle();
  await see('reconectando', /Reconectando…<\/strong> Tentativa 1\./);
  await ctx.timers.advance(1000);
  ctx.fake.last().close(440);
  await settle();
  await see('substituida', /Aberto em outro lugar/);
  await ctx.sessions.disconnect(ctx.client.id);
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().close(401);
  await settle();
  await see('desconectado_logout', /Escaneie o QR code para conectar de novo/);
  assert.equal(new Set(Object.values(seen)).size, 8);
});

test('C13: em aguardando_qr a tela traz o desenho do código atual do worker', async () => {
  await ctx.sessions.connect(ctx.client.id);
  for (const code of ['QR-PRIMEIRO', 'QR-SEGUNDO']) {
    ctx.fake.last().qr(code);
    const body = await page();
    const svg = body.match(/aria-label="QR code para conectar o WhatsApp">(<svg[\s\S]*?<\/svg>)/)?.[1];
    assert.ok(svg);
    assert.equal(path(svg), path(await qrOf(code)));
    assert.doesNotMatch(svg, /style=/);
  }
});

test('os botões da tela comandam o worker mesmo sem JavaScript', async () => {
  const on = await press(await page(), 'Conectar WhatsApp');
  assert.equal(on.status, 200);
  assert.equal(state(), 'conectando');
  assert.match(on.html, /Conectando…/);
  ctx.fake.last().open();
  const sock = ctx.fake.last();
  const off = await press(await page(), 'Desconectar');
  assert.equal(sock.loggedOut, true);
  assert.match(off.html, /O WhatsApp ainda não está conectado/);
});

test('C11: ação com Origin de outro host é recusada sem chamar o worker', async () => {
  const html = await page();
  const calls = apiLog.length;
  const socks = ctx.fake.socks.length;
  const res = await press(html, 'Conectar WhatsApp', { origin: 'https://outro.exemplo' });
  assert.ok(res.status >= 400, `status ${res.status}`);
  assert.equal(apiLog.length, calls, 'nenhum pedido chegou à API interna');
  assert.equal(ctx.fake.socks.length, socks);
  assert.equal(state(), 'desconectado');
});

test('C17: com o limite atingido a tela mostra "Limite de conexões atingido"', async () => {
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  await ctx.sessions.connect(other.id);
  try {
    const res = await press(await page(), 'Conectar WhatsApp');
    assert.match(res.html, /Limite de conexões atingido/);
    assert.equal(state(), 'desconectado');
  } finally {
    await ctx.sessions.disconnect(other.id);
  }
});

/** The screen itself: the menu around it has its own buttons ("Sair"). */
const inScreen = (html: string) => html.match(/<main\b[\s\S]*<\/main>/)![0];

test('C18: loja cloud vê que não há nada para conectar, sem botão', async () => {
  await ctx.db.update(clients).set({ whatsappMode: 'cloud' }).where(eq(clients.id, ctx.client.id));
  const calls = apiLog.length;
  const body = await page();
  assert.match(body, /Este cliente usa a Cloud API da Meta.*Não há nada para conectar aqui\./);
  assert.doesNotMatch(inScreen(body), /<button/);
  assert.equal(apiLog.length, calls);
});

test('C20: identificador de loja enviado pelo navegador é ignorado', async () => {
  const other = await createClient(ctx.db, { name: 'Loja Alheia' });
  const query = `?clientId=${other.id}&loja=${other.id}`;
  const html = await page(query);
  assert.match(html, new RegExp(`data-store="${ctx.client.id}"`));
  await press(html, 'Conectar WhatsApp', { query, extra: { clientId: String(other.id), loja: String(other.id) } });
  assert.equal(state(), 'conectando');
  assert.equal(ctx.sessions.status(other.id).state, 'desconectado');
});

test('C19: worker com erro, fora do ar ou mudo gera a mensagem de falha, sem "Desconectado"', async () => {
  const html = await page();
  await api.close();
  let fake: Server | undefined;
  // A fake left listening would hold the port and keep the test process alive.
  const closeFake = async () => {
    if (!fake?.listening) return;
    fake.closeAllConnections();
    await new Promise((r) => fake!.close(r));
  };
  const failing = async (what: string) => {
    const start = performance.now();
    const body = await page();
    assert.ok(body.includes(UNAVAILABLE), what);
    assert.doesNotMatch(inScreen(body), /Desconectado|ainda não está conectado|<button/, what);
    return performance.now() - start;
  };
  try {
    await failing('fora do ar');
    const pressed = await press(html, 'Conectar WhatsApp');
    assert.ok(pressed.html.includes(UNAVAILABLE));
    for (const mode of ['erro', 'mudo'] as const) {
      fake = createServer((_req, res) => void (mode === 'erro' && res.writeHead(500).end('{}')));
      await new Promise<void>((r) => fake!.listen(apiPort, '127.0.0.1', r));
      const took = await failing(mode);
      if (mode === 'mudo') assert.ok(took >= 2900 && took < 4500, `${took} ms`);
      await closeFake();
    }
  } finally {
    await closeFake();
    api = await startApi(apiPort);
  }
});

test('C23: os logs do worker e do Next não contêm o QR nem o token', async () => {
  const secret = 'QR-SEGREDO-4b8e1d';
  await press(await page(), 'Conectar WhatsApp');
  ctx.fake.last().qr(secret);
  await page();
  await fetch(`http://127.0.0.1:${apiPort}/internal/whatsapp/${ctx.client.id}`, { headers: { authorization: 'Bearer errado' } });
  const logs = [apiLog, next.logs(), JSON.stringify([ctx.log.infos, ctx.log.warns, ctx.log.errors])].join('\n');
  assert.match(apiLog, /\/internal\/whatsapp\//, 'os pedidos foram registrados');
  assert.match(next.logs(), /API interna do WhatsApp não respondeu/, 'o log do Next foi capturado, inclusive a falha');
  for (const s of [secret, TOKEN]) assert.ok(!logs.includes(s), s);
});
