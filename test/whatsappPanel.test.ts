// The store's WhatsApp screen is Next's: connecting, QR, disconnecting, limit and isolation are in `web/screen.test.ts`.
// A store user kept out of another store's connection in the admin is in `web/adminSystem.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { clients } from '../src/db/schema.js';
import { form, login, setup } from './helpers.js';

async function baileysSetup() {
  const ctx = await setup();
  await ctx.db.update(clients).set({ whatsappMode: 'baileys' }).where(eq(clients.id, ctx.client.id));
  const cookie = await login(ctx.app, 'loja', 'loja-pass-123');
  return { ...ctx, cookie };
}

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
