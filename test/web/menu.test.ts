import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { eq } from 'drizzle-orm';
import { clients, conversationMessages } from '../../src/db/schema.js';
import { openContentStore } from '../../src/services/conversations/contentStore.js';
import { assetUrl } from '../../src/routes/static.js';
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

const SCREENS = [
  ['/painel', 'Contatos'],
  ['/painel/resultados', 'Resultados'],
  ['/painel/funil', 'Funil'],
  ['/painel/whatsapp', 'WhatsApp'],
] as const;

/** The menu every screen has to draw, with `label` marked: what the Fastify menu drew before it was removed. */
function expectedMenu(label: string, waiting: number | null): Menu {
  return {
    items: SCREENS.map(([href, name]) => ({ href, label: name, active: name === label, current: name === label })),
    badge: waiting === null ? null : { text: waiting ? String(waiting) : '', hidden: !waiting },
    feed: waiting === null ? null : '/painel/sem-resposta',
  };
}

/** The HTML a person gets of one screen, without the scripts. */
async function screenOf(path: string, as = cookie) {
  const res = await fetch(`${next.url}${path}`, { redirect: 'manual', headers: { cookie: as } });
  assert.equal(res.status, 200, path);
  return (await res.text()).replace(/<script\b[\s\S]*?<\/script>/g, '');
}

test('NPC-05 AC3: o menu do Next tem nas quatro telas os itens, a ordem, os endereços e o item marcado do menu de antes', async () => {
  await ctx.db.update(clients).set({ whatsappMode: 'cloud' }).where(eq(clients.id, ctx.client.id));
  try {
    for (const [path, label] of SCREENS) assert.deepEqual(menuOf(await screenOf(path)), expectedMenu(label, null), path);
  } finally {
    await alertStore(ctx.db, ctx.client);
  }
});

test('ALRT C13 e NPS-06 AC6: o item Contatos mostra a quantidade em todas as páginas do painel, com o item da tela marcado', async () => {
  const [client] = await ctx.db.select().from(clients).where(eq(clients.id, ctx.client.id));
  const waiting = hasAlert(client!) ? (await overdueLeads(ctx.db, client!)).length : null;
  assert.equal(waiting, 2);
  for (const [path, label] of SCREENS) {
    const html = await screenOf(path);
    assert.deepEqual(menuOf(html), expectedMenu(label, waiting), path);
    // ALRT C31: the note that asks for a tap is on every screen too.
    assert.match(html, /data-alert-gesture=""/, path);
  }
});

const STALE = 'WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.';

test('ALRT C10 e C12: loja sem o alerta não tem bloco, contador nem controles nas quatro telas, e inativa não as abre', async () => {
  try {
    for (const off of [{ conversationMode: 'off' as const }, { whatsappMode: 'cloud' as const }]) {
      await alertStore(ctx.db, ctx.client, off);
      for (const [path] of SCREENS) {
        const html = await screenOf(path);
        for (const mark of ['id="sem-resposta"', 'id="alert-count"', 'data-alert-feed', 'data-alert-controls', STALE]) {
          assert.ok(!html.includes(mark), `${JSON.stringify(off)} ${path} ${mark}`);
        }
      }
    }
    await alertStore(ctx.db, ctx.client, { active: false });
    for (const [path] of SCREENS) {
      const res = await fetch(`${next.url}${path}`, { redirect: 'manual', headers: { cookie } });
      assert.ok([303, 307].includes(res.status), `${path} ${res.status}`);
      assert.equal(res.headers.get('location'), '/login', path);
    }
  } finally {
    await alertStore(ctx.db, ctx.client, { active: true });
  }
});

test('ALRT C19 e ARQ-01 AC10: as quatro telas não trazem texto nem áudio de conversa', async () => {
  const client = await alertStore(ctx.db, ctx.client, { conversationMode: 'content' });
  const lead = await addLead(ctx.db, client, [['c', Date.now() - 60 * MIN]]);
  await ctx.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.conversationId, lead.conversationId));
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-menu-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const [message] = await ctx.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  store.putText(client.id, message!.id, 'SEGREDO-DA-CONVERSA');
  try {
    for (const [path] of SCREENS) {
      const res = await fetch(`${next.url}${path}`, { headers: { cookie } });
      assert.equal(res.status, 200, path);
      assert.doesNotMatch(await res.text(), /SEGREDO-DA-CONVERSA|<audio/, path);
    }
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
    await page.locator('.store-menu summary').click();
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
    await page.locator('.store-menu summary').click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForURL('**/login');
    assert.equal(new URL(page.url()).pathname, '/login');
    await page.goto(`${proxy.url}/painel/whatsapp`);
    assert.equal(new URL(page.url()).pathname, '/login', 'a sessão foi encerrada');
  } finally {
    await context.close();
  }
});

test('a header traz a loja com o menu, a data e a conexão nas quatro telas, e o menu fecha com Esc e com clique fora', async () => {
  const context = await browser.newContext();
  try {
    const { page, problems } = await openWhatsapp(context);
    const option = page.getByRole('link', { name: 'Trocar senha' });
    for (const [path] of SCREENS) {
      await page.goto(`${proxy.url}${path}`);
      assert.equal(await page.locator('header .store-name').textContent(), ctx.client.name, path);
      assert.match((await page.locator('.topbar-date').textContent())!, /^\d{2}\/\d{2}\/\d{4}$/, path);
      // No worker runs here, so the chip says it could not ask.
      await page.locator('header .chip', { hasText: 'Não foi possível consultar o WhatsApp' }).waitFor();
      assert.equal(await option.isVisible(), false, path);
    }
    await page.locator('.store-menu summary').click();
    await option.waitFor();
    await page.keyboard.press('Escape');
    await option.waitFor({ state: 'hidden' });
    await page.locator('.store-menu summary').click();
    await page.locator('h1').click();
    await option.waitFor({ state: 'hidden' });
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('NPC-07 AC6: o estilo vem só de arquivos do próprio domínio, o do Fastify e o do Tailwind, e nada é em linha', async () => {
  const html = await whatsapp();
  assert.doesNotMatch(html, /<style\b|\sstyle="/);
  const sheets = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0].match(/href="([^"]*)"/)![1]);
  // Fastify's sheet and the one Next builds for Tailwind, both of this domain.
  assert.equal(sheets.length, 2, sheets.join());
  assert.ok(sheets.includes(assetUrl('app.css')), sheets.join());
  assert.ok(sheets.some((href) => /^\/_next\/static\/[^"]+\.css$/.test(href!)), sheets.join());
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

test('NPC-05 AC6: Resultados e Funil abrem no Next e Contatos volta ao Next', async () => {
  const context = await browser.newContext();
  try {
    const { page, problems } = await openWhatsapp(context);
    // A page of Next loads its own files.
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
    assert.equal(await fromNext(), true);
    await go('Contatos', '/painel');
    assert.equal(await fromNext(), true);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});
