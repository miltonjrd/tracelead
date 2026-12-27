// The alert core of the Next screens (web/lib/alerts/alerts.ts), run with a fake browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { AlertControls } from '../web/lib/alerts/alerts-block.js';
import { overdueLeads } from '../src/services/waits.js';
import { alertFeed } from '../src/services/alertFeed.js';
import { createAlerts, initialState, type AlertEnv, type AlertState } from '../web/lib/alerts/alerts.js';
import { browser, settle } from './alertBrowser.js';
import { addLead, addMessage, alertStore } from './alertSeed.js';
import { newClient, newDb, NOW } from './resultsSeed.js';

// React belongs to the Next package: the same copy the components under test load.
const web = createRequire(new URL('../web/package.json', import.meta.url));
const { createElement } = web('react') as typeof import('react');
const { renderToStaticMarkup } = web('react-dom/server') as typeof import('react-dom/server');

const MIN = 60_000;
const item = (key: string, name = 'Marina') => ({ key, title: 'Lead sem resposta', body: `${name} espera há 40 min` });
const answer = (items: ReturnType<typeof item>[], extra: Record<string, unknown> = {}) => ({
  connected: true,
  count: items.length,
  leads: items.map((i) => ({ contactId: Number(i.key.split(':')[0]), quem: i.body.split(' espera')[0], telefone: '(11) 99999-0000', whatsapp: 'https://web.whatsapp.com/send?phone=5511999990000', espera: '40 min', ate: 1 })),
  items,
  summaryTitle: '{n} leads sem resposta',
  ...extra,
});

type Reply = Record<string, unknown> | 'offline' | 'login' | 'unauthorized' | 'error';

/** One open Next page over a fake browser. `state.next` is what the server answers next. */
function openNext(b = browser(), extra: Record<string, unknown> = {}) {
  const state = {
    next: answer([]) as Reply,
    requests: [] as { url: string; method: string; body?: string; headers: Record<string, string> }[],
    timers: [] as { fn: () => unknown; ms: number }[],
    went: [] as string[],
  };
  const listeners: Record<string, (() => unknown)[]> = {};
  const document = { visibilityState: 'visible', addEventListener: (type: string, fn: () => unknown) => void (listeners[type] ??= []).push(fn) };
  let seen: AlertState = initialState();
  const env = {
    ...b.env,
    document,
    fetch: async (url: string, init: { method?: string; body?: string; headers: Record<string, string> }) => {
      state.requests.push({ url, method: init.method ?? 'GET', body: init.body, headers: init.headers });
      const reply = state.next;
      if (reply === 'offline') throw new TypeError('sem rede');
      if (reply === 'login') return { ok: true, status: 200, redirected: true, url: 'http://x/login', json: async () => Promise.reject(new SyntaxError('html')) };
      if (reply === 'unauthorized') return { ok: false, status: 401, redirected: false, url, json: async () => ({}) };
      if (reply === 'error') return { ok: false, status: 502, redirected: false, url, json: async () => ({}) };
      return { ok: true, status: 200, redirected: false, url, json: async () => reply };
    },
    setInterval: (fn: () => unknown, ms: number) => state.timers.push({ fn, ms }),
    location: { assign: (url: string) => state.went.push(url) },
    onChange: (s: AlertState) => (seen = s),
    ...extra,
  } as unknown as AlertEnv;
  const alerts = createAlerts(env);
  const done = async (work: unknown) => {
    await work;
    await settle();
  };
  return {
    state,
    document,
    view: () => seen,
    start: () => done(alerts.start()),
    tick: () => done(state.timers[0]!.fn()),
    activate: () => done(alerts.activate()),
    choose: (name: 'sound' | 'notify', on: boolean) => done(alerts.choose(name, on)),
    dismiss: (id: number, ate: number) => done(alerts.dismiss(id, ate)),
    fire: async (type: string) => done(Promise.all((listeners[type] ?? []).map((fn) => fn()))),
    arrive: async (items: ReturnType<typeof item>[], more: Record<string, unknown> = {}) => {
      state.next = answer(items, more);
      await done(state.timers[0]!.fn());
    },
  };
}

