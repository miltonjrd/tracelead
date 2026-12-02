import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { AlertControls } from '../web/lib/alerts/alerts-block.js';
import { initialState } from '../web/lib/alerts/alerts.js';
import { alertFeed } from '../src/views/alerts.js';
import { answer, browser, item, openPage, settle } from './alertBrowser.js';
import { overdueLeads } from '../src/services/waits.js';
import { addLead, addMessage, alertStore } from './alertSeed.js';
import { login, setup } from './helpers.js';
import { newClient, newDb, NOW } from './resultsSeed.js';

// React belongs to the Next package: the same copy the components under test load.
const web = createRequire(new URL('../web/package.json', import.meta.url));
const { createElement } = web('react') as typeof import('react');
const { renderToStaticMarkup } = web('react-dom/server') as typeof import('react-dom/server');

const MIN = 60_000;

/** A page of a browser that already used "Ativar alertas", with nothing waiting yet. */
async function activated(opts: Parameters<typeof browser>[0] = {}) {
  const b = browser(opts);
  const page = openPage(b.env);
  await page.start();
  await page.click('[data-alert-enable]');
  b.sounds.length = 0;
  return { b, page };
}

/** The next poll answers with these waits. */
async function arrive(page: ReturnType<typeof openPage>, items: ReturnType<typeof item>[], extra: Record<string, unknown> = {}) {
  page.state.next = answer(items, extra);
  await page.tick();
  await settle();
}

test('ALRT C20: sem ativação há o botão Ativar alertas e nada toca nem notifica', async () => {
  const ctx = await setup();
  await alertStore(ctx.db, ctx.client);
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  // The contacts screen is Next's: its controls as drawn before the browser's choices are read.
  const served = renderToStaticMarkup(createElement(AlertControls, { state: initialState() }));
  assert.match(served, /<button[^>]*data-alert-enable="" hidden="">Ativar alertas<\/button>/);
  assert.match(served, /<label class="check" data-alert-pref="" hidden=""><input type="checkbox" data-alert-sound=""\/> Som<\/label>/);
  assert.match(served, /<label class="check" data-alert-pref="" hidden=""><input type="checkbox" data-alert-notify=""\/> Notificação no Windows<\/label>/);
  for (const mark of ['data-alert-controls', 'data-alert-blocked']) assert.ok(served.includes(mark), mark);
  const screen = (await ctx.app.inject({ method: 'GET', url: '/painel/whatsapp', headers: { cookie } })).body;
  assert.ok(screen.includes('data-alert-gesture'));

  const b = browser({ permission: 'granted' });
  const page = openPage(b.env);
  // Start from visible, so hiding the switches is the script's doing.
  for (const label of page.prefLabels) label.hidden = false;
  page.state.next = answer([item('1:10')]);
  await page.start();
  await arrive(page, [item('1:10'), item('2:20')]);
  assert.equal(page.els['[data-alert-enable]']!.hidden, false);
  assert.deepEqual(page.prefLabels.map((l) => l.hidden), [true, true]);
  assert.deepEqual([b.sounds.length, b.shown.length, b.asked.length], [0, 0, 0]);
});

test('ALRT C21: Ativar alertas pede a permissão, liga som e notificação e toca uma vez', async () => {
  const b = browser();
  const page = openPage(b.env);
  await page.start();
  await page.click('[data-alert-enable]');
  await settle();
  assert.equal(b.asked.length, 1);
  assert.equal(b.sounds.length, 1);
  assert.equal(page.els['[data-alert-enable]']!.hidden, true);
  assert.deepEqual(page.prefLabels.map((l) => l.hidden), [false, false]);
  assert.deepEqual([page.els['[data-alert-sound]']!.checked, page.els['[data-alert-notify]']!.checked], [true, true]);
  assert.equal(page.els['[data-alert-blocked]']!.hidden, true);
});

test('ALRT C22: permissão negada ou ausente mantém o som e mostra o texto de notificações bloqueadas', async () => {
  const controls = renderToStaticMarkup(createElement(AlertControls, { state: initialState() }));
  assert.match(controls, /data-alert-blocked[^>]*>Notificações bloqueadas neste navegador\. Libere nas permissões do site para receber no Windows\.</);
  for (const opts of [{ answerPermission: 'denied' as const }, { noNotification: true }]) {
    const { b, page } = await activated(opts);
    assert.equal(page.els['[data-alert-blocked]']!.hidden, false, JSON.stringify(opts));
    assert.equal(page.els['[data-alert-sound]']!.checked, true);
    await arrive(page, [item('1:10')]);
    assert.deepEqual([b.sounds.length, b.shown.length], [1, 0], JSON.stringify(opts));
  }
});

