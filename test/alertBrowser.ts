import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

/** Enough of the DOM for public/alerts.js: only the elements it looks up exist. */
export class El {
  hidden = true;
  checked = false;
  innerHTML = '';
  textContent = '';
  attrs: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => unknown)[]> = {};
  getAttribute(name: string) {
    return this.attrs[name] ?? null;
  }
  addEventListener(type: string, fn: (e: unknown) => unknown) {
    (this.listeners[type] ??= []).push(fn);
  }
  async fire(type: string) {
    for (const fn of this.listeners[type] ?? []) await fn({ target: this });
    await settle();
  }
  contains() {
    return false;
  }
  querySelector() {
    return null;
  }
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

export interface Item {
  key: string;
  title: string;
  body: string;
}

export function answer(items: Item[], extra: Record<string, unknown> = {}) {
  return { connected: true, count: items.length, blockHtml: `<ul>${items.map((i) => i.body).join()}</ul>`, items, summaryTitle: '{n} leads sem resposta', ...extra };
}

export function item(key: string, name = 'Marina'): Item {
  return { key, title: 'Lead sem resposta', body: `${name} espera há 40 min` };
}

export type Reply = Record<string, unknown> | 'offline' | 'login' | 'error';

function load(): (env: Record<string, unknown>) => { start(): Promise<void>; poll(): Promise<void> } {
  const context: Record<string, unknown> = {};
  context.globalThis = context;
  runInNewContext(readFileSync(new URL('../public/alerts.js', import.meta.url), 'utf8'), context);
  return context.TraceLeadAlerts as ReturnType<typeof load>;
}

/** One open page. `next` is what the server answers to the following polls. */
export function openPage(extra: Record<string, unknown> = {}) {
  const feed = new El();
  feed.attrs['data-alert-feed'] = '/painel/sem-resposta';
  const els: Record<string, El> = {
    '[data-alert-feed]': feed,
    '#alert-count': new El(),
    '#sem-resposta': new El(),
    '#busca': new El(),
  };
  const docEvents = new El();
  const document = {
    visibilityState: 'visible',
    activeElement: null,
    querySelector: (sel: string) => els[sel] ?? null,
    querySelectorAll: (sel: string) => (els[sel] ? [els[sel]] : []),
    getElementById: (id: string) => els[`#${id}`] ?? null,
    addEventListener: (type: string, fn: (e: unknown) => unknown) => docEvents.addEventListener(type, fn),
  };
  const state = {
    next: answer([]) as Reply,
    requests: [] as string[],
    timers: [] as { fn: () => Promise<void>; ms: number }[],
    went: [] as string[],
  };
  const env = {
    document,
    fetch: async (url: string) => {
      state.requests.push(url);
      const reply = state.next;
      if (reply === 'offline') throw new TypeError('sem rede');
      if (reply === 'login') return { ok: true, status: 200, redirected: true, url: 'http://x/login', json: async () => Promise.reject(new SyntaxError('html')) };
      if (reply === 'error') return { ok: false, status: 502, redirected: false, url, json: async () => ({}) };
      return { ok: true, status: 200, redirected: false, url, json: async () => reply };
    },
    setInterval: (fn: () => Promise<void>, ms: number) => state.timers.push({ fn, ms }),
    location: { assign: (url: string) => state.went.push(url) },
    ...extra,
  };
  const alerts = load()(env);
  /** One turn of the 30-second timer. */
  const tick = async () => {
    await state.timers[0]!.fn();
    await settle();
  };
  const start = async () => {
    await alerts.start();
    await settle();
  };
  return { els, state, tick, start, fireDocument: (type: string) => docEvents.fire(type) };
}
