/*
 * Unanswered-lead alert of the Next screens, ported from `public/alerts.js`, which the Fastify screens
 * keep using. Both read the same two storage keys, so a browser activated on one side is activated on
 * the other. This part decides; the components draw `AlertState`. The browser APIs come in through
 * `env`, so the tests run it with fakes.
 */
export const FEED_URL = '/painel/sem-resposta';
export const POLL_MS = 30_000;
/** What this browser chose: absent until "Ativar alertas". */
const PREFS_KEY = 'tl-alertas';
/** The waits this browser already announced; old ones are dropped past SEEN_MAX. */
const SEEN_KEY = 'tl-avisadas';
const SEEN_MAX = 500;

export interface Lead {
  contactId: number;
  quem: string;
  /** The number, formatted; `quem` too when the contact has no name. */
  telefone: string;
  /** The chat on WhatsApp Web. */
  whatsapp: string;
  espera: string;
  ate: number;
}

export interface Feed {
  connected: boolean;
  count: number;
  leads: Lead[];
  items: { key: string; title: string; body: string }[];
  summaryTitle: string;
}

export interface Prefs {
  sound: boolean;
  notify: boolean;
}

export interface AlertState {
  /** False until the browser's choices were read: the server does not know them, so no control shows. */
  ready: boolean;
  count: number;
  connected: boolean;
  leads: Lead[];
  prefs: Prefs | null;
  /** Notification is wanted and the browser does not allow it. */
  notifyBlocked: boolean;
  /** Sound is wanted and waits for a tap on the page. */
  soundBlocked: boolean;
  /** Contacts whose dismissal is on its way. */
  dismissing: number[];
  /** The contact whose dismissal was not saved. */
  failed: number | null;
}

export function initialState(leads: Lead[] = []): AlertState {
  return { ready: false, count: leads.length, connected: true, leads, prefs: null, notifyBlocked: false, soundBlocked: false, dismissing: [], failed: null };
}

interface NotificationOptionsLike {
  body: string;
  tag: string;
  silent: boolean;
}

interface FetchReply {
  ok: boolean;
  status: number;
  redirected: boolean;
  url: string;
  json(): Promise<unknown>;
}

export interface AlertEnv {
  fetch(url: string, init: Record<string, unknown>): Promise<FetchReply>;
  setInterval(fn: () => unknown, ms: number): unknown;
  clearInterval?(timer: unknown): void;
  document: {
    visibilityState: string;
    addEventListener(type: string, fn: () => unknown): void;
    removeEventListener?(type: string, fn: () => unknown): void;
  };
  location: { assign(url: string): void };
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  locks?: { request(name: string, fn: () => unknown): Promise<unknown> };
  Notification?: {
    permission: string;
    requestPermission(): unknown;
    new (title: string, options: NotificationOptionsLike): { onclick?: unknown };
  };
  serviceWorker?: { ready: Promise<{ showNotification(title: string, options: NotificationOptionsLike): Promise<unknown> }> };
  AudioContext?: new () => any;
  focus(): void;
  onChange(state: AlertState): void;
}

