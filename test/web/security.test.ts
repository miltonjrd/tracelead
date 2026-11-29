import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { login } from '../helpers.js';
import { seed, startNext } from './harness.js';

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
