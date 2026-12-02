import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overdueLeads } from '../src/services/waits.js';
import { alertFeed } from '../src/views/alerts.js';
import { addLead, alertStore, MIN } from './alertSeed.js';
import { form, login, setup } from './helpers.js';
import { newClient, newDb } from './resultsSeed.js';

async function screen() {
  const ctx = await setup();
  const client = await alertStore(ctx.db, ctx.client);
  ctx.sessions.status = () => ({ state: 'conectado', phone: '5511999990000' }) as never;
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
  const dismiss = (id: number, ate: number, headers: Record<string, string> = {}) =>
    ctx.app.inject({ method: 'POST', url: `/painel/sem-resposta/${id}/dispensar`, ...form(cookie, { ate: String(ate) }, headers) });
  return { ...ctx, client, cookie, get, dismiss };
}

test('NPC-06 AC12: the feed gains "leads" with contactId, quem, espera and ate, and keeps the old fields', async () => {
  const db = newDb();
  const client = await alertStore(db, await newClient(db));
  const now = Date.now();
  const at = now - 90 * MIN;
  const named = await addLead(db, client, [['c', at - 30 * MIN], ['c', at]], { name: 'Maria' });
  const anon = await addLead(db, client, [['c', now - 60 * MIN]], { name: null });
  const feed = alertFeed(await overdueLeads(db, client, now), true, now);
  assert.deepEqual(Object.keys(feed).sort(), ['blockHtml', 'connected', 'count', 'items', 'leads', 'summaryTitle']);
  assert.equal(feed.count, 2);
  assert.equal(feed.leads.length, 2);
  const maria = feed.leads.find((l) => l.contactId === named.contactId)!;
  assert.deepEqual(Object.keys(maria).sort(), ['ate', 'contactId', 'espera', 'quem']);
  assert.equal(maria.quem, 'Maria');
  assert.equal(maria.espera, '2 h 00 min');
  assert.equal(maria.ate, at);
  const phone = feed.leads.find((l) => l.contactId === anon.contactId)!;
  assert.match(phone.quem, /^\+?\(?\d/);
  assert.equal(phone.espera, '1 h 00 min');
  assert.match(feed.blockHtml, /Maria/);
  assert.deepEqual(feed.items.map((i) => i.body).sort(), [`${phone.quem} espera há 1 h 00 min`, 'Maria espera há 2 h 00 min']);
});

test('NPC-06 AC12: the feed says no leads as an empty list', async () => {
  const db = newDb();
  const client = await alertStore(db, await newClient(db));
  const feed = alertFeed(await overdueLeads(db, client, Date.now()), true, Date.now());
  assert.deepEqual(feed.leads, []);
  assert.equal(feed.count, 0);
});

test('NPC-06 AC12: GET /painel/sem-resposta carries "leads" and keeps the fields it had', async () => {
  const s = await screen();
  const at = Date.now() - 60 * MIN;
  const lead = await addLead(s.db, s.client, [['c', at]], { name: 'Ana' });
  const feed = (await s.get('/painel/sem-resposta')).json();
  assert.deepEqual(Object.keys(feed).sort(), ['blockHtml', 'connected', 'count', 'items', 'leads', 'summaryTitle']);
  assert.deepEqual(feed.leads, [{ contactId: lead.contactId, quem: 'Ana', espera: '1 h 00 min', ate: at }]);
  assert.deepEqual(Object.keys(feed.items[0]).sort(), ['body', 'key', 'title']);
});
