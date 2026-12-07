import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, leadWaitDismissals } from '../src/db/schema.js';
import { formatPhone } from '../src/lib/format.js';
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

test('NPC-06 AC12: the feed gains "leads" with contactId, quem, telefone, whatsapp, espera and ate, and keeps the old fields', async () => {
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
  assert.deepEqual(Object.keys(maria).sort(), ['ate', 'contactId', 'espera', 'quem', 'telefone', 'whatsapp']);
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
  assert.deepEqual(feed.leads, [{ contactId: lead.contactId, quem: 'Ana', telefone: formatPhone(lead.phone), whatsapp: `https://web.whatsapp.com/send?phone=${lead.phone.slice(1)}`, espera: '1 h 00 min', ate: at }]);
  assert.deepEqual(Object.keys(feed.items[0]).sort(), ['body', 'key', 'title']);
});

test('NPC-06 AC12: dismissing with Accept application/json answers the feed in JSON', async () => {
  const s = await screen();
  const at = Date.now() - 60 * MIN;
  const gone = await addLead(s.db, s.client, [['c', at]], { name: 'Dispensada' });
  const stays = await addLead(s.db, s.client, [['c', at]], { name: 'Continua' });
  const res = await s.dismiss(gone.contactId, at, { accept: 'application/json' });
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers['content-type']), /application\/json/);
  const feed = res.json();
  assert.equal(feed.count, 1);
  assert.deepEqual(feed.leads.map((l: { contactId: number }) => l.contactId), [stays.contactId]);
  assert.deepEqual(Object.keys(feed).sort(), ['blockHtml', 'connected', 'count', 'items', 'leads', 'summaryTitle']);
  assert.doesNotMatch(feed.blockHtml, /Dispensada/);
  assert.equal((await s.db.select().from(leadWaitDismissals)).length, 1);
});

test('NPC-06 AC12: dismissing as JSON keeps the 404 for a contact of another store or none', async () => {
  const s = await screen();
  const other = await alertStore(s.db, await newClient(s.db, 'Loja B'));
  const theirs = await addLead(s.db, other, [['c', Date.now() - 60 * MIN]]);
  for (const id of [theirs.contactId, 999999]) assert.equal((await s.dismiss(id, Date.now(), { accept: 'application/json' })).statusCode, 404);
  assert.deepEqual(await s.db.select().from(leadWaitDismissals), []);
});

test('NPC-06 AC12: without the JSON header the dismissal answers as before (HTML for HTMX, redirect otherwise)', async () => {
  const s = await screen();
  const at = Date.now() - 60 * MIN;
  const a = await addLead(s.db, s.client, [['c', at]], { name: 'Primeira' });
  await addLead(s.db, s.client, [['c', at]], { name: 'Segunda' });
  const htmx = await s.dismiss(a.contactId, at, { 'hx-request': 'true' });
  assert.equal(htmx.statusCode, 200);
  assert.match(String(htmx.headers['content-type']), /text\/html/);
  assert.match(htmx.body, /Segunda/);
  assert.match(htmx.body, /id="alert-count"[^>]*hx-swap-oob="true"/);
  const [row] = await s.db.select().from(contacts).where(eq(contacts.id, a.contactId));
  assert.ok(row);
  const plain = await s.dismiss(a.contactId, at);
  assert.equal(plain.statusCode, 303);
  assert.equal(plain.headers.location, '/painel');
});

test('NPC-06 AC12: an HTMX request that also accepts JSON keeps getting HTML', async () => {
  const s = await screen();
  const at = Date.now() - 60 * MIN;
  const a = await addLead(s.db, s.client, [['c', at]], { name: 'Primeira' });
  await addLead(s.db, s.client, [['c', at]], { name: 'Segunda' });
  const res = await s.dismiss(a.contactId, at, { 'hx-request': 'true', accept: '*/*' });
  assert.match(String(res.headers['content-type']), /text\/html/);
});

test('NPC-06 AC12: /sw.js and /manifest.webmanifest are served as before', async () => {
  const { app } = await screen();
  const sw = await app.inject({ method: 'GET', url: '/sw.js' });
  assert.equal(sw.statusCode, 200);
  assert.equal(sw.headers['content-type'], 'text/javascript; charset=utf-8');
  assert.equal(sw.headers['cache-control'], 'no-cache');
  assert.equal(sw.body, readFileSync('public/sw.js', 'utf8'));
  const manifest = await app.inject({ method: 'GET', url: '/manifest.webmanifest' });
  assert.equal(manifest.statusCode, 200);
  assert.match(String(manifest.headers['content-type']), /^application\/manifest\+json/);
  const body = manifest.json();
  assert.equal(body.name, 'TraceLead');
  assert.equal(body.start_url, '/');
  assert.equal(body.display, 'standalone');
});
