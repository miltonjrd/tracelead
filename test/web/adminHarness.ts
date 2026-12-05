// The admin screens of Next in a real browser, behind the proxy that stands for Caddy, with the worker's
// internal api. The skeleton, the retry and "no reload" are read from the page itself.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright';
import { eq } from 'drizzle-orm';
import { users } from '../../src/db/schema.js';
import { startInternalApi } from '../../src/internalApi.js';
import type { FetchLike } from '../../src/jobs/googleAds.js';
import { createSession } from '../../src/services/auth.js';
import { openContentStore } from '../../src/services/conversations/contentStore.js';
import { listen, seed, startNext, startProxy } from './harness.js';

const TOKEN = 'token-das-telas';

export async function startAdmin() {
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-telas-'));
  const content = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  // Fastify serves the audio, so it opens the same content store as the worker.
  const ctx = await seed({ contentStore: content });
  /** What stands for Google's api behind the worker: by default no call goes out. */
  const google: { fetch: FetchLike } = { fetch: async () => Promise.reject(new Error('sem rede nos testes')) };
  const startApi = async (port: number) =>
    (await startInternalApi({ token: TOKEN, port, host: '127.0.0.1', db: ctx.db, sessions: ctx.sessions, contentStore: content, config: ctx.config, fetchImpl: (url, init) => google.fetch(url, init) }))!;
  let api = await startApi(0);
  const apiPort = (api.server.address() as { port: number }).port;
  const next = await startNext({ DATABASE_PATH: ctx.path, INTERNAL_API_TOKEN: TOKEN, INTERNAL_API_URL: `http://127.0.0.1:${apiPort}`, BASE_URL: 'http://loja.exemplo' });
  const fastify = await listen(ctx.app);
  const proxy = await startProxy({ next: next.url, fastify });
  const browser: Browser = await chromium.launch();
  const adminId = (await ctx.db.select().from(users).where(eq(users.username, 'admin')))[0]!.id;
  let bctx: BrowserContext | undefined;

  return {
    ...ctx,
    content,
    google,
    next,
    proxy,
    fastify,
    adminId,
    async stopWorker() {
      await api.close();
    },
    async startWorker() {
      api = await startApi(apiPort);
    },
    /** A new browser window signed in as the admin. */
    async window(viewport = { width: 1280, height: 800 }) {
      await bctx?.close();
      bctx = await browser.newContext({ viewport });
      const sid = await createSession(ctx.db, adminId);
      await bctx.addCookies([{ name: 'sid', value: sid, url: proxy.url }]);
      const page = await bctx.newPage();
      page.setDefaultTimeout(10_000);
      return { page, bctx };
    },
    async stop() {
      await browser.close();
      await proxy.stop();
      await next.stop();
      await api.close().catch(() => {});
      await ctx.app.close();
      ctx.db.$client.close();
      content.close();
    },
  };
}

export type Admin = Awaited<ReturnType<typeof startAdmin>>;

/** Opens an address with a full load and marks the page, so that a later reload can be told. */
export async function open(admin: Admin, page: Page, path: string) {
  await page.goto(`${admin.proxy.url}${path}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate('window.__semRecarga = true');
}

export const inPlace = async (page: Page) => assert.equal(await page.evaluate('window.__semRecarga'), true, 'a página recarregou');

export const address = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

/** Changes the address and tells the app, as back and forward do. */
export const visit = (page: Page, path: string) => page.evaluate(`history.pushState(null, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`);

/** Waits until `read` gives the expected value. The CSP of the page forbids waiting with a string. */
export async function until<T>(read: () => T | Promise<T>, expected: T) {
  for (let i = 0; ; i++) {
    const got = await read();
    if (i >= 200 || JSON.stringify(got) === JSON.stringify(expected)) return assert.deepEqual(got, expected);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** The requests that match wait here until `release`; `seen` are their paths. */
export async function hold(page: Page, pattern: string | RegExp) {
  const seen: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await page.route(pattern, async (route) => {
    const url = new URL(route.request().url());
    seen.push(`${url.pathname}${url.search}`);
    await gate;
    await route.continue().catch(() => {});
  });
  return {
    seen,
    release: async () => {
      release();
      await page.unroute(pattern);
    },
  };
}

/**
 * Two writes that match are done by the server in the order they were sent and answered in the opposite
 * one: the answer that arrives last is the one that knows less. Call what it returns after both clicks.
 */
export async function crossed(page: Page, pattern: string) {
  const writes: Route[] = [];
  await page.route(pattern, (route) => (route.request().method() === 'POST' ? void writes.push(route) : route.continue()));
  return async () => {
    await until(() => writes.length, 2);
    const [older, newer] = [await writes[0]!.fetch(), await writes[1]!.fetch()];
    const answered = page.waitForResponse((r) => r.request() === writes[1]!.request());
    await writes[1]!.fulfill({ response: newer });
    await answered;
    await writes[0]!.fulfill({ response: older });
    await page.unroute(pattern);
    await page.waitForLoadState('networkidle');
    // What an answer starts, such as a new reading, has the time to arrive and be drawn.
    await page.waitForTimeout(700);
  };
}