test('ALRT C23: Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar', async () => {
  const { b, page } = await activated();
  await page.toggle('[data-alert-sound]', false);
  const reloaded = openPage(b.env);
  await reloaded.start();
  assert.deepEqual([reloaded.els['[data-alert-sound]']!.checked, reloaded.els['[data-alert-notify]']!.checked], [false, true]);
  await arrive(reloaded, [item('1:10')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [0, 1]);
  assert.equal(b.shown[0]!.options.silent, true);

  await reloaded.toggle('[data-alert-sound]', true);
  await reloaded.toggle('[data-alert-notify]', false);
  await arrive(reloaded, [item('1:10'), item('2:20')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);

  const other = browser();
  const elsewhere = openPage(other.env);
  await elsewhere.start();
  assert.equal(elsewhere.els['[data-alert-enable]']!.hidden, false);
});

test('ALRT C24: espera nova estourada toca o som ligado e mostra a notificação ligada e permitida, também com a página escondida', async () => {
  const { b, page } = await activated();
  await arrive(page, [item('1:10')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
  page.visibility('hidden');
  await arrive(page, [item('1:10'), item('2:20')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [2, 2]);
});

test('ALRT C25: cada espera avisa uma vez por navegador, mesmo depois de recarregar', async () => {
  const { b, page } = await activated();
  await arrive(page, [item('1:10')]);
  await arrive(page, [item('1:10')]);
  // It leaves the list (marked) and comes back (reopened): still the same wait.
  await arrive(page, []);
  await arrive(page, [item('1:10')]);
  const reloaded = openPage(b.env);
  reloaded.state.next = answer([item('1:10')]);
  await reloaded.start();
  await settle();
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
});

test('ALRT C26: duas abas dão um só som e uma só notificação', async () => {
  const { b, page } = await activated();
  const second = openPage(b.env);
  await second.start();
  page.state.next = second.state.next = answer([item('1:10')]);
  await Promise.all([page.tick(), second.tick()]);
  await settle();
  await settle();
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
  // Real tabs run in parallel: reading and marking the wait is only safe while the shared lock is held.
  assert.deepEqual(b.marksOutsideLock, []);
});

test('ALRT C27: nova espera depois de uma resposta avisa de novo', async () => {
  const { b, page } = await activated();
  // The keys come from the server, over a real conversation.
  const db = newDb();
  const client = await alertStore(db, await newClient(db));
  const lead = await addLead(db, client, [['c', NOW - 200 * MIN]]);
  const poll = async () => {
    page.state.next = alertFeed(await overdueLeads(db, client, NOW), true, NOW) as unknown as Record<string, unknown>;
    await page.tick();
    await settle();
  };
  await poll();
  await addMessage(db, client, lead.conversationId, ['c', NOW - 150 * MIN]); // same wait
  await poll();
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
  await addMessage(db, client, lead.conversationId, ['l', NOW - 120 * MIN]);
  await poll();
  await addMessage(db, client, lead.conversationId, ['c', NOW - 60 * MIN]); // new wait of the same lead
  await poll();
  assert.deepEqual([b.sounds.length, b.shown.length], [2, 2]);
});

test('ALRT C28: uma espera nova usa o título "Lead sem resposta" e o corpo "<nome ou telefone> espera há <tempo>"', async () => {
  const { b, page } = await activated();
  const now = 100 * MIN;
  const feed = alertFeed([{ contactId: 7, name: null, phone: '+5511988887777', startAt: now - 40 * MIN, lastClientAt: now - 40 * MIN }], true, now);
  page.state.next = feed as unknown as Record<string, unknown>;
  await page.tick();
  await settle();
  assert.equal(b.shown[0]!.title, 'Lead sem resposta');
  assert.equal(b.shown[0]!.options.body, '(11) 98888-7777 espera há 40 min');
});

test('ALRT C29: duas ou mais esperas novas tocam uma vez e mostram "<N> leads sem resposta"', async () => {
  const { b, page } = await activated();
  await arrive(page, [item('1:10')]);
  const now = 100 * MIN;
  const leads = [1, 2, 3, 4].map((id) => ({ contactId: id, name: `Lead ${id}`, phone: `+551198888000${id}`, startAt: now - 40 * MIN, lastClientAt: now - 40 * MIN }));
  const [first] = alertFeed(leads.slice(0, 1), true, now).items;
  page.state.next = alertFeed(leads, true, now) as unknown as Record<string, unknown>;
  // The first of the four was already announced to this browser.
  b.store.set('tl-avisadas', JSON.stringify(['1:10', first!.key]));
  await page.tick();
  await settle();
  assert.equal(b.sounds.length, 2);
  assert.deepEqual(b.shown.map((n) => n.title), ['Lead sem resposta', '3 leads sem resposta']);
  assert.equal(b.shown[1]!.options.body, '');
});

test('ALRT C31: som bloqueado mostra "Toque na tela para liberar o som dos alertas." até o toque', async () => {
  const { soundBlockedNote } = await import('../src/views/alerts.js');
  const { panelNav } = await import('../src/views/panel.js');
  assert.match(String(soundBlockedNote()), />Toque na tela para liberar o som dos alertas\.</);
  assert.match(String(panelNav('funil', 0)), /data-alert-gesture/);
  const { b } = await activated();
  b.sound.blocked = true;
  const reloaded = openPage(b.env);
  await reloaded.start();
  assert.equal(reloaded.els['[data-alert-gesture]']!.hidden, false);
  await arrive(reloaded, [item('1:10')]);
  // Our sound could not play, so Windows keeps its own.
  assert.equal(b.shown[0]!.options.silent, false);
  b.sound.userTouched = true;
  await reloaded.fireDocument('pointerdown');
  assert.equal(reloaded.els['[data-alert-gesture]']!.hidden, true);
  await arrive(reloaded, [item('1:10'), item('2:20')]);
  assert.equal(b.sounds.length, 1);
});

test('ALRT C32: com o WhatsApp não conectado não há som nem notificação, e a espera avisa depois de reconectar', async () => {
  const { b, page } = await activated();
  await arrive(page, [item('1:10')], { connected: false });
  assert.deepEqual([b.sounds.length, b.shown.length], [0, 0]);
  await arrive(page, [item('1:10')]);
  assert.deepEqual([b.sounds.length, b.shown.length], [1, 1]);
});

test('aviso: sem service worker a notificação é direta e o clique abre Contatos', async () => {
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
  const page = openPage({ ...b.env, serviceWorker: undefined, Notification: Direct, focus: () => focused++ });
  await page.start();
  await page.click('[data-alert-enable]');
  await arrive(page, [item('1:10')]);
  assert.deepEqual(made.map((n) => n.title), ['Lead sem resposta']);
  made[0]!.onclick!();
  assert.equal(focused, 1);
  assert.deepEqual(page.state.went, ['/painel']);
});