async function activated(opts: Parameters<typeof browser>[0] = {}) {
  const b = browser(opts);
  const page = openNext(b);
  await page.start();
  await page.activate();
  b.sounds.length = 0;
  return { b, page };
}

test('NPC-06 AC1: consulta /painel/sem-resposta a cada 30 s e mantém contador e leads no estado devolvido', async () => {
  const page = openNext();
  page.state.next = answer([item('1:10', 'Ana')]);
  await page.start();
  assert.deepEqual(page.state.timers.map((t) => t.ms), [30_000]);
  assert.deepEqual([page.view().count, page.view().leads.map((l) => l.quem)], [1, ['Ana']]);
  await page.arrive([item('1:10', 'Ana'), item('2:20', 'Bia')]);
  assert.deepEqual([page.view().count, page.view().leads.map((l) => l.quem)], [2, ['Ana', 'Bia']]);
  await page.arrive([]);
  assert.deepEqual([page.view().count, page.view().leads], [0, []]);
  assert.deepEqual(page.state.requests.map((r) => r.url), Array(3).fill('/painel/sem-resposta'));
  page.document.visibilityState = 'hidden';
  await page.fire('visibilitychange');
  assert.equal(page.state.requests.length, 3);
  page.document.visibilityState = 'visible';
  await page.fire('visibilitychange');
  assert.equal(page.state.requests.length, 4);
});

test('NPC-06 AC10: consulta que falha mantém contador e leads, e a seguinte tenta de novo', async () => {
  const page = openNext();
  page.state.next = answer([item('1:10', 'Ana')]);
  await page.start();
  const before = page.view();
  for (const failure of ['offline', 'error'] as const) {
    page.state.next = failure;
    await page.tick();
    assert.deepEqual([page.view().count, page.view().leads], [before.count, before.leads], failure);
  }
  assert.deepEqual(page.state.went, []);
  await page.arrive([]);
  assert.equal(page.view().count, 0);
});

test('NPC-EDGE 2: consulta de alertas com a sessão expirada leva a /login', async () => {
  for (const reply of ['login', 'unauthorized'] as const) {
    const page = openNext();
    page.state.next = reply;
    await page.start();
    assert.deepEqual(page.state.went, ['/login'], reply);
  }
});

test('NPC-06 AC2: dispensar envia o "ate" do lead, pede JSON e passa a mostrar o feed devolvido; falha mantém o lead', async () => {
  const page = openNext();
  page.state.next = answer([item('1:10', 'Ana'), item('2:20', 'Bia')]);
  await page.start();
  for (const failure of ['offline', 'error'] as const) {
    page.state.next = failure;
    await page.dismiss(1, 555);
    assert.deepEqual([page.view().count, page.view().failed, page.view().dismissing], [2, 1, []], failure);
  }
  page.state.next = answer([item('2:20', 'Bia')]);
  await page.dismiss(1, 555);
  const sent = page.state.requests.at(-1)!;
  assert.deepEqual([sent.url, sent.method, sent.headers.accept, JSON.parse(sent.body!)], ['/painel/sem-resposta/1/dispensar', 'POST', 'application/json', { ate: 555 }]);
  assert.deepEqual([page.view().count, page.view().leads.map((l) => l.quem), page.view().failed], [1, ['Bia'], null]);
});

test('NPC-06 AC5: sem ativação nada toca nem notifica; ativar pede a permissão, liga som e notificação e toca uma vez', async () => {
  const b = browser();
  const page = openNext(b);
  page.state.next = answer([item('1:10')]);
  await page.start();
  await page.arrive([item('1:10'), item('2:20')]);
  assert.deepEqual([page.view().ready, page.view().prefs], [true, null]);
  assert.deepEqual([b.sounds.length, b.shown.length, b.asked.length], [0, 0, 0]);
  page.state.next = answer([]);
  await page.activate();
  assert.deepEqual([b.asked.length, b.sounds.length], [1, 1]);
  assert.deepEqual(page.view().prefs, { sound: true, notify: true });
  assert.equal(page.view().notifyBlocked, false);
});

