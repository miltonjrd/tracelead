import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { eq } from 'drizzle-orm';
import { clients } from '../../src/db/schema.js';
import { assetUrl } from '../../src/routes/static.js';
import { panelNav } from '../../src/views/panel.js';
import { hasAlert, overdueLeads } from '../../src/services/waits.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { login } from '../helpers.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let cookie: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  await proxy.stop();
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

const whatsapp = async () => {
  const res = await fetch(`${next.url}/painel/whatsapp`, { headers: { cookie } });
  assert.equal(res.status, 200);
  return res.text();
};

interface Menu {
  items: { href: string; label: string; active: boolean; current: boolean }[];
  badge: { text: string; hidden: boolean } | null;
  feed: string | null;
}

/** The menu of a page, as the browser would read it, whoever drew it. */
function menuOf(html: string): Menu {
  const nav = html.match(/<nav class="side-nav"([^>]*)>([\s\S]*?)<\/nav>/)!;
  const items = [...nav[2]!.matchAll(/<a class="side-link( active)?" href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: m[2]!,
    label: m[4]!.replace(/<span[\s\S]*<\/span>/, '').trim(),
    active: m[1] === ' active',
    current: /aria-current="page"/.test(m[3]!),
  }));
  const span = nav[2]!.match(/<span id="alert-count"([^>]*)>([^<]*)<\/span>/);
  return {
    items,
    badge: span ? { text: span[2]!, hidden: /\shidden/.test(span[1]!) } : null,
    feed: nav[1]!.match(/data-alert-feed="([^"]*)"/)?.[1] ?? null,
  };
}

async function overdue(n: number) {
  const client = await alertStore(ctx.db, ctx.client);
  for (let i = 0; i < n; i++) await addLead(ctx.db, client, [['c', Date.now() - 3 * 60 * MIN - i * MIN]]);
  assert.equal(hasAlert(client), true);
  assert.equal((await overdueLeads(ctx.db, client)).length, n);
}

test('NPC-05 AC1: o menu traz Contatos, Resultados, Funil e WhatsApp, nessa ordem, com o item da tela marcado', async () => {
  const { items } = menuOf(await whatsapp());
  assert.deepEqual(items.map((i) => i.label), ['Contatos', 'Resultados', 'Funil', 'WhatsApp']);
  assert.deepEqual(items.map((i) => i.href), ['/painel', '/painel/resultados', '/painel/funil', '/painel/whatsapp']);
  assert.deepEqual(items.map((i) => i.active), [false, false, false, true]);
  assert.deepEqual(items.map((i) => i.current), [false, false, false, true]);
});

test('NPC-05 AC2: a loja com alerta vê o número de leads sem resposta em Contatos, escondido quando é zero', async () => {
  await overdue(0);
  assert.deepEqual(menuOf(await whatsapp()).badge, { text: '', hidden: true });
  await overdue(2);
  assert.deepEqual(menuOf(await whatsapp()).badge, { text: '2', hidden: false });
});

test('NPC-05 AC2: a loja sem alerta não tem contador nem endereço do feed no menu', async () => {
  await ctx.db.update(clients).set({ whatsappMode: 'cloud' }).where(eq(clients.id, ctx.client.id));
  try {
    const menu = menuOf(await whatsapp());
    assert.equal(menu.badge, null);
    assert.equal(menu.feed, null);
  } finally {
    await alertStore(ctx.db, ctx.client);
  }
});

