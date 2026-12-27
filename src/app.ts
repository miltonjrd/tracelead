import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { contentSecurityPolicy } from './lib/csp.js';
import { adminRoutes } from './routes/admin.js';
import { conversationRoutes } from './routes/conversations.js';
import { authRoutes, sessionHook } from './routes/auth.js';
import { panelRoutes } from './routes/panel.js';
import { staticRoutes } from './routes/static.js';
import { trackingRoutes } from './routes/tracking.js';
import type { SessionUser } from './services/auth.js';
import type { ContentStore } from './services/conversations/contentStore.js';
import type { WhatsAppSessions } from './services/whatsappSessions.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

const CSP = contentSecurityPolicy();

/** The only page Fastify still draws: every screen is Next's. */
const ERROR_PAGE =
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Erro · TraceLead</title></head>' +
  '<body><h1>Algo deu errado</h1><p>Tente de novo. Se continuar, avise o gestor.</p></body></html>';

export interface AppDeps {
  config: Config;
  db: Db;
  sessions: WhatsAppSessions;
  /** Text and audio of "Conteúdo" stores; null when there is no CONVERSATION_KEY. */
  contentStore?: ContentStore | null;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ config, db, sessions, contentStore = null, logger = false }: AppDeps) {
  const app = Fastify({ logger, trustProxy: config.trustProxy, bodyLimit: 1024 * 1024 });

  await app.register(cookie);
  await app.register(formbody);
  await app.register(rateLimit, { global: false });

  app.decorateRequest('user', null);
  app.addHook('onRequest', sessionHook(db, config));
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'same-origin');
    if (String(reply.getHeader('content-type') ?? '').startsWith('text/html')) {
      reply.header('Content-Security-Policy', CSP).header('Cache-Control', 'no-store');
    }
    return payload;
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error(err);
    if (req.url.startsWith('/painel') || req.url.startsWith('/admin')) {
      return reply.code(status).type('text/html').send(ERROR_PAGE);
    }
    return reply.code(status).send({ error: status >= 500 ? 'erro interno' : err.message });
  });

  await app.register(staticRoutes);
  await app.register(trackingRoutes, { db, config });
  await app.register(authRoutes, { db, config });
  await app.register(panelRoutes, { db, sessions });
  await app.register(adminRoutes, { db, config, sessions });
  await app.register(conversationRoutes, { db, contentStore });

  return app;
}
