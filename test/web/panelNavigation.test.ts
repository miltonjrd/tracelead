// Moving between the store screens in a real browser, behind the proxy that stands for Caddy.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { createStage, setContactStage } from '../../src/services/funnel.js';
import { addContact } from '../resultsSeed.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { localDate } from '../../src/lib/time.js';
import { login } from '../helpers.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
let stage: number;
let today: string;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
  today = localDate(Date.now(), ctx.client.timezone);
  stage = (await createStage(ctx.db, ctx.client.id, 'Visita')).id;
  await setContactStage(ctx.db, ctx.client.id, await addContact(ctx.db, ctx.client, today, { name: 'Ana Etapa' }), stage);
  await addContact(ctx.db, ctx.client, today, { name: 'Bruno Solto' });
});
after(async () => {
  await browser.close();
  await proxy.stop();
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

async function open(path: string) {
  const context = await browser.newContext();
  const sid = (await login(ctx.app, 'loja', 'loja-pass-123')).slice('sid='.length);
  await context.addCookies([{ name: 'sid', value: sid, url: proxy.url }]);
  await context.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const problems: string[] = [];
  page.on('console', (m) => void (m.type() === 'error' && problems.push(m.text())));
  page.on('pageerror', (e) => void problems.push(e.message));
  await page.goto(`${proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate('window.__semRecarga = true');
  return { context, page, problems };
}

const address = (page: Page) => page.url().slice(proxy.url.length);
const sameDocument = (page: Page) => page.evaluate('window.__semRecarga === true');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name }).waitFor();
const menu = async (page: Page, label: string) => {
  await page.locator('.side-link', { hasText: label }).click();
  await heading(page, label === 'Contatos' ? 'Loja Teste' : label);
};
/** The names on the list once it is drawn, after any reading still on its way. */
const names = async (page: Page) => {
  await page.waitForTimeout(500);
  await page.locator('#painel-lista').waitFor();
  const text = await page.locator('#painel-lista').innerText();
  return ['Ana Etapa', 'Bruno Solto', 'Carla Nova'].filter((n) => text.includes(n));
};

test('o menu troca de tela sem recarregar, com o item marcado, o estilo e a CSP', async () => {
  const { context, page, problems } = await open('/painel');
  try {
    for (const [label, path] of [['Resultados', '/painel/resultados'], ['Funil', '/painel/funil'], ['WhatsApp', '/painel/whatsapp'], ['Contatos', '/painel']] as const) {
      await menu(page, label);
      assert.equal(new URL(page.url()).pathname, path);
      assert.equal((await page.locator('.side-link.active').innerText()).replace(/\d+$/, '').trim(), label);
      assert.equal(await sameDocument(page), true, label);
      assert.equal(await page.locator('.shell').evaluate((el) => getComputedStyle(el).display), 'grid', label);
    }
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('a contagem de uma etapa no Funil abre Contatos filtrado sem recarregar', async () => {
  const { context, page } = await open('/painel/funil');
  try {
    await page.locator('.stage-count', { hasText: '1 contato' }).click();
    await heading(page, 'Loja Teste');
    assert.equal(address(page), `/painel?etapa=${stage}`);
    assert.deepEqual(await names(page), ['Ana Etapa']);
    assert.equal(await sameDocument(page), true);
  } finally {
    await context.close();
  }
});

test('o menu volta aos filtros e ao período lembrados', async () => {
  const { context, page } = await open('/painel');
  try {
    await page.locator('#filtro-etapa').selectOption(String(stage));
    await page.waitForURL((u) => u.searchParams.get('etapa') === String(stage));
    await menu(page, 'Resultados');
    await page.getByRole('link', { name: '30 dias' }).click();
    await page.waitForURL('**atalho=30*');
    await menu(page, 'Contatos');
    assert.deepEqual(await names(page), ['Ana Etapa']);
    assert.match(address(page), new RegExp(`etapa=${stage}`));
    assert.equal(await page.locator('#filtro-etapa').inputValue(), String(stage));
    await menu(page, 'Resultados');
    await page.waitForURL('**atalho=30*');
    assert.equal((await page.locator('.segmented a.active').innerText()).trim(), '30 dias');
    assert.equal(await sameDocument(page), true);
  } finally {
    await context.close();
  }
});

test('voltar e avançar mostram a lista do endereço, com os dados de agora', async () => {
  const { context, page } = await open('/painel?q=');
  try {
    await page.locator('#filtro-etapa').selectOption(String(stage));
    await page.waitForURL((u) => u.searchParams.get('etapa') === String(stage));
    assert.deepEqual(await names(page), ['Ana Etapa']);
    await menu(page, 'Funil');
    await setContactStage(ctx.db, ctx.client.id, await addContact(ctx.db, ctx.client, today, { name: 'Carla Nova' }), stage);
    await page.goBack();
    await heading(page, 'Loja Teste');
    assert.match(address(page), new RegExp(`^/painel\\?.*etapa=${stage}`));
    assert.deepEqual(await names(page), ['Ana Etapa', 'Carla Nova']);
    assert.equal(await page.locator('#filtro-etapa').inputValue(), String(stage));
    await page.goBack();
    await page.waitForURL((u) => u.search === '?q=');
    assert.deepEqual(await names(page), ['Ana Etapa', 'Bruno Solto', 'Carla Nova']);
    await page.goForward();
    await page.goForward();
    await heading(page, 'Funil');
    await page.locator('.stage-count', { hasText: '2 contatos' }).waitFor();
    assert.equal(await sameDocument(page), true);
  } finally {
    await context.close();
  }
});

test('voltar a Resultados mostra o período do endereço', async () => {
  const { context, page } = await open('/painel/resultados?atalho=7');
  try {
    await page.getByRole('link', { name: '90 dias' }).click();
    await page.waitForURL('**atalho=90');
    await menu(page, 'Funil');
    await page.goBack();
    await heading(page, 'Resultados');
    await page.waitForLoadState('networkidle');
    await page.locator('.segmented a.active', { hasText: /^90 dias$/ }).waitFor();
    await page.goBack();
    await page.waitForURL('**atalho=7');
    await page.waitForLoadState('networkidle');
    await page.locator('.segmented a.active', { hasText: /^7 dias$/ }).waitFor();
    assert.equal(await sameDocument(page), true);
  } finally {
    await context.close();
  }
});

test('o contador de sem resposta continua no menu entre as telas', async () => {
  const client = await alertStore(ctx.db, ctx.client);
  await addLead(ctx.db, client, [['c', Date.now() - 3 * 60 * MIN]]);
  const { context, page } = await open('/painel');
  try {
    for (const label of ['Funil', 'Resultados', 'Contatos']) {
      await menu(page, label);
      assert.equal(await page.locator('#alert-count').innerText(), '1', label);
    }
    assert.equal(await sameDocument(page), true);
  } finally {
    await context.close();
  }
});

test('o item do menu da própria tela a lê de novo', async () => {
  const { context, page } = await open('/painel?q=');
  try {
    await page.locator('#filtro-etapa').selectOption(String(stage));
    await page.waitForURL((u) => u.searchParams.get('etapa') === String(stage));
    await context.clearCookies({ name: /filtro/ });
    await page.locator('.side-link', { hasText: 'Contatos' }).click();
    await page.waitForURL((u) => u.search === '');
    await page.getByText('Bruno Solto').first().waitFor();
    assert.equal(await page.locator('#filtro-etapa').inputValue(), '');
  } finally {
    await context.close();
  }
});
