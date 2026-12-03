import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { systemConnection, systemView } from '../src/services/adminSystemView.js';
import { setup } from './helpers.js';
import { statusMarkup } from './statusMarkup.js';

/** "Sistema" is Next's (`web/adminSystem.test.ts`, which also disconnects): this is what it draws. */
async function adminSetup(mode: 'baileys' | 'cloud', env: Record<string, string> = {}) {
  const ctx = await setup({ env });
  await ctx.db.update(clients).set({ whatsappMode: mode }).where(eq(clients.id, ctx.client.id));
  const sistema = async () => {
    const client = (await ctx.db.query.clients.findFirst({ where: eq(clients.id, ctx.client.id) }))!;
    return (await systemView(ctx.db, ctx.config, client, await systemConnection(ctx.db, client, ctx.sessions, null))).whatsapp;
  };
  return { ...ctx, sistema };
}

test('painel e admin mostram conectado', async () => {
  const ctx = await adminSetup('baileys');
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open('5511999990000:3@s.whatsapp.net');

  // The store's screen is Next's: what it draws from this session's state.
  const panel = statusMarkup('baileys', ctx.sessions.status(ctx.client.id));
  assert.match(panel, /Conectado/);
  assert.match(panel, /\(11\) 99999-0000/);

  const w = await ctx.sistema();
  assert.ok(w.modo === 'baileys');
  assert.deepEqual([w.rotulo, w.telefone], ['Conectado', '(11) 99999-0000']);
});

test('admin mostra cliente desconectado por logout', async () => {
  const ctx = await adminSetup('baileys');
  await ctx.sessions.connect(ctx.client.id);
  ctx.fake.last().open();
  ctx.fake.last().close(401);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  const w = await ctx.sistema();
  assert.ok(w.modo === 'baileys');
  assert.equal(w.rotulo, 'Desconectado pelo celular');
});

test('admin só cobra segredos da meta de cliente cloud', async () => {
  const baileys = await adminSetup('baileys', { META_APP_SECRET: '', META_VERIFY_TOKEN: '' });
  const b = JSON.stringify(await baileys.sistema());
  assert.doesNotMatch(b, /META_APP_SECRET|META_VERIFY_TOKEN|verifyToken|appSecret|phoneNumberId/);

  const cloud = await adminSetup('cloud', { META_APP_SECRET: '', META_VERIFY_TOKEN: '' });
  const c = await cloud.sistema();
  // The labels and "faltando" the screen writes for these are in `web/adminSystem.test.ts`.
  assert.ok(c.modo === 'cloud');
  assert.deepEqual([c.verifyToken, c.appSecret], [false, false]);
});
