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
  contains = () => false as boolean;
  querySelector = () => null;
}

export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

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

export type Reply = Record<string, unknown> | 'offline' | 'login' | 'unauthorized' | 'error';

function load(): (env: Record<string, unknown>) => { start(): Promise<void>; poll(): Promise<void> } {
  const context: Record<string, unknown> = {};
  context.globalThis = context;
  runInNewContext(readFileSync(new URL('../public/alerts.js', import.meta.url), 'utf8'), context);
  return context.TraceLeadAlerts as ReturnType<typeof load>;
}

/** One open page. `next` is what the server answers to the following polls. */
/** What the tabs of one browser share, plus its permission and its sound policy. */
export function browser(opts: { permission?: 'default' | 'granted' | 'denied'; answerPermission?: 'granted' | 'denied' | 'default'; noNotification?: boolean; soundBlocked?: boolean } = {}) {
  const store = new Map<string, string>();
  const shown: { title: string; options: { body: string; silent: boolean } }[] = [];
  const sounds: number[] = [];
  const asked: number[] = [];
  const sound = { blocked: opts.soundBlocked ?? false, userTouched: false };
  const Notification = {
    permission: opts.permission ?? 'default',
    requestPermission: async () => {
      asked.push(1);
      Notification.permission = opts.answerPermission ?? 'granted';
      return Notification.permission;
    },
  };
  let held = false;
  const marksOutsideLock: string[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  /** One AudioContext per tab; each play of the two-note chime counts once. */
  class AudioContext {
    state = sound.blocked ? 'suspended' : 'running';
    currentTime = 0;
    destination = {};
    private notes = 0;
    async resume() {
      if (!sound.blocked || sound.userTouched) this.state = 'running';
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect() {},
        stop() {},
        start: () => {
          if (this.notes++ % 2 === 0) sounds.push(1);
        },
      };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
  }
  const env = {
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (k === 'tl-avisadas' && !held) marksOutsideLock.push(v);
        store.set(k, v);
      },
    },
    // Like the Web Locks API: one holder at a time, in order of request.
    locks: {
      request: (_name: string, fn: () => unknown) => {
        const run = queue.then(async () => {
          await settle();
          held = true;
          try {
            return fn();
          } finally {
            held = false;
          }
        });
        queue = run.catch(() => {});
        return run;
      },
    },
    Notification: opts.noNotification ? undefined : Notification,
    serviceWorker: { ready: Promise.resolve({ showNotification: async (title: string, options: { body: string; silent: boolean }) => void shown.push({ title, options: { ...options } }) }) },
    AudioContext,
    focus: () => {},
  };
  return { env, store, shown, sounds, asked, sound, marksOutsideLock };
}

const CONTROLS = ['[data-alert-enable]', '[data-alert-sound]', '[data-alert-notify]', '[data-alert-blocked]', '[data-alert-gesture]'];

/** `attrs` are what the server wrote on the menu: they are there before the script runs. */
export function openPage(extra: Record<string, unknown> = {}, attrs: Record<string, string> = {}) {
  const feed = new El();
  feed.attrs = { 'data-alert-feed': '/painel/sem-resposta', ...attrs };
  const els: Record<string, El> = {
    '[data-alert-feed]': feed,
    '#alert-count': new El(),
    '#sem-resposta': new El(),
    '#busca': new El(),
  };
  for (const sel of CONTROLS) els[sel] = new El();
  const prefLabels = [new El(), new El()];
  const docEvents = new El();
  const document = {
    visibilityState: 'visible',
    activeElement: null as unknown,
    querySelector: (sel: string) => els[sel] ?? null,
    querySelectorAll: (sel: string) => (sel === '[data-alert-pref]' ? prefLabels : els[sel] ? [els[sel]] : []),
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
    ...browser().env,
    fetch: async (url: string) => {
      state.requests.push(url);
      const reply = state.next;
      if (reply === 'offline') throw new TypeError('sem rede');
      if (reply === 'login') return { ok: true, status: 200, redirected: true, url: 'http://x/login', json: async () => Promise.reject(new SyntaxError('html')) };
      if (reply === 'unauthorized') return { ok: false, status: 401, redirected: false, url, json: async () => ({}) };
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
    /** The person clicks a control, or ticks one of the switches. */
  const click = (sel: string) => els[sel]!.fire('click');
  const toggle = async (sel: string, on: boolean) => {
    els[sel]!.checked = on;
    await els[sel]!.fire('change');
  };
  const visibility = (v: string) => void (document.visibilityState = v);
  return { document, els, prefLabels, state, tick, start, click, toggle, feed, visibility, fireDocument: (type: string) => docEvents.fire(type) };
}
