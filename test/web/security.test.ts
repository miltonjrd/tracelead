import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { login } from '../helpers.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
});
after(async () => {
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const get = async (path = '/painel/whatsapp') => {
  const res = await fetch(`${next.url}${path}`, { headers: { cookie } });
  return { res, body: await res.text(), csp: res.headers.get('content-security-policy') ?? '' };
};
const nonceOf = (csp: string) => csp.match(/'nonce-([^']+)'/)?.[1];

test('C28: a CSP traz as diretivas do Fastify com nonce só no script-src', async () => {
  const fastify = String((await ctx.app.inject({ method: 'GET', url: '/login' })).headers['content-security-policy']);
  // Paths that merely start like the static folder are pages too.
  for (const path of ['/painel/whatsapp', '/pagina-que-nao-existe', '/_next/staticx', '/_next/static']) {
    const { csp, body } = await get(path);
    const nonce = nonceOf(csp);
    assert.ok(nonce, path);
    assert.equal(csp, fastify.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    const scripts = body.match(/<script\b[^>]*>/g) ?? [];
    assert.ok(scripts.length > 0);
    for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), `${path}: ${tag}`);
    assert.doesNotMatch(body, /<style\b| style="/, 'nada que o style-src bloqueie');
  }
});

test('C29: cada resposta da mesma página tem um nonce diferente', async () => {
  const nonces = [];
  for (let i = 0; i < 3; i++) nonces.push(nonceOf((await get()).csp));
  assert.equal(new Set(nonces).size, 3);
});

test('C31: o HTML vem com nosniff, Referrer-Policy e no-store', async () => {
  for (const path of ['/painel/whatsapp', '/pagina-que-nao-existe', '/_next/staticx', '/_next/static']) {
    const { res } = await get(path);
    assert.match(res.headers.get('content-type')!, /^text\/html/, path);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(res.headers.get('referrer-policy'), 'same-origin', path);
    const cache = res.headers.get('cache-control')!;
    // The screen sends exactly Fastify's value. On its own 404 Next replaces it with a longer list.
    if (path === '/painel/whatsapp') assert.equal(cache, 'no-store');
    else assert.ok(cache.split(/,\s*/).includes('no-store') && !/public|s-maxage/.test(cache), `${path}: ${cache}`);
  }
});

test('NPC-07 AC5: /painel leva a CSP do Fastify com nonce novo por resposta, sem violação no navegador', async () => {
  const fastify = String((await ctx.app.inject({ method: 'GET', url: '/login' })).headers['content-security-policy']);
  const nonces: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { res, csp, body } = await get('/painel?q=');
    assert.equal(res.status, 200);
    const nonce = nonceOf(csp)!;
    nonces.push(nonce);
    assert.equal(csp, fastify.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    const scripts = body.match(/<script\b[^>]*>/g) ?? [];
    assert.ok(scripts.length > 0);
    for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), tag);
  }
  assert.notEqual(nonces[0], nonces[1]);

  const proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'sid', value: cookie.slice('sid='.length), url: proxy.url }]);
    await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
    page.on('pageerror', (e) => void problems.push(e.message));
    await page.goto(`${proxy.url}/painel?q=`);
    await page.waitForLoadState('networkidle');
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await proxy.stop();
  }
});