test('NPC-06 AC5: permissão negada ou ausente mantém o som e marca as notificações como bloqueadas', async () => {
  for (const opts of [{ answerPermission: 'denied' as const }, { noNotification: true }]) {
    const { b, page } = await activated(opts);
    assert.equal(page.view().notifyBlocked, true, JSON.stringify(opts));
    assert.equal(page.view().prefs!.sound, true);
    await page.arrive([item('1:10')]);
    assert.deepEqual([b.sounds.length, b.shown.length], [1, 0], JSON.stringify(opts));
  }
});

test('NPC-06 AC3: com o som ativado cada espera toca uma vez, também depois de recarregar e com a página escondida', async () => {
  const { b, page } = await activated();
  await page.arrive([item('1:10')]);
  await page.arrive([item('1:10')]);
  await page.arrive([]);
  await page.arrive([item('1:10')]);
  assert.equal(b.sounds.length, 1);
  const reloaded = openNext(b);
  reloaded.state.next = answer([item('1:10')]);
  await reloaded.start();
  assert.equal(b.sounds.length, 1);
  reloaded.document.visibilityState = 'hidden';
  await reloaded.arrive([item('1:10'), item('2:20')]);
  assert.equal(b.sounds.length, 2);
  await reloaded.choose('sound', false);
  await reloaded.arrive([item('3:30')]);
  assert.equal(b.sounds.length, 2);
  assert.equal(b.shown.at(-1)!.options.silent, true);
});

test('NPC-06 AC3: duas abas dão um só som e uma só notificação, marcando a espera dentro do lock', async () => {
  const { b, page } = await activated();
  const second = openNext(b);
  await second.start();
  page.state.next = second.state.next = answer([item('1:10')]);
  await Promise.all([page.tick(), second.tick()]);
  await settle();
  await settle();
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
  assert.deepEqual(b.marksOutsideLock, []);
});

test('NPC-06 AC3: uma nova espera do mesmo lead, depois de uma resposta, avisa de novo', async () => {
  const { b, page } = await activated();
  const db = newDb();
  const client = await alertStore(db, await newClient(db));
  const lead = await addLead(db, client, [['c', NOW - 200 * MIN]]);
  const poll = async () => {
    page.state.next = alertFeed(await overdueLeads(db, client, NOW), true, NOW) as unknown as Record<string, unknown>;
    await page.tick();
  };
  await poll();
  await addMessage(db, client, lead.conversationId, ['c', NOW - 150 * MIN]);
  await poll();
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
  await addMessage(db, client, lead.conversationId, ['l', NOW - 120 * MIN]);
  await poll();
  await addMessage(db, client, lead.conversationId, ['c', NOW - 60 * MIN]);
  await poll();
  assert.deepEqual([b.sounds.length, b.shown.length], [2, 2]);
});

test('NPC-06 AC4: a notificação diz "Lead sem resposta" com nome ou telefone e tempo, uma vez; várias viram um resumo; sem texto de conversa', async () => {
  const { b, page } = await activated();
  const now = 100 * MIN;
  const lead = (id: number, name: string | null) => ({ contactId: id, name, phone: `+551198888000${id}`, startAt: now - 40 * MIN, lastClientAt: now - 40 * MIN });
  const send = async (leads: ReturnType<typeof lead>[]) => {
    page.state.next = alertFeed(leads, true, now) as unknown as Record<string, unknown>;
    await page.tick();
  };
  await send([lead(7, null)]);
  await send([lead(7, null)]);
  assert.deepEqual(b.shown.map((n) => [n.title, n.options.body]), [['Lead sem resposta', '(11) 98888-0007 espera há 40 min']]);
  await send([lead(7, null), lead(1, 'Ana'), lead(2, 'Bia'), lead(3, 'Caio')]);
  assert.deepEqual([b.shown[1]!.title, b.shown[1]!.options.body], ['3 leads sem resposta', '']);
  assert.equal(b.sounds.length, 2);
});