test('NPC-05 AC3: o menu do Next tem os mesmos itens, ordem, endereços e item marcado que o panelNav do Fastify', async () => {
  const [client] = await ctx.db.select().from(clients).where(eq(clients.id, ctx.client.id));
  const waiting = hasAlert(client!) ? (await overdueLeads(ctx.db, client!)).length : null;
  assert.ok(waiting && waiting > 0);
  const fromFastify = menuOf(panelNav('whatsapp', waiting).value);
  assert.deepEqual(menuOf(await whatsapp()), fromFastify);
  // The same on a Fastify screen that is still served there, for the item it marks.
  const resultados = await ctx.app.inject({ method: 'GET', url: '/painel/funil', headers: { cookie } });
  assert.deepEqual(menuOf(resultados.body).items.map(({ href, label }) => ({ href, label })), menuOf(await whatsapp()).items.map(({ href, label }) => ({ href, label })));
  assert.deepEqual(menuOf(resultados.body).badge, menuOf(await whatsapp()).badge);
  assert.equal(menuOf(resultados.body).feed, menuOf(await whatsapp()).feed);

  await ctx.db.update(clients).set({ whatsappMode: 'cloud' }).where(eq(clients.id, ctx.client.id));
  try {
    assert.deepEqual(menuOf(await whatsapp()), menuOf(panelNav('whatsapp').value));
  } finally {
    await alertStore(ctx.db, ctx.client);
  }
});

async function openWhatsapp(context: BrowserContext) {
  // Its own session: "Sair" ends the one it uses.
  const sid = (await login(ctx.app, 'loja', 'loja-pass-123')).slice('sid='.length);
  await context.addCookies([{ name: 'sid', value: sid, url: proxy.url }]);
  await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
  await page.goto(`${proxy.url}/painel/whatsapp`);
  return { page, problems };
}

test('NPC-05 AC4: "Trocar senha" abre /senha', async () => {
  const context = await browser.newContext();
  try {
    const { page } = await openWhatsapp(context);
    await page.getByRole('link', { name: 'Trocar senha' }).click();
    await page.waitForURL('**/senha');
    assert.equal(new URL(page.url()).pathname, '/senha');
  } finally {
    await context.close();
  }
});

test('NPC-05 AC5: "Sair" numa tela do Next encerra a sessão e leva a /login', async () => {
  const context = await browser.newContext();
  try {
    const { page } = await openWhatsapp(context);
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForURL('**/login');
    assert.equal(new URL(page.url()).pathname, '/login');
    await page.goto(`${proxy.url}/painel/whatsapp`);
    assert.equal(new URL(page.url()).pathname, '/login', 'a sessão foi encerrada');
  } finally {
    await context.close();
  }
});

test('NPC-07 AC6: o estilo vem só de arquivo do próprio domínio, o do Fastify, e nada é em linha', async () => {
  const html = await whatsapp();
  assert.doesNotMatch(html, /<style\b|\sstyle="/);
  const sheets = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0].match(/href="([^"]*)"/)![1]);
  assert.deepEqual(sheets, [assetUrl('app.css')]);
  const context = await browser.newContext();
  try {
    const sid = await login(ctx.app, 'loja', 'loja-pass-123');
    await context.addCookies([{ name: 'sid', value: sid.slice(4), url: proxy.url }]);
    const page = await context.newPage();
    const origins = new Set<string>();
    page.on('request', (r) => origins.add(new URL(r.url()).origin));
    const problems: string[] = [];
    await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
    page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
    await page.goto(`${proxy.url}/painel/whatsapp`);
    assert.deepEqual([...origins], [proxy.url]);
    assert.equal(await page.locator('.shell').evaluate((el) => getComputedStyle(el).display), 'grid', 'o app.css foi aplicado');
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('NPC-05 AC6: Resultados abre no Next, Funil abre a tela do Fastify e Contatos volta ao Next', async () => {
  const context = await browser.newContext();
  try {
    const { page, problems } = await openWhatsapp(context);
    // A page of Next loads its own files; a screen of Fastify has none of them.
    const fromNext = async () => (await page.locator('script[src^="/_next/"]').count()) > 0;
    const go = async (label: string, path: string) => {
      await page.locator('.side-link', { hasText: label }).click();
      await page.waitForURL((url) => url.pathname === path);
      await page.waitForLoadState('networkidle');
      assert.equal((await page.locator('.side-link.active').textContent())!.replace(/\d+$/, '').trim(), label);
    };
    await go('Resultados', '/painel/resultados');
    assert.equal(await fromNext(), true);
    await go('Contatos', '/painel');
    assert.equal(await fromNext(), true);
    await go('Funil', '/painel/funil');
    assert.equal(await fromNext(), false);
    await go('Contatos', '/painel');
    assert.equal(await fromNext(), true);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});
