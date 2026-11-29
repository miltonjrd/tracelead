import { createHash, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import Fastify, { type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import type { Db } from './db/client.js';
import { clients } from './db/schema.js';
import { SessionLimitError, type WhatsAppSessions } from './services/whatsappSessions.js';

export interface InternalApiDeps {
  token: string;
  db: Db;
  sessions: WhatsAppSessions;
  logger?: FastifyServerOptions['logger'];
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Lets the Next app reach the WhatsApp sessions, which live in this process. It listens on its own
 * port, which the proxy never points to.
 */
export function buildInternalApi({ token, db, sessions, logger = false }: InternalApiDeps) {
  const app = Fastify({ logger });
  const expected = digest(`Bearer ${token}`);

  app.addHook('onRequest', async (req, reply) => {
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
      return reply.code(401).send({ error: 'não autorizado' });
    }
  });

  type Req = FastifyRequest<{ Params: { clientId: string } }>;
  function route(method: 'GET' | 'POST', path: string, run?: (clientId: number) => Promise<void>) {
    app.route({
      method,
      url: `/internal/whatsapp/:clientId${path}`,
      handler: async (req: Req, reply: FastifyReply) => {
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(req.params.clientId)) });
        if (!client) return reply.code(404).send({ error: 'cliente não encontrado' });
        try {
          if (run && client.whatsappMode === 'baileys') await run(client.id);
        } catch (err) {
          if (!(err instanceof SessionLimitError)) throw err;
          return reply.code(409).send({ error: err.message });
        }
        return { status: sessions.status(client.id), lastEventAt: sessions.lastEventAt(client.id) ?? null };
      },
    });
  }
  route('GET', '');
  route('POST', '/conectar', (id) => sessions.connect(id));
  route('POST', '/desconectar', (id) => sessions.disconnect(id));

  return app;
}

/** Without a token the API stays off: nothing listens. */
export async function startInternalApi(deps: InternalApiDeps & { port: number; host: string }) {
  if (!deps.token) return null;
  const app = buildInternalApi(deps);
  await app.listen({ port: deps.port, host: deps.host });
  return app;
}
