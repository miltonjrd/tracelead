// The store's WhatsApp screen is Next's: connecting, QR, disconnecting, limit and isolation are in `web/screen.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { form, login, setup } from './helpers.js';

async function baileysSetup() {
  const ctx = await setup();
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  return { ...ctx, cookie };
}

test('loja não acessa a conexão de outro cliente pelo admin', async () => {
  const ctx = await baileysSetup();
  const other = await createClient(ctx.db, { name: 'Outra Loja' });
  await ctx.sessions.connect(other.id);
  ctx.fake.last().qr('QR-DA-OUTRA');
  assert.equal(ctx.sessions.status(other.id).state, 'aguardando_qr');

  // the admin area of another client sends a store user back to the panel, with no QR
  const admin = await ctx.app.inject({ method: 'GET', url: `/admin/c/${other.id}/sistema`, headers: { cookie: ctx.cookie } });
  assert.equal(admin.statusCode, 303);
  assert.equal(admin.headers.location, '/painel');
  assert.doesNotMatch(admin.body, /<svg/);
});

test('NPS-06 AC8: o Fastify responde 404 à tela do WhatsApp, ao estado, a conectar e a desconectar, sem abrir sessão', async () => {
  const ctx = await baileysSetup();
  for (const headers of [{ cookie: ctx.cookie }, {}]) {
    for (const url of ['/painel/whatsapp', '/painel/whatsapp/estado']) {
      assert.equal((await ctx.app.inject({ method: 'GET', url, headers })).statusCode, 404, url);
    }
  }
  for (const url of ['/painel/whatsapp/conectar', '/painel/whatsapp/desconectar']) {
    for (const extra of [{}, { 'hx-request': 'true' }]) {
      assert.equal((await ctx.app.inject({ method: 'POST', url, ...form(ctx.cookie, {}, extra) })).statusCode, 404, url);
    }
  }
  assert.equal(ctx.fake.socks.length, 0);
});