export function createAlerts(env: AlertEnv, start0: AlertState = initialState()) {
  let state = start0;
  const set = (change: Partial<AlertState>) => {
    state = { ...state, ...change };
    env.onChange(state);
  };

  function read<T>(key: string): T | null {
    try {
      return JSON.parse(env.storage.getItem(key)!) as T | null;
    } catch {
      return null;
    }
  }

  function write(key: string, value: unknown): void {
    try {
      env.storage.setItem(key, JSON.stringify(value));
    } catch {
      // A browser that refuses storage keeps working, without remembering.
    }
  }

  const prefs = () => read<Prefs>(PREFS_KEY);
  const permission = () => (env.Notification ? env.Notification.permission : 'denied');

  let audio: any = null;
  function audioContext() {
    if (!audio && env.AudioContext) audio = new env.AudioContext();
    return audio;
  }

  function showSoundBlocked(): void {
    const chosen = prefs();
    let blocked = false;
    if (chosen?.sound) {
      const ctx = audioContext();
      blocked = !!ctx && ctx.state !== 'running';
    }
    set({ soundBlocked: blocked });
  }

  /** Browsers only let a page play after a tap or a key on it. */
  function unlockSound(): Promise<void> {
    const ctx = audioContext();
    if (!ctx || ctx.state === 'running') return Promise.resolve(showSoundBlocked());
    return Promise.resolve(ctx.resume()).then(showSoundBlocked, showSoundBlocked);
  }

  /** Two short notes, synthesised: no audio file to load. */
  function beep(): boolean {
    const ctx = audioContext();
    if (!ctx || ctx.state !== 'running') return false;
    [880, 1175].forEach((hz, i) => {
      const tone = ctx.createOscillator();
      const volume = ctx.createGain();
      const at = ctx.currentTime + i * 0.18;
      tone.frequency.value = hz;
      volume.gain.setValueAtTime(0.25, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      tone.connect(volume);
      volume.connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.17);
    });
    return true;
  }

  function notify(title: string, options: NotificationOptionsLike): Promise<unknown> {
    // Through the service worker the click is handled by sw.js, and Android accepts it too.
    if (env.serviceWorker) return env.serviceWorker.ready.then((registration) => registration.showNotification(title, options));
    const shown = new env.Notification!(title, options);
    shown.onclick = () => {
      env.focus();
      env.location.assign('/painel');
    };
    return Promise.resolve();
  }

  /** One sound and one notification for all the waits this browser has not announced yet. */
  async function alertOnce(data: Feed): Promise<void> {
    const chosen = prefs();
    // While WhatsApp is off the store's replies don't arrive: stay quiet, and announce after it is back.
    if (!chosen || !data.connected) return;
    const claim = () => {
      const seen = read<string[]>(SEEN_KEY) ?? [];
      const fresh = data.items.filter((i) => !seen.includes(i.key));
      if (fresh.length) write(SEEN_KEY, seen.concat(fresh.map((i) => i.key)).slice(-SEEN_MAX));
      return fresh;
    };
    // Several tabs poll at once: the lock makes "read, mark" one step, so only one of them announces.
    const fresh = (await (env.locks ? env.locks.request(PREFS_KEY, claim) : claim())) as Feed['items'];
    if (!fresh.length) return;
    const played = chosen.sound && beep();
    if (chosen.sound && !played) showSoundBlocked();
    if (!chosen.notify || permission() !== 'granted') return;
    const one = fresh.length === 1;
    await notify(one ? fresh[0]!.title : data.summaryTitle.replace('{n}', String(fresh.length)), {
      body: one ? fresh[0]!.body : '',
      tag: `tl-alerta-${fresh[0]!.key}`,
      // Quiet when our sound played or the person turned sound off; otherwise Windows plays its own.
      silent: played || !chosen.sound,
    });
  }

  function showControls(): void {
    const chosen = prefs();
    set({ ready: true, prefs: chosen, notifyBlocked: !!(chosen?.notify && permission() !== 'granted') });
    showSoundBlocked();
  }

  async function askPermission(): Promise<void> {
    if (!env.Notification || env.Notification.permission !== 'default') return;
    try {
      await env.Notification.requestPermission();
    } catch {
      /* the browser keeps its answer */
    }
  }

  function activate(): Promise<void> {
    write(PREFS_KEY, { sound: true, notify: true });
    // Inside the click, before anything asynchronous: this is the gesture that frees the sound.
    const unlocked = unlockSound().then(beep);
    return askPermission()
      .then(() => unlocked)
      .then(showControls)
      .then(poll);
  }

  function choose(name: keyof Prefs, on: boolean): Promise<void> {
    const chosen = prefs();
    if (!chosen) return Promise.resolve();
    chosen[name] = on;
    write(PREFS_KEY, chosen);
    const next = name === 'sound' && on ? unlockSound() : name === 'notify' && on ? askPermission() : Promise.resolve();
    // The box answers the tap at once; the permission question may take a while.
    showControls();
    return next.then(showControls);
  }

  /** An answer asked before a newer one must not bring back what the newer one took away. */
  let asked = 0;

  function apply(data: Feed): Promise<void> {
    set({ count: data.count, connected: data.connected, leads: data.leads, failed: null });
    return alertOnce(data);
  }

  /** True when the session is gone: an expired one is redirected to the login page. */
  function gone(res: FetchReply): boolean {
    if (res.status !== 401 && !(res.redirected && res.url.includes('/login'))) return false;
    env.location.assign('/login');
    return true;
  }

  async function poll(): Promise<void> {
    const mine = ++asked;
    try {
      const res = await env.fetch(FEED_URL, { credentials: 'same-origin', headers: { accept: 'application/json' } });
      if (gone(res) || !res.ok) return;
      const data = (await res.json()) as Feed;
      if (mine === asked) await apply(data);
    } catch {
      // Offline or a broken answer: what is on screen stays, and the next cycle tries again.
    }
  }

  /** "Não precisa responder": the lead leaves only after the server said so. */
  async function dismiss(contactId: number, ate: number): Promise<void> {
    set({ dismissing: [...state.dismissing, contactId], failed: null });
    try {
      const res = await env.fetch(`${FEED_URL}/${contactId}/dispensar`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ ate }),
      });
      if (gone(res)) return;
      if (!res.ok) return set({ failed: contactId });
      const data = (await res.json()) as Feed;
      asked++;
      await apply(data);
    } catch {
      set({ failed: contactId });
    } finally {
      set({ dismissing: state.dismissing.filter((id) => id !== contactId) });
    }
  }

  const gesture = () => (prefs()?.sound ? unlockSound() : undefined);
  /** A hidden tab has its timers slowed down: ask again as soon as it is seen. */
  const visibility = () => (env.document.visibilityState === 'visible' ? poll() : undefined);
  let timer: unknown;

  function start(): Promise<void> {
    env.document.addEventListener('pointerdown', gesture);
    env.document.addEventListener('keydown', gesture);
    env.document.addEventListener('visibilitychange', visibility);
    showControls();
    timer = env.setInterval(poll, POLL_MS);
    return poll();
  }

  function stop(): void {
    env.clearInterval?.(timer);
    env.document.removeEventListener?.('pointerdown', gesture);
    env.document.removeEventListener?.('keydown', gesture);
    env.document.removeEventListener?.('visibilitychange', visibility);
  }

  return { start, stop, poll, activate, choose, dismiss };
}