test('NPC-06 AC4: sem service worker a notificação é direta e o clique abre Contatos', async () => {
  const b = browser({ permission: 'granted' });
  const made: { title: string; onclick?: () => void }[] = [];
  let focused = 0;
  class Direct {
    static permission = 'granted';
    onclick?: () => void;
    constructor(public title: string) {
      made.push(this);
    }
  }
  const page = openNext(b, { serviceWorker: undefined, Notification: Direct, focus: () => focused++ });
  await page.start();
  await page.activate();
  await page.arrive([item('1:10')]);
  assert.deepEqual(made.map((n) => n.title), ['Lead sem resposta']);
  made[0]!.onclick!();
  assert.equal(focused, 1);
  assert.deepEqual(page.state.went, ['/painel']);
});

test('NPC-06 AC6: as escolhas e as esperas avisadas pelo alerts.js antigo valem no Next, sem reativar', async () => {
  const b = browser();
  // The two entries exactly as the old script left them in the browser.
  b.store.set('tl-alertas', JSON.stringify({ sound: true, notify: false }));
  b.store.set('tl-avisadas', JSON.stringify(['1:10']));
  const page = openNext(b);
  page.state.next = answer([item('1:10')]);
  await page.start();
  assert.deepEqual(page.view().prefs, { sound: true, notify: false });
  assert.equal(b.sounds.length, 0, 'a espera já avisada não toca de novo');
  await page.arrive([item('1:10'), item('2:20')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 0]);
});

test('ALRT C23: Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar', async () => {
  const { b, page } = await activated();
  await page.choose('notify', false);
  const reloaded = openNext(b);
  await reloaded.start();
  assert.deepEqual(reloaded.view().prefs, { sound: true, notify: false });
  await reloaded.arrive([item('1:10')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 0]);
  const elsewhere = openNext(browser());
  await elsewhere.start();
  assert.equal(elsewhere.view().prefs, null);
});

test('ALRT C20, C22: os controles antes da ativação e o texto de notificações bloqueadas', () => {
  const served = renderToStaticMarkup(createElement(AlertControls, { state: initialState() }));
  assert.match(served, /<button[^>]*data-alert-enable="" hidden="">Ativar alertas<\/button>/);
  assert.match(served, /<label class="check" data-alert-pref="" hidden=""><input type="checkbox" data-alert-sound=""\/> Som<\/label>/);
  assert.match(served, /<label class="check" data-alert-pref="" hidden=""><input type="checkbox" data-alert-notify=""\/> Notificação no Windows<\/label>/);
  assert.match(served, /data-alert-blocked[^>]*>Notificações bloqueadas neste navegador\. Libere nas permissões do site para receber no Windows\.</);
});

test('NPC-06 AC7: som bloqueado fica sinalizado até o toque na tela, e a notificação não é silenciada', async () => {
  const { b } = await activated();
  b.sound.blocked = true;
  const page = openNext(b);
  await page.start();
  assert.equal(page.view().soundBlocked, true);
  await page.arrive([item('1:10')]);
  assert.equal(b.shown[0]!.options.silent, false);
  b.sound.userTouched = true;
  await page.fire('pointerdown');
  assert.equal(page.view().soundBlocked, false);
});

test('NPC-06 AC8: com o WhatsApp desconectado o estado diz, não há som nem notificação, e a espera avisa depois', async () => {
  const { b, page } = await activated();
  await page.arrive([item('1:10')], { connected: false });
  assert.equal(page.view().connected, false);
  assert.deepEqual([b.sounds.length, b.shown.length], [0, 0]);
  await page.arrive([item('1:10')]);
  assert.equal(page.view().connected, true);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
});
